"""SETU backend - server entry point (Flask).

Serves the REST API under /api and the existing static frontend (the
govscheme-ai folder) from the same origin, so there is no CORS setup to
worry about in normal use - one server, one port.

Run:  python app.py
"""

import os
import sys

from dotenv import load_dotenv
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)
load_dotenv(os.path.join(BASE_DIR, ".env"))

from db import database  # noqa: E402
from routes import analytics_routes, auth_routes, recommend_routes, schemes_routes  # noqa: E402

FRONTEND_DIR = os.path.abspath(os.path.join(BASE_DIR, ".."))
PORT = int(os.getenv("PORT", "4000"))

app = Flask(__name__, static_folder=None)
app.json.ensure_ascii = False
app.json.sort_keys = False
app.url_map.strict_slashes = False
CORS(app)

database.init()

# Warm up: load (or train on first run) the random forest so the first request is fast.
from ml import random_forest  # noqa: E402
random_forest.load_or_train(database.get_schemes())

app.register_blueprint(auth_routes.bp, url_prefix="/api/auth")
app.register_blueprint(schemes_routes.bp, url_prefix="/api/schemes")
app.register_blueprint(analytics_routes.bp, url_prefix="/api/analytics")
app.register_blueprint(recommend_routes.bp, url_prefix="/api/recommend")
app.register_blueprint(recommend_routes.search_bp, url_prefix="/api/search")


@app.get("/api/health")
def health():
    from datetime import datetime, timezone
    return jsonify(status="ok", time=datetime.now(timezone.utc).isoformat())


# ---- static frontend (index.html, /user, /admin, /css, /js) ---------------
@app.get("/")
@app.get("/<path:path>")
def frontend(path="index.html"):
    if path.startswith("api/"):
        return jsonify(error="Not found."), 404

    # Never expose backend code, .env, or the JSON database over HTTP.
    first = path.replace("\\", "/").split("/")[0]
    if first in ("server", "node_modules") or first.startswith("."):
        return jsonify(error="Not found."), 404

    full = os.path.abspath(os.path.join(FRONTEND_DIR, path))
    if os.path.isdir(full):
        path = os.path.join(path, "index.html")
    return send_from_directory(FRONTEND_DIR, path)


@app.errorhandler(HTTPException)
def http_error(e):
    return jsonify(error={404: "Not found.", 405: "Method not allowed."}.get(e.code, e.description)), e.code


@app.errorhandler(Exception)
def server_error(e):
    app.logger.exception(e)
    return jsonify(error="Internal server error."), 500


if __name__ == "__main__":
    print(f"\n  Setu server running -> http://localhost:{PORT}")
    print(f"  Citizen portal      -> http://localhost:{PORT}/user/index.html")
    print(f"  Admin panel         -> http://localhost:{PORT}/admin/login.html")
    print(f"  API base            -> http://localhost:{PORT}/api\n")
    app.run(host="0.0.0.0", port=PORT, debug=False, threaded=True)
