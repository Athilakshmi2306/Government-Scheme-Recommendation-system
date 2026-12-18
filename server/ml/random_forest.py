"""SETU backend - random forest eligibility model (scikit-learn).

The forest takes the rule engine's per-criterion match features for a
(profile, scheme) pair and outputs P(eligible) in 0..1. Because the features
are scheme-independent match flags, the model keeps working when an admin adds
or edits schemes - no retrain needed.

IMPORTANT - training data: there is no real application/approval history in
this project, so by default the forest is trained on SYNTHETIC citizens whose
labels are sampled from a noisy, soft version of the rules. It therefore
reproduces (and smooths) the rule logic; it does NOT yet know anything about
real-world approval outcomes. Feed real outcomes via `python -m ml.train
--feedback outcomes.json` and it will learn from them.
"""

import json
import math
import os
import random

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, roc_auc_score
from sklearn.model_selection import train_test_split

from ml.rule_engine import FEATURE_NAMES, evaluate, feature_vector, normalize_profile

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_FILE = os.path.join(BASE_DIR, "model.joblib")

OCCUPATIONS = ["farmer", "student", "salaried", "self-employed", "unemployed", "homemaker", "senior citizen"]
EDUCATION = ["below 8th", "8th pass", "10th pass", "12th pass", "graduate", "postgraduate"]
CATEGORIES = ["General", "OBC", "SC", "ST", "EWS"]
GENDERS = ["female", "male", "other"]
AREAS = ["urban", "rural"]


def _random_profile(rng):
    income = int(min(rng.lognormvariate(12.2, 0.9), 3_000_000))
    return {
        "age": rng.randint(5, 85),
        "income": income,
        "gender": rng.choice(GENDERS),
        "category": rng.choice(CATEGORIES),
        "area": rng.choice(AREAS),
        "occupation": rng.choice(OCCUPATIONS),
        "education": rng.choice(EDUCATION),
        "disability": rng.random() < 0.12,
    }


def _soft_label(rule_pct, hard_fail, rng):
    """Sample a noisy 0/1 label: probability rises smoothly with the rule score."""
    p = 1 / (1 + math.exp(-9 * (rule_pct / 100 - 0.55)))
    if hard_fail:
        p *= 0.05
    return 1 if rng.random() < p else 0


def build_synthetic(schemes, n_profiles=2500, seed=42):
    rng = random.Random(seed)
    X, y = [], []
    for _ in range(n_profiles):
        profile = normalize_profile(_random_profile(rng))
        for s in schemes:
            res, feats = evaluate(profile, s)
            X.append(feature_vector(feats))
            y.append(_soft_label(res["score"], res["hardFail"], rng))
    return np.array(X), np.array(y)


def build_from_feedback(path, schemes):
    """Real outcomes: [{"profile": {...}, "schemeId": "pm-kisan", "approved": true}, ...]"""
    by_id = {s["id"]: s for s in schemes}
    with open(path, "r", encoding="utf-8") as f:
        rows = json.load(f)
    X, y = [], []
    for r in rows:
        s = by_id.get(r.get("schemeId"))
        if not s:
            continue
        _, feats = evaluate(normalize_profile(r["profile"]), s)
        X.append(feature_vector(feats))
        y.append(1 if r.get("approved") else 0)
    return np.array(X), np.array(y)


def train(schemes, feedback_path=None, n_profiles=2500, save=True):
    X, y = build_synthetic(schemes, n_profiles)
    info = {"trainedOn": "synthetic", "syntheticRows": int(len(y)), "realRows": 0}

    if feedback_path and os.path.exists(feedback_path):
        Xr, yr = build_from_feedback(feedback_path, schemes)
        if len(yr):
            # real outcomes count 5x so they outweigh the synthetic prior
            X = np.vstack([X] + [Xr] * 5)
            y = np.concatenate([y] + [yr] * 5)
            info.update(trainedOn="synthetic + real feedback", realRows=int(len(yr)))

    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    model = RandomForestClassifier(
        n_estimators=150, max_depth=12, min_samples_leaf=5,
        random_state=42, n_jobs=-1, class_weight="balanced",
    )
    model.fit(X_tr, y_tr)
    proba = model.predict_proba(X_te)[:, 1]
    info.update(
        nEstimators=150,
        holdoutAccuracy=round(float(accuracy_score(y_te, proba >= 0.5)), 4),
        holdoutAUC=round(float(roc_auc_score(y_te, proba)), 4),
        featureImportance={n: round(float(v), 4) for n, v in
                           sorted(zip(FEATURE_NAMES, model.feature_importances_), key=lambda t: -t[1])},
        note=("Labels are synthetic (sampled from the rules), so accuracy measures how well the "
              "forest reproduces the rule logic, not real approval outcomes."
              if info["realRows"] == 0 else
              "Trained with real feedback; synthetic rows act as a prior."),
    )
    if save:
        joblib.dump({"model": model, "info": info, "features": FEATURE_NAMES}, MODEL_FILE)
    return model, info


_cache = {"model": None, "info": None}


def load_or_train(schemes):
    if _cache["model"] is not None:
        return _cache["model"], _cache["info"]
    if os.path.exists(MODEL_FILE):
        try:
            blob = joblib.load(MODEL_FILE)
            if blob.get("features") == FEATURE_NAMES:
                _cache["model"], _cache["info"] = blob["model"], blob["info"]
                return _cache["model"], _cache["info"]
        except Exception:
            pass
    print("Training random forest (first run)...")
    model, info = train(schemes)
    _cache["model"], _cache["info"] = model, info
    return model, info


def reload_model():
    _cache["model"] = None
    _cache["info"] = None


def predict_proba(model, feature_dicts):
    if not feature_dicts:
        return []
    X = np.array([feature_vector(f) for f in feature_dicts])
    return model.predict_proba(X)[:, 1].tolist()
