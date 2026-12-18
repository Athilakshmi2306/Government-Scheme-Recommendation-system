"""SETU backend - recommendation + search routes.

POST /api/recommend        rule engine + random forest (+ semantic if `query`)
POST /api/search           semantic search over schemes   (also GET ?q=)
GET  /api/recommend/model  random forest training info / feature importance
POST /api/recommend/retrain (admin) retrain the forest, optionally on real feedback
"""

import os

from flask import Blueprint, jsonify, request

from db.database import DATA_DIR, get_schemes
from middleware import require_admin
from ml import random_forest as rf
from ml import rule_engine as rules
from ml import semantic_search as sem

bp = Blueprint("recommend", __name__)

W_RULE, W_ML, W_SEM = 0.5, 0.3, 0.2


@bp.post("/")
def recommend():
    body = request.get_json(silent=True) or {}
    raw_profile = body.get("profile")
    if not isinstance(raw_profile, dict) or raw_profile.get("age") in (None, "") \
            or raw_profile.get("income") in (None, ""):
        return jsonify(error="profile with at least age and income is required."), 400

    query = (body.get("query") or "").strip()
    limit = body.get("limit")

    schemes = get_schemes()
    profile = rules.normalize_profile(raw_profile)
    model, _ = rf.load_or_train(schemes)

    evaluated = [rules.evaluate(profile, s) for s in schemes]
    ml_probs = rf.predict_proba(model, [f for _, f in evaluated])
    sem_scores = sem.get_index(schemes).score_all(query) if query else {}

    results = []
    for s, (res, _), p in zip(schemes, evaluated, ml_probs):
        rule_s = res["score"] / 100
        if query:
            final = W_RULE * rule_s + W_ML * p + W_SEM * sem_scores.get(s["id"], 0.0)
        else:
            final = (W_RULE * rule_s + W_ML * p) / (W_RULE + W_ML)
        pct = round(final * 100)
        if res["hardFail"]:
            pct = min(pct, 22)  # a failed hard rule can never look like a good match
        pct = max(0, min(100, pct))
        results.append({
            "scheme": s,
            "score": pct,
            "reasons": res["reasons"],
            "eligible": pct >= 55,
            "label": rules.score_label(pct),
            "breakdown": {
                "rule": res["score"],
                "randomForest": round(p * 100),
                **({"semantic": round(sem_scores.get(s["id"], 0.0) * 100)} if query else {}),
            },
        })

    results.sort(key=lambda r: r["score"], reverse=True)
    if isinstance(limit, int) and limit > 0:
        results = results[:limit]
    return jsonify(results)


@bp.get("/model")
def model_info():
    _, info = rf.load_or_train(get_schemes())
    return jsonify(info)


@bp.post("/retrain")
@require_admin
def retrain():
    feedback = os.path.join(DATA_DIR, "feedback.json")
    rf.reload_model()
    _, info = rf.train(get_schemes(), feedback if os.path.exists(feedback) else None)
    rf.reload_model()
    return jsonify(info)


# ---- search -----------------------------------------------------------------
search_bp = Blueprint("search", __name__)


def _do_search(query, limit):
    index = sem.get_index(get_schemes())
    return jsonify({"query": query, "backend": index.backend, "results": index.search(query, limit)})


@search_bp.get("/")
def search_get():
    q = (request.args.get("q") or "").strip()
    if not q:
        return jsonify(error="Query parameter q is required."), 400
    return _do_search(q, int(request.args.get("limit", 10)))


@search_bp.post("/")
def search_post():
    body = request.get_json(silent=True) or {}
    q = (body.get("query") or "").strip()
    if not q:
        return jsonify(error="query is required."), 400
    return _do_search(q, int(body.get("limit", 10)))
