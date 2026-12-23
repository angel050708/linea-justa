"""Punto de entrada: uvicorn motor.api.principal:app"""

from motor.api.app import crear_app

app = crear_app()
