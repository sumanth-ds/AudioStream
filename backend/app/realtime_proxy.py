import asyncio
import json
import logging
import os
from urllib.parse import urlencode

import websockets
from fastapi import WebSocket, WebSocketDisconnect
from websockets.exceptions import ConnectionClosed, InvalidStatus

logger = logging.getLogger("audiostream.proxy")

DEFAULT_REALTIME_URL = os.getenv(
    "OPENAI_REALTIME_URL", "wss://api.openai.com/v1/realtime"
)
DEFAULT_MODEL = os.getenv("DEFAULT_MODEL", "gpt-realtime-2.1")


def _normalize_bearer(raw_token: str) -> str:
    """Strip optional 'Bearer ' prefix and surrounding whitespace."""
    token = raw_token.strip()
    if token.lower().startswith("bearer "):
        token = token[7:].strip()
    return token


async def _send_error(websocket: WebSocket, message: str, code: str = "proxy_error") -> None:
    """Send a structured error frame to the browser client if still connected."""
    try:
        await websocket.send_text(
            json.dumps({"type": "error", "error": {"code": code, "message": message}})
        )
    except Exception:
        pass


async def _relay_client_to_upstream(
    client_ws: WebSocket, upstream_ws: websockets.ClientConnection
) -> None:
    """Forward JSON/text frames from browser client to OpenAI Realtime API."""
    while True:
        message = await client_ws.receive_text()
        await upstream_ws.send(message)


async def _relay_upstream_to_client(
    client_ws: WebSocket, upstream_ws: websockets.ClientConnection
) -> None:
    """Forward JSON/binary frames from OpenAI Realtime API to browser client."""
    async for message in upstream_ws:
        if isinstance(message, bytes):
            await client_ws.send_bytes(message)
        else:
            await client_ws.send_text(message)


async def proxy_realtime_session(websocket: WebSocket) -> None:
    """Accept a browser WebSocket, authenticate via initial frame, and relay to OpenAI."""
    await websocket.accept()

    try:
        raw_init = await asyncio.wait_for(websocket.receive_text(), timeout=15.0)
        init_payload = json.loads(raw_init)
    except asyncio.TimeoutError:
        await _send_error(websocket, "Timed out waiting for auth frame.", "auth_timeout")
        await websocket.close(code=4001, reason="Auth timeout")
        return
    except (json.JSONDecodeError, WebSocketDisconnect):
        await websocket.close(code=4002, reason="Invalid init frame")
        return

    if init_payload.get("type") != "auth":
        await _send_error(websocket, "First frame must have type='auth'.", "invalid_auth_frame")
        await websocket.close(code=4002, reason="Invalid auth frame")
        return

    token = _normalize_bearer(init_payload.get("token", ""))
    if not token:
        await _send_error(websocket, "JWT token is required to connect.", "missing_token")
        await websocket.close(code=4001, reason="Missing token")
        return

    model = (init_payload.get("model") or DEFAULT_MODEL).strip()
    base_url = (init_payload.get("url") or DEFAULT_REALTIME_URL).strip().rstrip("?")
    upstream_url = f"{base_url}?{urlencode({'model': model})}"

    headers = {
        "Authorization": f"Bearer {token}",
    }

    try:
        async with websockets.connect(
            upstream_url,
            additional_headers=headers,
            max_size=16 * 1024 * 1024,
            ping_interval=20,
            ping_timeout=20,
        ) as upstream_ws:
            await websocket.send_text(
                json.dumps({"type": "proxy.connected", "model": model, "url": upstream_url})
            )

            client_task = asyncio.create_task(
                _relay_client_to_upstream(websocket, upstream_ws)
            )
            upstream_task = asyncio.create_task(
                _relay_upstream_to_client(websocket, upstream_ws)
            )

            done, pending = await asyncio.wait(
                [client_task, upstream_task],
                return_when=asyncio.FIRST_COMPLETED,
            )

            for task in pending:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass

            for task in done:
                exc = task.exception()
                if exc and not isinstance(exc, (WebSocketDisconnect, ConnectionClosed)):
                    logger.warning("Relay task ended with error: %s", exc)

    except InvalidStatus as exc:
        status_code = getattr(exc.response, "status_code", "unknown")
        logger.warning("Upstream rejected connection with HTTP %s", status_code)
        await _send_error(
            websocket,
            f"OpenAI Realtime rejected the connection (HTTP {status_code}). Check your JWT token and model.",
            f"http_{status_code}",
        )
        await websocket.close(code=4003, reason=f"Upstream HTTP {status_code}")
    except WebSocketDisconnect:
        logger.info("Browser client disconnected.")
    except Exception as exc:
        logger.exception("Unexpected proxy error: %s", exc)
        await _send_error(websocket, f"Proxy connection failed: {exc}", "upstream_error")
        try:
            await websocket.close(code=1011, reason="Upstream error")
        except Exception:
            pass
