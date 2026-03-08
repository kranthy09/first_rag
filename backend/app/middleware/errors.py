import structlog
from fastapi import HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, OperationalError

logger = structlog.get_logger()


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    # Pass HTTPException through to FastAPI's own handler
    if isinstance(exc, HTTPException):
        return await http_exception_handler(request, exc)

    logger.error(
        "unhandled_exception",
        path=request.url.path,
        exc_type=type(exc).__name__,
        error=str(exc),
    )
    return JSONResponse(
        status_code=500,
        content={
            "error": type(exc).__name__,
            "detail": str(exc),
            "path": str(request.url.path),
        },
    )


async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "error": "ValidationError",
            "detail": exc.errors(),
            "path": str(request.url.path),
        },
    )


async def sqlalchemy_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "database_error",
        path=request.url.path,
        exc_type=type(exc).__name__,
    )
    return JSONResponse(
        status_code=500,
        content={
            "error": "DatabaseError",
            "detail": "A database error occurred.",
            "path": str(request.url.path),
        },
    )
