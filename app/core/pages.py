"""
The files of the user interface, and which version of them this is.
"""
import hashlib
from pathlib import Path

from starlette.responses import FileResponse, Response
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

STATIC = Path(__file__).resolve().parents[2] / "static"

# Ask every time; the answer is an empty 304 while the file is the same.
#
# Without this the browser decides for itself how long a file is good, and
# after an upgrade shows the old page - or worse, half of each: the pages are
# made of files that belong together (static/app).
ASK_EVERY_TIME = {"Cache-Control": "no-cache"}
# Fonts and d3 change with their file name (static/vendor/README.md)
KEEP_A_DAY = {"Cache-Control": "public, max-age=86400"}


class StaticPages(StaticFiles):
    async def get_response(self, path: str, scope: Scope) -> Response:
        response = await super().get_response(path, scope)
        if response.status_code in (200, 304):
            vendor = path.replace("\\", "/").startswith("vendor/")
            response.headers.update(KEEP_A_DAY if vendor else ASK_EVERY_TIME)
        return response


def page(name: str) -> FileResponse:
    return FileResponse(STATIC / name, headers=ASK_EVERY_TIME)


def _build() -> str:
    """One value for all the files a page can be made of"""
    digest = hashlib.sha256()
    for path in sorted(STATIC.rglob("*")):
        if path.is_file() and "vendor" not in path.relative_to(STATIC).parts:
            digest.update(path.relative_to(STATIC).as_posix().encode() + b"\0")
            digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()[:16]


# Read once: a running server is told apart from the files that an upgrade is
# just putting in place. An open page compares it with the one it began with
# (ui/src/live.js) and offers to load the new version.
BUILD = _build()
