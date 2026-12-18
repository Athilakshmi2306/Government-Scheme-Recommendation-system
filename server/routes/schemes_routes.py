"""SETU backend - scheme routes.

GET routes are public (the citizen portal reads them with no auth).
POST/PUT/DELETE and /reset/default require a valid admin JWT.
"""

from flask import Blueprint, jsonify, request

from db.database import get_schemes, load_seed, mutate_schemes, save_schemes
from middleware import require_admin

bp = Blueprint("schemes", __name__)


@bp.get("/")
def list_schemes():
    return jsonify(get_schemes())


@bp.get("/<scheme_id>")
def get_scheme(scheme_id):
    scheme = next((s for s in get_schemes() if s.get("id") == scheme_id), None)
    if not scheme:
        return jsonify(error="Scheme not found."), 404
    return jsonify(scheme)


@bp.post("/")
@require_admin
def create_scheme():
    s = request.get_json(silent=True) or {}
    if not all(s.get(k) for k in ("id", "name", "ministry", "category", "summary")):
        return jsonify(error="id, name, ministry, category and summary are required."), 400

    scheme = {"tags": [], "benefits": [], "documents": [], "process": "", "criteria": {}, **s}

    def op(items):
        if any(x.get("id") == s["id"] for x in items):
            return None, False
        items.append(scheme)
        return items, True

    if not mutate_schemes(op):
        return jsonify(error=f'A scheme with id "{s["id"]}" already exists.'), 409
    return jsonify(scheme), 201


@bp.put("/<scheme_id>")
@require_admin
def update_scheme(scheme_id):
    changes = request.get_json(silent=True) or {}

    def op(items):
        for i, x in enumerate(items):
            if x.get("id") == scheme_id:
                items[i] = {**x, **changes, "id": scheme_id}
                return items, items[i]
        return None, None

    updated = mutate_schemes(op)
    if updated is None:
        return jsonify(error="Scheme not found."), 404
    return jsonify(updated)


@bp.delete("/<scheme_id>")
@require_admin
def delete_scheme(scheme_id):
    def op(items):
        for i, x in enumerate(items):
            if x.get("id") == scheme_id:
                del items[i]
                return items, True
        return None, False

    if not mutate_schemes(op):
        return jsonify(error="Scheme not found."), 404
    return jsonify(deleted=scheme_id)


@bp.post("/reset/default")
@require_admin
def reset_default():
    """Wipes all schemes and re-seeds from the original 18-scheme dataset."""
    seed = load_seed()
    save_schemes(seed)
    return jsonify(seed)
