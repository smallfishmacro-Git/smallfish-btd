"""
Vercel serverless function: Breadth Thrust Score (version 2) data proxy.
Fetches the pre-computed btd_thrusts_v2.json (compute_thrust_v2_json.py in the
market-dashboard repo, run by GitHub Actions) and serves it. All computation
happens in GitHub Actions; this function is a thin passthrough.
"""
from http.server import BaseHTTPRequestHandler
import urllib.request

GITHUB_JSON = (
    "https://raw.githubusercontent.com/"
    "smallfishmacro-Git/market-dashboard/main/"
    "data/datasets/btd_thrusts_v2.json"
)


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            req = urllib.request.Request(GITHUB_JSON, headers={"User-Agent": "SmallFish/1.0"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                payload = resp.read()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            # Cache at the CDN for 2 min, then fetch again before answering: a signal page must not open with the data of the day before
            self.send_header("Cache-Control", "public, max-age=0, s-maxage=120")
            self.end_headers()
            self.wfile.write(payload)
        except Exception as e:
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(f'{{"error":"Failed to fetch pre-computed data: {e}"}}'.encode())

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
