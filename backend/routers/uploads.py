# -*- coding: utf-8 -*-
"""Fayl yuklash, xavfsiz uzatish va bosh sahifa."""
import re
import urllib.parse
import uuid
from pathlib import Path

from starlette.datastructures import UploadFile
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse

from ..core.config import (
    ALLOWED_EXT, BLOCKED_EXT, INLINE_MIME, MAX_AVATAR_SIZE, MAX_FILE_SIZE, SAFE_MIME, STATIC_DIR,
    UPLOAD_DIR,
)
from ..core.security import get_user_by_token, image_magic_ok, json_err, request_token


async def read_form(request: Request, max_bytes: int = MAX_AVATAR_SIZE + 1024):
    try:
        return await request.form(max_files=4, max_fields=16, max_part_size=max_bytes)
    except Exception:
        return None


def detect_kind(filename: str, mime: str) -> str:
    ext = Path(filename).suffix.lower()
    m = (mime or "").lower()
    if m.startswith("audio/"):
        return "voice"
    if m.startswith("image/"):
        return "image"
    if m.startswith("video/"):
        return "video"
    for k, exts in ALLOWED_EXT.items():
        if ext in exts:
            return k
    return "file"


async def upload(request: Request):
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Sessiya muddati tugagan. Qaytadan kiring", 401)
    form = await read_form(request, MAX_FILE_SIZE + 1024)
    if form is None:
        return json_err("So‘rov noto‘g‘ri")
    file = form.get("file")
    if not isinstance(file, UploadFile) or not file.filename:
        return json_err("Fayl tanlanmadi")

    filename = re.sub(r"[\x00-\x1f]", "", Path(str(file.filename).replace("\\", "/")).name)[:160] or "fayl"
    mime = (file.content_type or "").split(";")[0].strip().lower()
    ext = Path(filename).suffix.lower()
    if not ext or ext in BLOCKED_EXT or not any(ext in exts for exts in ALLOWED_EXT.values()):
        await file.close()
        return json_err("Bu fayl turi qo‘llab-quvvatlanmaydi")

    kind = None
    if mime.startswith("image/"):
        kind = "image"
    elif mime.startswith("video/"):
        kind = "video"
    elif mime.startswith("audio/"):
        kind = "voice"
    if kind:
        if ext not in ALLOWED_EXT[kind]:
            await file.close()
            return json_err("Fayl formati mos kelmadi")
    else:
        for k in ("image", "video", "voice", "file"):
            if ext in ALLOWED_EXT[k]:
                kind = k
                break
    if not kind:
        await file.close()
        return json_err("Bu fayl turi qo‘llab-quvvatlanmaydi")

    # Oqimli yozish: xotira cheklovi va hajm nazorati
    fname = uuid.uuid4().hex + ext
    tmp_path = UPLOAD_DIR / fname
    total = 0
    head = b""
    ok = True
    err_msg = ""
    try:
        with open(tmp_path, "wb") as fh:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                if len(head) < 16:
                    head = (head + chunk)[:16]
                total += len(chunk)
                if total > MAX_FILE_SIZE:
                    ok = False
                    err_msg = "Fayl 100 MB dan katta bo‘lmasin"
                    break
                fh.write(chunk)
    except Exception:
        ok = False
        err_msg = "Faylni saqlashda xatolik"
    finally:
        try:
            await file.close()
        except Exception:
            pass
    if ok and total == 0:
        ok = False
        err_msg = "Fayl bo‘sh"
    if ok and kind == "image" and not image_magic_ok(ext, head):
        ok = False
        err_msg = "Fayl haqiqiy rasm emas"
    if not ok:
        try:
            tmp_path.unlink(missing_ok=True)
        except Exception:
            pass
        return json_err(err_msg or "Faylni yuklab bo‘lmadi")

    return JSONResponse({"url": "/files/" + fname, "kind": kind, "name": filename[:120], "size": total})


async def file_get(request: Request):
    """Fayllarni faqat avtorizatsiyalangan foydalanuvchilarga xavfsiz uzatish."""
    user = get_user_by_token(request_token(request))
    if not user:
        return json_err("Faylga ruxsat yo‘q", 401)
    rel = urllib.parse.unquote(request.path_params.get("path") or "").replace("\\", "/")
    parts = rel.split("/")
    if not rel or rel.startswith("/") or "\x00" in rel or any(p in ("", ".", "..") for p in parts):
        return json_err("Fayl topilmadi", 404)
    base = UPLOAD_DIR.resolve()
    try:
        path = (base / rel).resolve()
        path.relative_to(base)
    except Exception:
        return json_err("Fayl topilmadi", 404)
    if not path.is_file():
        return json_err("Fayl topilmadi", 404)
    ext = path.suffix.lower()
    mime = SAFE_MIME.get(ext)
    if not mime:
        return json_err("Fayl turi bloklangan", 403)
    headers = {
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=1800",
        "Content-Security-Policy": "default-src 'none'; sandbox",
    }
    if mime not in INLINE_MIME:
        headers["Content-Disposition"] = f'attachment; filename="{path.name}"'
    return FileResponse(str(path), media_type=mime, headers=headers)


async def index(request: Request):
    return FileResponse(str(STATIC_DIR / "index.html"), media_type="text/html", headers={"Cache-Control": "no-cache, no-store, must-revalidate"})
