import logging
import os

from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware

from app.asr.router import router as asr_router
from app.grammar.router import router as grammar_router
from app.realtime_proxy import proxy_realtime_session

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

app = FastAPI(title="AudioStream Realtime Proxy", version="1.0.0")

cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(grammar_router)
app.include_router(asr_router)


@app.get("/health")
async def health_check() -> dict[str, str]:
    """Simple health probe for local dev and monitoring."""
    return {"status": "ok"}


@app.websocket("/ws/realtime")
async def realtime_websocket(websocket: WebSocket) -> None:
    """Bidirectional WebSocket relay to OpenAI Realtime API."""
    await proxy_realtime_session(websocket)
