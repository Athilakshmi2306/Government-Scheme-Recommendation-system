"""SETU backend - analytics routes.

Aggregates are computed server-side from the live schemes data, so the
admin dashboard/analytics pages always reflect current data.
"""

from flask import Blueprint, jsonify

from db.database import get_schemes

bp = Blueprint("analytics", __name__)

CRITERIA_LABELS = {
    "maxIncome": "Income cap", "minAge": "Min age", "maxAge": "Max age",
    "occupation": "Occupation", "category": "Social category", "gender": "Gender",
    "states": "Location", "education": "Education", "disability": "Disability",
}


@bp.get("/summary")
def summary():
    rows = get_schemes()

    by_category, by_ministry = {}, {}
    by_criteria = {label: 0 for label in CRITERIA_LABELS.values()}
    income_bands = {"Up to ₹1.5L": 0, "₹1.5L – ₹3L": 0, "₹3L – ₹10L": 0, "Above ₹10L": 0}

    for s in rows:
        criteria = s.get("criteria") or {}
        by_category[s.get("category")] = by_category.get(s.get("category"), 0) + 1
        by_ministry[s.get("ministry")] = by_ministry.get(s.get("ministry"), 0) + 1

        for key, label in CRITERIA_LABELS.items():
            if key in criteria and criteria[key] is not None:
                by_criteria[label] += 1

        inc = criteria.get("maxIncome")
        if inc:
            if inc <= 150000:
                income_bands["Up to ₹1.5L"] += 1
            elif inc <= 300000:
                income_bands["₹1.5L – ₹3L"] += 1
            elif inc <= 1000000:
                income_bands["₹3L – ₹10L"] += 1
            else:
                income_bands["Above ₹10L"] += 1

    return jsonify(
        totalSchemes=len(rows),
        totalCategories=len(by_category),
        totalMinistries=len(by_ministry),
        disabilityFocused=sum(1 for s in rows if (s.get("criteria") or {}).get("disability")),
        byCategory=by_category,
        byMinistry=by_ministry,
        byCriteria=by_criteria,
        incomeBands=income_bands,
        recent=list(reversed(rows[-6:])),
    )
