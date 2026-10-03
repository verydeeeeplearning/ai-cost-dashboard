"""등록한 HTML 가격표를 Scrapling으로 수집하는 서버 전용 함수다."""

import gzip
import hmac
import ipaddress
import json
import logging
import os
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from curl_cffi import CurlError
from scrapling.fetchers import Fetcher

SOURCES = json.loads(
    (
        Path(__file__).resolve().parents[2]
        / "src/infrastructure/ingestion/html/sources.json"
    ).read_text(encoding="utf-8")
)
REQUEST_MAX_BYTES = 512
WIRE_MAX_BYTES = 4 * 1024 * 1024
ALLOWED_HEADERS = {"content-type", "etag", "last-modified", "retry-after"}
USER_AGENT = "AI-Cost-Dashboard/1.0 (+public-price-ingestion)"
# 원문·내부 요청 정보를 라이브러리 로그에 기록하지 않는다.
logging.getLogger("scrapling").setLevel(logging.CRITICAL)


def error(status, code):
    return (
        status,
        {"content-type": "application/json"},
        json.dumps({"error": code}).encode(),
    )


def authorization_error(authorization, env):
    secret = env.get("CRON_SECRET", "")
    if not secret:
        return error(503, "SCRAPLING_NOT_CONFIGURED")
    if not hmac.compare_digest(authorization.encode(), ("Bearer " + secret).encode()):
        return error(401, "UNAUTHORIZED")
    return None


def collect(payload, authorization, env, *, fetch=None):
    """출처 키를 인증하고, 원문과 허용 헤더만 반환한다."""
    rejected = authorization_error(authorization, env)
    if rejected is not None:
        return rejected
    if len(payload) > REQUEST_MAX_BYTES:
        return error(413, "REQUEST_TOO_LARGE")
    try:
        request = json.loads(payload)
        if not isinstance(request, dict) or set(request) != {"source"}:
            return error(400, "SOURCE_NOT_ALLOWED")
        key = request["source"]
        if not isinstance(key, str) or key not in SOURCES:
            return error(400, "SOURCE_NOT_ALLOWED")
    except (ValueError, UnicodeError):
        return error(400, "INVALID_REQUEST")

    source = SOURCES[key]
    url = source["url"]
    try:
        addresses = socket.getaddrinfo(
            urlsplit(url).hostname, 443, type=socket.SOCK_STREAM
        )
        if not addresses or any(
            not ipaddress.ip_address(item[4][0]).is_global for item in addresses
        ):
            return error(400, "SOURCE_ADDRESS_NOT_ALLOWED")
    except (OSError, ValueError):
        return error(502, "SOURCE_DNS_FAILED")

    body = bytearray()
    exceeded = False

    def receive(chunk):
        nonlocal exceeded
        if exceeded or len(body) + len(chunk) > source["maxBytes"]:
            exceeded = True
            return 0
        body.extend(chunk)
        return len(chunk)

    try:
        page = (fetch or Fetcher.get)(
            url,
            headers={"accept": "text/html", "user-agent": USER_AGENT},
            stealthy_headers=False,
            impersonate=None,
            follow_redirects=False,
            retries=0,
            timeout=15,
            content_callback=receive,
        )
        if exceeded:
            return error(413, "SOURCE_RESPONSE_TOO_LARGE")
        headers = {
            str(key).lower(): str(value)
            for key, value in page.headers.items()
            if str(key).lower() in ALLOWED_HEADERS
        }
        # 실패 응답의 원문은 근거로 보관하지 않는다. 상태와 Retry-After만 기존 실행기에 전달한다.
        return page.status, headers, bytes(body) if 200 <= page.status < 300 else b""
    except (CurlError, OSError, ValueError, RuntimeError):
        return error(
            413 if exceeded else 502,
            "SOURCE_RESPONSE_TOO_LARGE" if exceeded else "SOURCE_TRANSPORT_FAILED",
        )


class handler(BaseHTTPRequestHandler):
    """Vercel Python Runtime과 로컬 HTTP 서버의 진입점이다."""

    def do_POST(self):
        rejected = authorization_error(
            self.headers.get("authorization", ""), os.environ
        )
        if rejected is not None:
            self.respond(*rejected)
            return
        try:
            length = int(self.headers.get("content-length", "0"))
        except ValueError:
            length = 0
        if not 0 < length <= REQUEST_MAX_BYTES:
            result = error(
                413 if length > REQUEST_MAX_BYTES else 400, "INVALID_REQUEST"
            )
        else:
            self.connection.settimeout(20)
            try:
                result = collect(
                    self.rfile.read(length),
                    self.headers.get("authorization", ""),
                    os.environ,
                )
            except (OSError, TimeoutError):
                result = error(408, "REQUEST_TIMEOUT")
        self.respond(*result)

    def do_GET(self):
        self.respond(*error(405, "METHOD_NOT_ALLOWED"))

    def respond(self, status, headers, body):
        # Python 함수의 응답 크기를 줄이고, Next.js fetch가 해제한 원문을 기존 파서로 전달한다.
        # 원문 한도는 collect와 SourceHttpClient가 각각 검사한다.
        if 200 <= status < 300 and body:
            body = gzip.compress(body, mtime=0)
            if len(body) > WIRE_MAX_BYTES:
                status, headers, body = error(413, "SOURCE_RESPONSE_TOO_LARGE")
            else:
                headers = {**headers, "content-encoding": "gzip"}
        self.send_response(status)
        for key, value in headers.items():
            self.send_header(key, value)
        self.send_header("cache-control", "private, no-store")
        self.send_header("x-content-type-options", "nosniff")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, _format, *_args):
        pass


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(
        description="Scrapling 가격표 수집 함수의 로컬 실행이다."
    )
    parser.add_argument("--port", type=int, default=5328)
    args = parser.parse_args()
    ThreadingHTTPServer(("127.0.0.1", args.port), handler).serve_forever()
