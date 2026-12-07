"""Server-sent events for answers that appear as they are written.

The browser posts the question with fetch() and reads the response body as a stream.
Events, in order: "retrieval" (document answers only: the passages found), "model"
(which model is writing), any number of "delta" (text), then "done" with the same
JSON the non-streaming route returns, or "error" with the usual error body.
Problems found before streaming starts (404, 429, 503) are ordinary JSON errors.
"""
import json
from collections.abc import Iterator

from fastapi.responses import StreamingResponse
from pydantic import BaseModel

# Render and proxies must pass each event on at once instead of buffering the body.
HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}


def event(name: str, data) -> str:
    if isinstance(data, BaseModel):
        data = data.model_dump()
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def sse(events: Iterator[str]) -> StreamingResponse:
    return StreamingResponse(events, media_type="text/event-stream", headers=HEADERS)
