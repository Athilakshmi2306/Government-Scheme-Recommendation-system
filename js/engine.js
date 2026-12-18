/* ==========================================================================
   SETU — Matching engine
   A transparent, weighted rule-based scorer that plays the role of the
   "AI recommendation engine": every citizen profile is compared against
   every scheme's structured eligibility criteria and given a 0-100
   confidence score plus plain-language reasons.
   ========================================================================== */

const ENGINE_WEIGHTS = {
  income: 26,
  age: 18,
  occupation: 18,
  category: 14,
  gender: 10,
  states: 8,
  education: 6,
  disability: 12
};

function scoreScheme(profile, scheme) {
  const c = scheme.criteria || {};
  let earned = 0;
  let possible = 0;
  const reasons = [];
  let hardFail = false;

  // Income ceiling
  if (typeof c.maxIncome === "number") {
    possible += ENGINE_WEIGHTS.income;
    if (profile.income <= c.maxIncome) {
      earned += ENGINE_WEIGHTS.income;
      reasons.push(`Household income is within the ₹${c.maxIncome.toLocaleString("en-IN")} limit`);
    } else if (profile.income <= c.maxIncome * 1.25) {
      earned += ENGINE_WEIGHTS.income * 0.35;
      reasons.push(`Income is close to, but slightly above, the ₹${c.maxIncome.toLocaleString("en-IN")} limit`);
    } else {
      hardFail = true;
    }
  }

  // Age range
  if (c.minAge || c.maxAge) {
    possible += ENGINE_WEIGHTS.age;
    const minOk = c.minAge ? profile.age >= c.minAge : true;
    const maxOk = c.maxAge ? profile.age <= c.maxAge : true;
    if (minOk && maxOk) {
      earned += ENGINE_WEIGHTS.age;
      reasons.push(`Age ${profile.age} fits the required range`);
    } else {
      hardFail = true;
    }
  }

  // Occupation
  if (c.occupation) {
    possible += ENGINE_WEIGHTS.occupation;
    if (c.occupation.includes(profile.occupation)) {
      earned += ENGINE_WEIGHTS.occupation;
      reasons.push(`Open to applicants with occupation "${profile.occupationLabel}"`);
    }
  }

  // Social category
  if (c.category) {
    possible += ENGINE_WEIGHTS.category;
    if (c.category.includes(profile.category)) {
      earned += ENGINE_WEIGHTS.category;
      reasons.push(`Reserved / open for ${profile.category} category`);
    }
  }

  // Gender
  if (c.gender) {
    possible += ENGINE_WEIGHTS.gender;
    if (c.gender.includes(profile.gender)) {
      earned += ENGINE_WEIGHTS.gender;
      reasons.push(`Available for applicants who identify as ${profile.genderLabel}`);
    } else {
      hardFail = true;
    }
  }

  // Geography (urban/rural/all)
  if (c.states) {
    possible += ENGINE_WEIGHTS.states;
    if (c.states === "all" || c.states === profile.area) {
      earned += ENGINE_WEIGHTS.states;
      reasons.push(c.states === "all" ? "Available across all states" : `Matches your ${profile.area} location`);
    } else {
      earned += ENGINE_WEIGHTS.states * 0.15;
    }
  }

  // Education
  if (c.education) {
    possible += ENGINE_WEIGHTS.education;
    if (c.education.includes(profile.education)) {
      earned += ENGINE_WEIGHTS.education;
      reasons.push(`Meets the ${profile.educationLabel} qualification requirement`);
    }
  }

  // Disability
  if (typeof c.disability === "boolean") {
    possible += ENGINE_WEIGHTS.disability;
    if (c.disability === profile.disability) {
      earned += ENGINE_WEIGHTS.disability;
      if (c.disability) reasons.push("Designed for persons with disabilities");
    } else if (c.disability && !profile.disability) {
      hardFail = true;
    }
  }

  if (possible === 0) possible = 1; // scheme had no filters beyond the defaults

  let pct = Math.round((earned / possible) * 100);
  if (hardFail) pct = Math.min(pct, 22);
  pct = Math.max(0, Math.min(100, pct));

  return { scheme, score: pct, reasons: reasons.slice(0, 3), eligible: pct >= 55 };
}

function getRecommendations(profile, schemes = SCHEMES) {
  return schemes
    .map(s => scoreScheme(profile, s))
    .sort((a, b) => b.score - a.score);
}

function scoreLabel(pct) {
  if (pct >= 80) return { text: "Strong match", tone: "success" };
  if (pct >= 55) return { text: "Likely eligible", tone: "success" };
  if (pct >= 30) return { text: "Partial match", tone: "warn" };
  return { text: "Unlikely match", tone: "danger" };
}
