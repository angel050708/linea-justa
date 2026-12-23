"""Validación del modelo activo y registro de lo publicado."""

import logging

from pydantic import ValidationError

from motor.api import esquemas as e

log = logging.getLogger(__name__)

# Cuenta todo lo liquidado, siga vigente o no. Las unidades solo existen donde hubo precio real.
_LIQUIDADOS = (
    "with l as (select fecha, mercado, prob_final, clv, (resultado = 'gana')::int as acierto,"
    " case when tipo = 'valor' then case when resultado = 'gana'"
    " then coalesce(cuota_publicada, cuota) - 1 else -1 end end as unidades"
    " from picks where resultado in ('gana','pierde') and not solo_parlay)"
)
_CUENTAS = "count(*)::int as total, coalesce(sum(acierto), 0)::int as aciertos"


def rendimiento(con) -> e.Rendimiento:
    return e.Rendimiento(contra_mercado=_contra_mercado(con), validacion=_validacion(con), registro=_registro(con))


def _contra_mercado(con) -> e.ContraMercado | None:
    fila = con.execute("select datos from contra_mercado").fetchone()
    if fila is None:
        return None
    try:
        return e.ContraMercado.model_validate(fila["datos"])
    except ValidationError:
        log.warning("La medición contra el mercado no sigue el contrato")
        return None


def _validacion(con) -> e.Validacion | None:
    modelo = con.execute("select version, metricas from modelos where activo").fetchone()
    if modelo is None:
        return None
    try:
        return e.Validacion.model_validate({**modelo["metricas"], "version": modelo["version"]})
    except (ValidationError, TypeError):
        log.warning("Las métricas del modelo %s no siguen el contrato", modelo["version"])
        return None


def _registro(con) -> e.Registro:
    total = con.execute(
        f"{_LIQUIDADOS} select {_CUENTAS}, avg(prob_final)::float8 as esperada,"  # noqa: S608
        " sum(unidades)::float8 as unidades, avg(unidades)::float8 as roi,"
        " avg(clv)::float8 as clv_medio from l"
    ).fetchone()
    mercados = con.execute(
        f"{_LIQUIDADOS} select mercado, {_CUENTAS}, avg(prob_final)::float8 as esperada"  # noqa: S608
        " from l group by mercado order by total desc, mercado"
    ).fetchall()
    serie = con.execute(
        f"{_LIQUIDADOS} select fecha, {_CUENTAS}, sum(unidades)::float8 as unidades"  # noqa: S608
        " from l group by fecha order by fecha"
    ).fetchall()
    liquidados = total.pop("total")
    return e.Registro(
        **total,
        liquidados=liquidados,
        tasa=total["aciertos"] / liquidados if liquidados else None,
        por_mercado=[e.RegistroMercado(**m, liquidados=m["total"]) for m in mercados],
        serie=[e.PuntoSerie(**s) for s in serie],
    )
