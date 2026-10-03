"""HTML 가격표의 원문 수집과 내부 인증을 검증한다."""

import importlib.util
import json
import threading
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location(
    "scraping", ROOT / "api/internal/scraping.py"
)
scraping = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(scraping)

TOKEN = "local-fixture-token-only-0123456789"
PUBLIC_DNS = [(2, 1, 6, "", ("20.50.2.1", 443))]


class ScrapingTest(unittest.TestCase):
    def test_HTTP_인증이_없으면_본문_검증_전에_401을_반환한다(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), scraping.handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with (
                patch.dict(scraping.os.environ, {"CRON_SECRET": TOKEN}),
                patch.object(scraping.Fetcher, "get") as fetch,
            ):
                connection = HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                connection.request("POST", "/api/internal/scraping", body=b"")
                response = connection.getresponse()
                self.assertEqual(response.status, 401)
                self.assertNotIn(TOKEN.encode(), response.read())
                connection.close()
                fetch.assert_not_called()
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)

    def call(self, source="coreweave-pricing-page", token=TOKEN, fetch=None):
        return scraping.collect(
            json.dumps({"source": source}).encode(),
            "Bearer " + token,
            {"CRON_SECRET": TOKEN},
            fetch=fetch,
        )

    def test_인증이_없거나_다르면_외부_요청을_실행하지_않는다(self):
        with patch.object(scraping.Fetcher, "get") as fetch:
            for authorization in ("", "Bearer wrong", "Bearer " + TOKEN + "x"):
                status, _, body = scraping.collect(
                    b"{}", authorization, {"CRON_SECRET": TOKEN}
                )
                self.assertEqual(status, 401)
                self.assertNotIn(TOKEN.encode(), body)
            fetch.assert_not_called()

    def test_서버_비밀_설정이_없으면_503을_반환한다(self):
        status, _, _ = scraping.collect(b"{}", "", {})
        self.assertEqual(status, 503)

    def test_미등록_출처와_임의_URL은_요청하지_않는다(self):
        with patch.object(scraping.Fetcher, "get") as fetch:
            for value in (
                {"source": "constructor"},
                {"source": "coreweave-pricing-page", "url": "https://evil.example"},
                [],
                {"source": 1},
            ):
                status, _, _ = scraping.collect(
                    json.dumps(value).encode(),
                    "Bearer " + TOKEN,
                    {"CRON_SECRET": TOKEN},
                )
                self.assertEqual(status, 400)
            fetch.assert_not_called()

    def test_사설_주소는_요청하지_않는다(self):
        with (
            patch.object(
                scraping.socket,
                "getaddrinfo",
                return_value=[(2, 1, 6, "", ("127.0.0.1", 443))],
            ),
            patch.object(scraping.Fetcher, "get") as fetch,
        ):
            status, _, _ = self.call()
            self.assertEqual(status, 400)
            fetch.assert_not_called()

    @patch.object(scraping.socket, "getaddrinfo", return_value=PUBLIC_DNS)
    def test_Scrapling의_원문_바이트와_허용_헤더만_반환한다(self, _dns):
        raw = b"<html><body>GPU &amp; $1.2345</body></html>\r\n"
        calls = []

        def fetch(url, **kwargs):
            calls.append((url, kwargs))
            kwargs["content_callback"](raw)
            return SimpleNamespace(
                status=200,
                headers={
                    "Content-Type": "text/html; charset=utf-8",
                    "ETag": '"original"',
                    "Set-Cookie": "secret",
                },
            )

        status, headers, body = self.call(fetch=fetch)
        self.assertEqual(status, 200)
        self.assertEqual(body, raw)
        self.assertEqual(headers["content-type"], "text/html; charset=utf-8")
        self.assertEqual(headers["etag"], '"original"')
        self.assertNotIn("set-cookie", headers)
        url, options = calls[0]
        self.assertEqual(url, "https://www.coreweave.com/pricing")
        self.assertFalse(options["follow_redirects"])
        self.assertEqual(options["retries"], 0)
        self.assertEqual(options["timeout"], 15)
        self.assertNotIn(TOKEN, repr(options))

    @patch.object(scraping.socket, "getaddrinfo", return_value=PUBLIC_DNS)
    def test_리다이렉트는_다음_주소를_조회하지_않는다(self, _dns):
        calls = []

        def fetch(url, **kwargs):
            calls.append(url)
            return SimpleNamespace(
                status=302, headers={"Location": "https://evil.example"}
            )

        status, headers, body = self.call(fetch=fetch)
        self.assertEqual(status, 302)
        self.assertNotIn("location", headers)
        self.assertEqual(body, b"")
        self.assertEqual(len(calls), 1)

    @patch.object(scraping.socket, "getaddrinfo", return_value=PUBLIC_DNS)
    def test_원문_크기를_초과하면_후보로_전달하지_않는다(self, _dns):
        def fetch(_url, **kwargs):
            kwargs["content_callback"](b"x" * (5 * 1024 * 1024 + 1))
            return SimpleNamespace(status=200, headers={"Content-Type": "text/html"})

        status, _, body = self.call(fetch=fetch)
        self.assertEqual(status, 413)
        self.assertLess(len(body), 256)

    @patch.object(scraping.socket, "getaddrinfo", return_value=PUBLIC_DNS)
    def test_수집_오류의_내부_내용은_응답에_포함하지_않는다(self, _dns):
        def fetch(_url, **_kwargs):
            raise RuntimeError(TOKEN)

        status, _, body = self.call(fetch=fetch)
        self.assertEqual(status, 502)
        self.assertNotIn(TOKEN.encode(), body)


if __name__ == "__main__":
    unittest.main()
