"""SETU backend - data store.

Plain JSON files on disk (no native database engine), so the backend runs
anywhere Python runs with nothing to compile. Reads/writes are guarded by a
lock and written atomically (temp file + rename) so a crash mid-write can
never leave a half-written schemes.json behind.
"""

import json
import os
import tempfile
import threading

from werkzeug.security import generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
SCHEMES_FILE = os.path.join(DATA_DIR, "schemes.json")
ADMIN_FILE = os.path.join(DATA_DIR, "admin.json")
SEED_FILE = os.path.join(BASE_DIR, "schemes-seed.json")

_lock = threading.RLock()


def _read_json(path, fallback):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return fallback


def _write_json(path, data):
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        os.replace(tmp, path)
    except Exception:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise


def load_seed():
    """The original 18 schemes shipped with the project."""
    return _read_json(SEED_FILE, [])


def init():
    """Create the data dir and seed schemes + the admin account on first run."""
    with _lock:
        os.makedirs(DATA_DIR, exist_ok=True)

        if not os.path.exists(SCHEMES_FILE):
            seed = load_seed()
            _write_json(SCHEMES_FILE, seed)
            print(f"Seeded {len(seed)} schemes.")

        if not os.path.exists(ADMIN_FILE):
            username = os.getenv("ADMIN_USERNAME", "admin")
            password = os.getenv("ADMIN_PASSWORD", "setu2026")
            _write_json(ADMIN_FILE, [{
                "id": 1,
                "username": username,
                "password_hash": generate_password_hash(password),
            }])
            print(f'Seeded admin user "{username}". Change the password in production.')


def get_schemes():
    with _lock:
        return _read_json(SCHEMES_FILE, [])


def save_schemes(items):
    with _lock:
        _write_json(SCHEMES_FILE, items)


def get_admin_users():
    with _lock:
        return _read_json(ADMIN_FILE, [])


def mutate_schemes(fn):
    """Run read-modify-write under one lock. `fn(list)` returns (new_list, result)."""
    with _lock:
        items = get_schemes()
        new_items, result = fn(items)
        if new_items is not None:
            save_schemes(new_items)
        return result
