"""SETU backend - admin auth helpers.

`require_admin` verifies the Bearer JWT issued by POST /api/auth/login.
Decorate any route that only admins should reach.
"""

import os
from functools import wraps

import jwt
from flask import g, jsonify, request


def jwt_secret():
    return os.getenv("JWT_SECRET", "setu-dev-secret")


def require_admin(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        token = header[7:] if header.startswith("Bearer ") else None

        if not token:
            return jsonify(error="Missing or malformed Authorization header."), 401

        try:
            g.admin = jwt.decode(token, jwt_secret(), algorithms=["HS256"])
        except jwt.PyJWTError:
            return jsonify(error="Invalid or expired session. Please log in again."), 401

        return view(*args, **kwargs)

    return wrapper
