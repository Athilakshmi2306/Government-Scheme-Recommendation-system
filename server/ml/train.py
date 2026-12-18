"""Retrain the random forest.

    python -m ml.train                            # synthetic data only
    python -m ml.train --feedback outcomes.json   # + real application outcomes

outcomes.json: [{"profile": {...same fields as the frontend profile...},
                 "schemeId": "pm-kisan", "approved": true}, ...]
"""

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from db import database  # noqa: E402
from ml import random_forest  # noqa: E402

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--feedback", help="JSON file of real approval outcomes")
    ap.add_argument("--profiles", type=int, default=2500, help="synthetic profiles to generate")
    args = ap.parse_args()

    database.init()
    _, info = random_forest.train(database.get_schemes(), args.feedback, args.profiles)
    print(json.dumps(info, indent=2))
    print("Saved ->", random_forest.MODEL_FILE)
