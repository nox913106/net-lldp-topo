"""
The live stream: which topics changed, as they change (app/core/live.py).
"""
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from app.core import live
from app.core.auth import COOKIE

router = APIRouter()


@router.get("", response_class=StreamingResponse)
async def events(request: Request) -> StreamingResponse:
    """
    Server-Sent Events. `hello` on connecting, `change` with a list of topics
    whenever something was committed, `state` when the server itself stopped or
    resumed hearing from the database, `logout` when the session ended.
    """
    return StreamingResponse(
        live.stream(request.cookies.get(COOKIE, "")),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            # nginx buffers responses by default, which would hold the events
            # back until there are 4 KB of them. deploy/nginx.conf is the same
            # file for both deployments, but not every site is ours.
            "X-Accel-Buffering": "no",
        },
    )
