"""
Vercel serverless function: Buy The Dip data proxy.
Fetches pre-computed btd_indicators.json from the market-dashboard
GitHub repo and serves it.  All heavy computation is done in GitHub
Actions — this function is a thin passthrough.
"""
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import urllib.request
import ssl

# ── Pre-computed JSON URL ────────────────────────────────────────────────────
GITHUB_JSON = (
    "https://raw.githubusercontent.com/"
    "smallfishmacro-Git/market-dashboard/main/"
    "data/datasets/btd_indicators.json"
)

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            # Fetch the pre-computed JSON from GitHub (~2 MB, typically <500ms)
            req = urllib.request.Request(
                GITHUB_JSON,
                headers={"User-Agent": "SmallFish/1.0"},
            )
            with urllib.request.urlopen(req, context=ctx, timeout=10) as resp:
                payload = resp.read()

            force = "force" in parse_qs(urlparse(self.path).query)

            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            if force:
                # REFRESH button: always the latest file, never a cached copy
                self.send_header("Cache-Control", "no-store")
            else:
                # CDN cache 5 min, then at most 1 min of stale data while it
                # revalidates (was 24 h: a region's first visitor after a data
                # update could get the previous day's file)
                self.send_header(
                    "Cache-Control",
                    "s-maxage=300, stale-while-revalidate=60"
                )
            self.end_headers()
            self.wfile.write(payload)

        except Exception as e:
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(
                f'{{"error":"Failed to fetch pre-computed data: {e}"}}'.encode()
            )

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
