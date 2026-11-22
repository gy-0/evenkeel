"""HTTP API and static frontend. Stateless: nothing a user uploads is stored."""
from __future__ import annotations

import logging
import os
from datetime import date
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import ai, csvimport, engine, evals, service, synthetic

log = logging.getLogger("evenkeel")
app = FastAPI(title="Evenkeel", docs_url="/api/docs", openapi_url="/api/openapi.json")
_HERE = Path(__file__).resolve()
STATIC = Path(os.environ.get("EVENKEEL_STATIC") or next(
    (p for p in (_HERE.parents[2] / "frontend" / "dist", _HERE.parents[1] / "public") if (p / "index.html").exists()),
    _HERE.parents[2] / "frontend" / "dist",
))


class AnalyzeRequest(BaseModel):
    source: str = Field(pattern="^(demo|csv)$")
    persona_id: str | None = None
    csv_text: str | None = Field(default=None, max_length=csvimport.MAX_BYTES * 2)
    settings: dict | None = None
    overrides: dict[str, str] | None = None


def error(status: int, code: str, message: str, details: list[str] | None = None) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message, "details": details or []}})


@app.get("/api/health")
def health():
    return {"ok": True, "ai": ai.enabled()}


@app.get("/api/personas")
def personas():
    return {"personas": [p.__dict__ for p in synthetic.PERSONAS.values()], "ai_enabled": ai.enabled()}


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest):
    try:
        return service.run(req.source, req.persona_id, req.csv_text, req.settings, req.overrides)
    except csvimport.CsvError as exc:
        return error(422, "csv_invalid", str(exc), exc.details)
    except engine.InsufficientHistory as exc:
        return error(422, "insufficient_history", str(exc))
    except (ValueError, TypeError) as exc:
        return error(400, "bad_request", str(exc))


@app.get("/api/evals")
def get_evals():
    return evals.run()


@app.get("/api/sample.csv")
def sample():
    text = csvimport.sample_csv(synthetic.generate("maya", date.today()))
    return PlainTextResponse(text, media_type="text/csv", headers={"Content-Disposition": "attachment; filename=evenkeel-sample.csv"})


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("unhandled error on %s", request.url.path)
    return error(500, "internal", "Something went wrong on our side. Nothing you uploaded was stored.")


if STATIC.exists():
    app.mount("/assets", StaticFiles(directory=STATIC / "assets"), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        target = STATIC / path
        if path and target.is_file() and STATIC in target.resolve().parents:
            return FileResponse(target)
        return FileResponse(STATIC / "index.html")
