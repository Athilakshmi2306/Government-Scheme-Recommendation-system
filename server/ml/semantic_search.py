"""SETU backend - semantic search over the scheme database.

Three layers, blended:
  1. word TF-IDF (1-2 grams)        - exact / near-exact term overlap
  2. char TF-IDF (3-5 grams)        - tolerates typos and spelling variants
  3. LSA (TruncatedSVD on TF-IDF)   - latent topics, so related words that
                                      co-occur in schemes match each other
plus query expansion with a concept lexicon (English + Hindi + Tanglish), so
"vivasayi kadan" finds farmer-loan schemes.

Optional: set SETU_EMBEDDINGS=1 and `pip install sentence-transformers` to add
true neural embeddings (multilingual MiniLM, understands Tamil) as a 4th
signal. It is off by default because it downloads a ~120 MB model.
"""

import hashlib
import json
import os
import re

import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.preprocessing import normalize

# concept -> words that mean the same thing (English / Hindi / Tanglish)
CONCEPTS = {
    "farmer": ["farmer", "farmers", "farming", "agriculture", "agricultural", "crop", "kisan",
               "vivasayi", "vivasayam", "kheti", "land"],
    "student": ["student", "students", "scholarship", "education", "school", "college", "study",
                "maanavar", "kalvi", "padhai", "shiksha", "fees"],
    "health": ["health", "hospital", "medical", "treatment", "insurance", "medicine", "doctor",
               "maruthuvam", "maruthuvamanai", "swasthya", "ilaj", "bima"],
    "loan": ["loan", "credit", "finance", "mudra", "kadan", "karz", "subsidy", "bank"],
    "housing": ["house", "housing", "home", "awas", "veedu", "ghar", "shelter"],
    "pension": ["pension", "retirement", "old", "elderly", "senior", "oivoothiyam", "mudhiyor",
                "vridha", "vayathanavar"],
    "women": ["women", "woman", "girl", "girls", "female", "mother", "pen", "penn", "mahila",
              "beti", "ladies", "maternity", "pregnant"],
    "job": ["job", "employment", "skill", "training", "work", "unemployed", "vaelai", "velai",
            "rozgar", "naukri", "startup", "business", "thozhil", "self-employed"],
    "disability": ["disability", "disabled", "divyang", "handicapped", "maatruthiranali"],
    "child": ["child", "children", "kid", "kuzhandhai", "bachcha", "infant", "nutrition"],
    "money": ["money", "income", "cash", "paisa", "panam", "amount"],
}

_WORD = re.compile(r"[a-z0-9\-]+")


def _tokens(text):
    return _WORD.findall(text.lower())


def expand_query(query):
    """Append every sibling of any concept word the query touches."""
    toks = set(_tokens(query))
    extra = []
    for words in CONCEPTS.values():
        if toks & set(words):
            extra.extend(words)
    return query + " " + " ".join(extra) if extra else query


def scheme_text(s):
    c = s.get("criteria") or {}
    crit = " ".join(str(x) for v in c.values() if isinstance(v, list) for x in v)
    tags = " ".join(s.get("tags", []))
    return " ".join([
        s.get("name", ""), s.get("name", ""), s.get("category", ""), tags, tags,
        s.get("summary", ""), " ".join(s.get("benefits", [])), s.get("ministry", ""),
        s.get("process", ""), crit,
    ])


class SemanticIndex:
    def __init__(self, schemes):
        self.schemes = schemes
        self.docs = [scheme_text(s) for s in schemes]
        n = len(self.docs)

        self.word = TfidfVectorizer(analyzer="word", ngram_range=(1, 2), sublinear_tf=True,
                                    stop_words="english", token_pattern=r"[a-zA-Z0-9\-]{2,}")
        self.char = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)
        self.W = self.word.fit_transform(self.docs)
        self.C = self.char.fit_transform(self.docs)

        self.svd = None
        if n >= 4:
            k = max(2, min(40, n - 1, self.W.shape[1] - 1))
            self.svd = TruncatedSVD(n_components=k, random_state=42)
            self.L = normalize(self.svd.fit_transform(self.W))

        self.emb = None
        self.emb_model = None
        if os.getenv("SETU_EMBEDDINGS") == "1":
            try:
                from sentence_transformers import SentenceTransformer
                self.emb_model = SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2")
                self.emb = self.emb_model.encode(self.docs, normalize_embeddings=True)
            except Exception as e:  # missing package / no network
                print("Neural embeddings unavailable, using TF-IDF+LSA only:", e)

    @property
    def backend(self):
        return "tfidf+lsa+embeddings" if self.emb is not None else "tfidf+lsa"

    def similarities(self, query):
        q = expand_query(query)
        sw = cosine_similarity(self.word.transform([q]), self.W)[0]
        sc = cosine_similarity(self.char.transform([q]), self.C)[0]
        parts, weights = [sw, sc], [0.5, 0.2]
        if self.svd is not None:
            ql = normalize(self.svd.transform(self.word.transform([q])))
            parts.append(cosine_similarity(ql, self.L)[0])
            weights.append(0.3)
        sim = sum(w * p for w, p in zip(weights, parts)) / sum(weights)
        if self.emb is not None:
            qe = self.emb_model.encode([query], normalize_embeddings=True)
            sim = 0.5 * sim + 0.5 * (self.emb @ qe[0])
        return np.clip(sim, 0, 1)

    def search(self, query, limit=10, min_score=0.04):
        if not query or not query.strip():
            return []
        sim = self.similarities(query)
        top = float(sim.max()) if len(sim) else 0.0
        out = []
        for i in np.argsort(-sim):
            raw = float(sim[i])
            if raw < min_score:
                break
            # 0..1 relevance: scaled so a solid lexical hit (~0.35 cosine) reads as ~1
            out.append({"scheme": self.schemes[i], "semanticScore": round(min(1.0, raw / 0.35), 4),
                        "rawSimilarity": round(raw, 4)})
            if len(out) >= limit:
                break
        return out

    def score_all(self, query):
        """semantic score (0..1) for every scheme, keyed by scheme id."""
        if not query or not query.strip():
            return {}
        sim = self.similarities(query)
        return {s["id"]: float(min(1.0, sim[i] / 0.35)) for i, s in enumerate(self.schemes)}


_index = {"key": None, "obj": None}


def get_index(schemes):
    """Rebuilds automatically whenever an admin adds / edits / deletes a scheme."""
    key = hashlib.md5(json.dumps(schemes, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    if _index["key"] != key:
        _index["obj"] = SemanticIndex(schemes)
        _index["key"] = key
    return _index["obj"]
