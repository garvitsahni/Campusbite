from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.errors import VALIDATION_ERROR, AppError
from app.routers import (
    ai,
    auth,
    campuses,
    drops,
    fitfuel,
    health,
    meals,
    mcp,
    ops,
    orders,
    providers,
    recommendations,
    reviews,
    students,
    subscriptions,
)


def _error(code: str, message: str, status_code: int) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message}},
    )


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name, version=settings.app_version)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        return _error(exc.code, exc.message, exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        first = exc.errors()[0] if exc.errors() else {"msg": "Invalid request."}
        loc = ".".join(str(part) for part in first.get("loc", [])[1:])
        message = f"{loc}: {first.get('msg', 'Invalid value')}" if loc else str(first.get("msg", "Invalid request."))
        return _error(VALIDATION_ERROR, message, 422)

    for module in (
        health,
        campuses,
        auth,
        students,
        providers,
        meals,
        recommendations,
        subscriptions,
        drops,
        orders,
        reviews,
        fitfuel,
        ai,
        mcp,
        ops,
    ):
        app.include_router(module.router, prefix="/api")
    return app


app = create_app()
