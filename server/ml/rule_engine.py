"""SETU backend - rule engine (Python port of js/engine.js).

A transparent weighted scorer: the citizen profile is compared field by
field with each scheme's structured criteria. `evaluate()` returns the same
0-100 score + reasons the browser engine produces, AND a numeric feature
vector that the random forest uses as its input.
"""

import math

WEIGHTS = {
    "income": 26, "age": 18, "occupation": 18, "category": 14,
    "gender": 10, "states": 8, "education": 6, "disability": 12,
}

FEATURE_NAMES = [
    "has_income", "income_ratio", "income_ok", "income_near",
    "has_age", "age_ok",
    "has_occupation", "occupation_match",
    "has_category", "category_match",
    "has_gender", "gender_ok",
    "has_area", "area_match",
    "has_education", "education_match",
    "has_disability", "disability_match", "disability_required_unmet",
    "hard_fail", "n_criteria", "age", "log_income",
]


def fmt_inr(n):
    """Indian digit grouping: 1000000 -> 10,00,000 (matches toLocaleString('en-IN'))."""
    s = str(int(n))
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts + [tail])


def _js_round(x):
    return int(math.floor(x + 0.5))  # JS Math.round, not banker's rounding


def normalize_profile(p):
    """Accepts the exact profile object the frontend stores in localStorage."""
    p = dict(p or {})
    area = str(p.get("area", "")).strip().lower()
    area = area.replace(" area", "").strip()
    out = {
        "name": p.get("name", ""),
        "age": float(p.get("age") or 0),
        "income": float(p.get("income") or 0),
        "gender": str(p.get("gender", "")).strip().lower(),
        "category": str(p.get("category", "")).strip().lower(),
        "area": area,
        "occupation": str(p.get("occupation", "")).strip().lower(),
        "education": str(p.get("education", "")).strip().lower(),
        "disability": bool(p.get("disability")) if not isinstance(p.get("disability"), str)
                      else p.get("disability").strip().lower() in ("yes", "true", "1"),
    }
    out["occupationLabel"] = p.get("occupationLabel") or out["occupation"].title()
    out["genderLabel"] = p.get("genderLabel") or out["gender"].title()
    out["educationLabel"] = p.get("educationLabel") or out["education"].title()
    out["categoryLabel"] = p.get("category") or ""
    return out


def _lower_list(v):
    return [str(x).strip().lower() for x in v] if isinstance(v, list) else []


def evaluate(profile, scheme):
    """profile must already be normalised. Returns (result_dict, feature_dict)."""
    c = scheme.get("criteria") or {}
    earned = 0.0
    possible = 0.0
    reasons = []
    hard_fail = False
    f = {k: 0.0 for k in FEATURE_NAMES}

    # Income ceiling
    if isinstance(c.get("maxIncome"), (int, float)) and not isinstance(c.get("maxIncome"), bool):
        mx = c["maxIncome"]
        possible += WEIGHTS["income"]
        f["has_income"] = 1
        f["income_ratio"] = min(profile["income"] / mx, 3.0) if mx else 3.0
        if profile["income"] <= mx:
            earned += WEIGHTS["income"]
            f["income_ok"] = 1
            reasons.append(f"Household income is within the ₹{fmt_inr(mx)} limit")
        elif profile["income"] <= mx * 1.25:
            earned += WEIGHTS["income"] * 0.35
            f["income_near"] = 1
            reasons.append(f"Income is close to, but slightly above, the ₹{fmt_inr(mx)} limit")
        else:
            hard_fail = True

    # Age range
    if c.get("minAge") or c.get("maxAge"):
        possible += WEIGHTS["age"]
        f["has_age"] = 1
        min_ok = profile["age"] >= c["minAge"] if c.get("minAge") else True
        max_ok = profile["age"] <= c["maxAge"] if c.get("maxAge") else True
        if min_ok and max_ok:
            earned += WEIGHTS["age"]
            f["age_ok"] = 1
            reasons.append(f"Age {int(profile['age'])} fits the required range")
        else:
            hard_fail = True

    # Occupation
    if c.get("occupation"):
        possible += WEIGHTS["occupation"]
        f["has_occupation"] = 1
        if profile["occupation"] in _lower_list(c["occupation"]):
            earned += WEIGHTS["occupation"]
            f["occupation_match"] = 1
            reasons.append(f'Open to applicants with occupation "{profile["occupationLabel"]}"')

    # Social category
    if c.get("category"):
        possible += WEIGHTS["category"]
        f["has_category"] = 1
        if profile["category"] in _lower_list(c["category"]):
            earned += WEIGHTS["category"]
            f["category_match"] = 1
            reasons.append(f"Reserved / open for {profile['categoryLabel']} category")

    # Gender
    if c.get("gender"):
        possible += WEIGHTS["gender"]
        f["has_gender"] = 1
        if profile["gender"] in _lower_list(c["gender"]):
            earned += WEIGHTS["gender"]
            f["gender_ok"] = 1
            reasons.append(f"Available for applicants who identify as {profile['genderLabel']}")
        else:
            hard_fail = True

    # Geography
    if c.get("states"):
        possible += WEIGHTS["states"]
        f["has_area"] = 1
        if c["states"] == "all" or c["states"] == profile["area"]:
            earned += WEIGHTS["states"]
            f["area_match"] = 1
            reasons.append("Available across all states" if c["states"] == "all"
                           else f"Matches your {profile['area']} location")
        else:
            earned += WEIGHTS["states"] * 0.15

    # Education
    if c.get("education"):
        possible += WEIGHTS["education"]
        f["has_education"] = 1
        if profile["education"] in _lower_list(c["education"]):
            earned += WEIGHTS["education"]
            f["education_match"] = 1
            reasons.append(f"Meets the {profile['educationLabel']} qualification requirement")

    # Disability
    if isinstance(c.get("disability"), bool):
        possible += WEIGHTS["disability"]
        f["has_disability"] = 1
        if c["disability"] == profile["disability"]:
            earned += WEIGHTS["disability"]
            f["disability_match"] = 1
            if c["disability"]:
                reasons.append("Designed for persons with disabilities")
        elif c["disability"] and not profile["disability"]:
            hard_fail = True
            f["disability_required_unmet"] = 1

    if possible == 0:
        possible = 1

    pct = _js_round(earned / possible * 100)
    if hard_fail:
        pct = min(pct, 22)
    pct = max(0, min(100, pct))

    f["hard_fail"] = 1 if hard_fail else 0
    f["n_criteria"] = sum(f[k] for k in (
        "has_income", "has_age", "has_occupation", "has_category",
        "has_gender", "has_area", "has_education", "has_disability"))
    f["age"] = profile["age"]
    f["log_income"] = math.log1p(profile["income"])

    result = {"score": pct, "reasons": reasons[:3], "eligible": pct >= 55, "hardFail": hard_fail}
    return result, f


def feature_vector(feature_dict):
    return [float(feature_dict[k]) for k in FEATURE_NAMES]


def score_label(pct):
    if pct >= 80:
        return "Strong match"
    if pct >= 55:
        return "Likely eligible"
    if pct >= 30:
        return "Partial match"
    return "Unlikely match"
