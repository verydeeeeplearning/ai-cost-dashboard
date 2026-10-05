"""Local prototype preview. Serves only the four browser assets."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
ALLOWED = {'/', '/index.html', '/styles.css', '/app.js', '/assets/PretendardVariable.woff2'}

class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if urlsplit(self.path).path not in ALLOWED:
            self.send_error(404)
            return
        super().do_GET()

    def do_HEAD(self):
        if urlsplit(self.path).path not in ALLOWED:
            self.send_error(404)
            return
        super().do_HEAD()

    def log_message(self, *args):
        pass

if __name__ == '__main__':
    print('Preview: http://127.0.0.1:56120/ - stop with Ctrl+C', flush=True)
    ThreadingHTTPServer(('127.0.0.1', 56120), Preview).serve_forever()
