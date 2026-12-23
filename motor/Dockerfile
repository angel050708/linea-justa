FROM python:3.12-slim AS base
COPY --from=ghcr.io/astral-sh/uv:0.11.20 /uv /bin/uv
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1 UV_PROJECT_ENVIRONMENT=/venv PATH=/venv/bin:$PATH
COPY pyproject.toml uv.lock ./

FROM base AS pruebas
RUN uv sync --frozen --no-install-project

FROM base AS produccion
RUN uv sync --frozen --no-install-project --no-dev && useradd -u 1000 -m motor && mkdir /datos && chown motor /datos
COPY --chown=motor motor ./motor
USER motor
ENV DATOS_DIR=/datos
CMD ["uvicorn", "motor.api.principal:app", "--host", "0.0.0.0", "--port", "8000", "--no-server-header"]
