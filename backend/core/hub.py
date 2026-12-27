# -*- coding: utf-8 -*-
"""WebSocket ulanishlar markazi (xonalar, onlayn holat, broadcast)."""
from typing import Optional

from starlette.websockets import WebSocket


class Hub:
    def __init__(self):
        self.sockets: dict = {}
        self.online: set = set()

    def add(self, uid: str, ws: WebSocket):
        self.sockets.setdefault(uid, set()).add(ws)

    def remove(self, uid: str, ws: WebSocket):
        if uid in self.sockets:
            self.sockets[uid].discard(ws)
            if not self.sockets[uid]:
                self.sockets.pop(uid, None)
                self.online.discard(uid)

    def is_online(self, uid: str) -> bool:
        return uid in self.online

    async def send(self, uid: str, payload: dict):
        for ws in list(self.sockets.get(uid, [])):
            try:
                await ws.send_json(payload)
            except Exception:
                pass

    async def close_user(self, uid: str, code: int = 4401):
        """Foydalanuvchining barcha faol WS ulanishlarini yopish (logout/qayta kirish)."""
        for ws in list(self.sockets.get(uid, [])):
            try:
                await ws.close(code=code)
            except Exception:
                pass

    async def broadcast(self, payload: dict, exclude: Optional[str] = None):
        for uid, wsset in list(self.sockets.items()):
            if uid == exclude:
                continue
            for ws in list(wsset):
                try:
                    await ws.send_json(payload)
                except Exception:
                    pass

    async def send_many(self, uids, payload: dict):
        for uid in set(uids or ()):
            if uid:
                await self.send(uid, payload)


hub = Hub()
