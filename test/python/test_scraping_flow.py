"""고정 HTTP 원문으로 Scrapling부터 기존 가격 파서까지 검증한다."""

import json
import subprocess
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

from test_scraping import PUBLIC_DNS, ROOT, TOKEN, scraping


class ScrapingFlowTest(unittest.TestCase):
    def test_HTML_8개_출처의_실제_Scrapling과_기존_가격_파서_결과가_같다(self):
        files = {
            "coreweave-pricing-page": "coreweave",
            "nebius-pricing-page": "nebius",
            "crusoe-pricing-page": "crusoe",
            "digitalocean-gpu-pricing-page": "digitalocean",
            "hyperstack-pricing-page": "hyperstack",
            "hot-aisle-pricing-page": "hotaisle",
            "runpod-pricing-page": "runpod",
            "google-cloud-gpu-pricing-page": "gcp-accelerator-optimized",
        }
        received_auth = []

        class FixtureHandler(BaseHTTPRequestHandler):
            def do_GET(self):
                received_auth.append(self.headers.get("authorization"))
                raw = (
                    ROOT / f"test/support/ingestion/gpu/{files[self.path[1:]]}.html"
                ).read_bytes()
                self.send_response(200)
                self.send_header("content-type", "text/html")
                self.send_header("content-length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def log_message(self, _format, *_args):
                pass

        upstream = ThreadingHTTPServer(("127.0.0.1", 0), FixtureHandler)
        service = ThreadingHTTPServer(("127.0.0.1", 0), scraping.handler)
        threads = [
            threading.Thread(target=server.serve_forever, daemon=True)
            for server in (upstream, service)
        ]
        for thread in threads:
            thread.start()
        fixture_sources = {
            key: {**value, "url": f"http://127.0.0.1:{upstream.server_port}/{key}"}
            for key, value in scraping.SOURCES.items()
        }
        try:
            with (
                patch.dict(scraping.SOURCES, fixture_sources, clear=True),
                patch.dict(scraping.os.environ, {"CRON_SECRET": TOKEN}),
                patch.object(scraping.socket, "getaddrinfo", return_value=PUBLIC_DNS),
            ):
                result = subprocess.run(
                    [
                        "node",
                        "--conditions=react-server",
                        "--import",
                        "tsx",
                        "test/support/scrapling-http-flow.ts",
                        f"http://127.0.0.1:{service.server_port}/api/internal/scraping",
                    ],
                    cwd=ROOT,
                    capture_output=True,
                    check=False,
                    text=True,
                    encoding="utf-8",
                    timeout=60,
                )
            self.assertEqual(result.returncode, 0, result.stderr)
            report = json.loads(result.stdout)
            self.assertEqual(report["sources"], 8)
            self.assertGreater(report["rows"], 0)
            self.assertEqual(received_auth, [None] * 8)
        finally:
            for server in (upstream, service):
                server.shutdown()
                server.server_close()
            for thread in threads:
                thread.join(timeout=2)
