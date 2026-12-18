"""SETU backend - auth routes."""

import datetime

import jwt
from flask import Blueprint, g, jsonify, request
from werkzeug.security import check_password_hash

from db.database import get_admin_users
from middleware import jwt_secret, require_admin

bp = Blueprint("auth", __name__)


@bp.post("/login")
def login():
    body = request.get_json(silent=True) or {}
    username = body.get("username")
    password = body.get("password")
    if not username or not password:
        return jsonify(error="Username and password are required."), 400

    user = next((u for u in get_admin_users() if u["username"] == username), None)
    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify(error="Incorrect username or password."), 401

    now = datetime.datetime.now(datetime.timezone.utc)
    token = jwt.encode(
        {"sub": str(user["id"]), "username": user["username"],
         "iat": now, "exp": now + datetime.timedelta(hours=8)},
        jwt_secret(),
        algorithm="HS256",
    )
    return jsonify(token=token, username=user["username"], expiresIn="8h")


@bp.get("/verify")
@require_admin
def verify():
    """Lets the frontend confirm a stored token is still valid on page load."""
    return jsonify(valid=True, username=g.admin.get("username"))
