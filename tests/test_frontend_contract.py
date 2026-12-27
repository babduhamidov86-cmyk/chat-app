# -*- coding: utf-8 -*-
"""Frontend shartnomasi: bitta HTML, noyob ID lar, legacy handlerlar va CSP."""
import re
import unittest
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

HTML_PATH = Path(__file__).resolve().parents[1] / "static" / "index.html"


class _Collector(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = []
        self.handlers = []
        self.external_assets = []

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if "id" in attr:
            self.ids.append(attr["id"])
        for k, v in attrs:
            if k and k.lower().startswith("on") and v:
                self.handlers.append(v)
        if tag in ("script", "link", "img"):
            for k in ("src", "href"):
                if re.match(r"^https?://", attr.get(k, "") or ""):
                    self.external_assets.append(attr[k])


class FrontendContractTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = HTML_PATH.read_text(encoding="utf-8")
        cls.parser = _Collector()
        cls.parser.feed(cls.html)

    def test_single_html_and_no_external_assets(self):
        self.assertGreater(len(self.html), 100_000)
        self.assertEqual(self.parser.external_assets, [])
        self.assertNotRegex(self.html, r'<(?:script|link|img)[^>]+(?:src|href)=["\']https?://')
        self.assertEqual(self.html.count("<script>"), 1)
        self.assertEqual(self.html.count("<style>"), 1)

    def test_ids_unique_and_core_ids_present(self):
        dups = [k for k, v in Counter(self.parser.ids).items() if v > 1]
        self.assertEqual(dups, [])
        for required in (
            "authScreen", "appScreen", "sidebar", "mainPane", "chatHeader", "messages",
            "msgInput", "sendBtn", "backBtn", "emojiPanel", "tabEmoji", "tabSticker", "emojiGrid", "stickerGrid",
            "msgMenu", "mmReacts", "mmList", "lightbox", "activeCall", "callPip", "speakingBadge",
            "infoPanel", "infoBackdrop", "cmdPalette", "cmdInput", "cmdResults", "accentPicker",
            "settingsModal", "accountsModal", "sectionBar", "pushStack", "savedMenuBtn",
            "deviceHistory", "foldersList", "channelReadonly",
        ):
            self.assertIn(required, self.parser.ids, f"ID yo'q: {required}")

    def test_core_functions_and_inline_handlers(self):
        for name in (
            "function esc(", "function asset(", "function bubbleHTML", "function renderMessages",
            "function appendMessage(", "function buildMsgRow(", "function openMsgMenu(",
            "function openLightbox(", "function closeLightbox(", "function initPlayer(",
            "function startCallTimer(", "function updateAllTicks(", "function tickHTML(",
            "function onSendClick(", "function sendSticker(", "function initNewUI(",
            "function captureJoinToken(", "function applySettings(", "function renderAccountButton(",
            "const STICKERS = {", "MAX_ACCOUNTS = 3", "case \"call_pending\":", "case \"call_timeout\":",
        ):
            self.assertIn(name, self.html, f"Belgi yo'q: {name}")
        for handler in self.parser.handlers:
            # onclick="fn(...)" ko'rinishidagi inline handlerlar global funksiyalarga bog'langan bo'lishi kerak
            m = re.match(r"\s*([A-Za-z_$][\w$]*)\s*\(", handler)
            if not m:
                continue
            fn = m.group(1)
            if fn in ("return", "if", "event"):
                continue
            self.assertRegex(
                self.html, rf"(?:function\s+{re.escape(fn)}\s*\(|(?:const|let|var)\s+{re.escape(fn)}\s*=)",
                f"inline handler funksiyasi topilmadi: {fn}",
            )

    def test_security_and_optimistic_markers(self):
        self.assertIn("function esc(s)", self.html)
        self.assertIn("esc(m.content)", self.html)
        self.assertIn("function asset(u)", self.html)
        self.assertIn("asset(m.content)", self.html)
        self.assertIn("if (e.status === 401 || e.status === 403)", self.html)
        self.assertIn("client_id", self.html)
        self.assertIn("_failed", self.html)


if __name__ == "__main__":
    unittest.main(verbosity=2)
