/* ==========================================================================
   SETU — OCR helper
   Wraps Tesseract.js (loaded from cdnjs on the pages that need it) to turn
   a photographed or scanned document into text, then applies context-aware
   heuristics to pull out the handful of fields the eligibility form and
   admin scheme form care about. This is best-effort extraction, not a
   verified read — every page that uses it shows the results as editable,
   reviewable fields rather than trusting them blindly.

   Public API (unchanged): runOcr(file, onProgress) and parseOcrText(text).
   ========================================================================== */

/**
 * Light image clean-up before OCR: scales phone photos to a size Tesseract
 * reads well (up if tiny, down if huge), converts to greyscale and stretches
 * the contrast of faded/dim scans. Falls back to the original file on any
 * problem, so it can never make things worse than "no preprocessing".
 */
async function preprocessForOcr(file) {
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
    const bmp = await createImageBitmap(file);
    const longest = Math.max(bmp.width, bmp.height);
    let scale = 1;
    if (longest < 1500) scale = Math.min(3, 1800 / longest);
    else if (longest > 3000) scale = 3000 / longest;
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, w, h);

    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) {
      const g = ((d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000) | 0;
      d[i] = d[i + 1] = d[i + 2] = g;
      hist[g]++;
    }
    const total = w * h;
    let acc = 0, lo = 0, hi = 255;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * 0.01) { lo = v; break; } }
    acc = 0;
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= total * 0.01) { hi = v; break; } }
    if (hi - lo > 40) {
      const k = 255 / (hi - lo);
      for (let i = 0; i < d.length; i += 4) {
        let g = (d[i] - lo) * k;
        g = g < 0 ? 0 : g > 255 ? 255 : g;
        d[i] = d[i + 1] = d[i + 2] = g;
      }
    }
    ctx.putImageData(img, 0, 0);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b || file), "image/png"));
  } catch (e) {
    return file;
  }
}

/**
 * Run OCR on an image file/blob.
 * @param {File|Blob} file
 * @param {(status:string, progress:number)=>void} onProgress optional progress callback (0-1)
 * @returns {Promise<string>} raw recognised text
 */
async function runOcr(file, onProgress) {
  if (typeof Tesseract === "undefined") {
    throw new Error("OCR engine failed to load. Check your internet connection and try again.");
  }
  const prepared = await preprocessForOcr(file);
  const result = await Tesseract.recognize(prepared, "eng", {
    logger: (m) => {
      if (onProgress && m.status) onProgress(m.status, m.progress || 0);
    }
  });
  return result.data.text || "";
}

/* ---------------------------------------------------------------------------
   Field extraction
   --------------------------------------------------------------------------- */

// Mr/Mrs/Shri/Smt... are always titles. Kum/Kumari/Selvi/Thiru/Tmt double as real name parts
// ("Selvi R", "Anitha Kumari"), so they only count as titles when written "Selvi." / "Kum./".
const OCR_HONORIFICS = /^(?:(?:(?:mr|mrs|ms|miss|shri|sri|smt|dr)\b\.?|(?:kum|kumari|selvi|thiru|tmt)(?=[.\/])\.?)\s*\/?\s*)+/i;
const OCR_RELATION = /\b(father|mother|husband|spouse|guardian|parent|wife)\b|\b[sdwc]\s*\/\s*o\b/i;
const OCR_NAME_STOP = /^(dob|date|year|gender|sex|age|male|female|father|mother|husband|spouse|guardian|address|mobile|phone|aadhaar|aadhar|vid|resident|village|district|taluk|son|daughter|wife)$/i;
const OCR_NAME_JUNK = /\b(government|govt|india|unique|identification|authority|aadhaar|aadhar|address|enrol\w*|vid|male|female|transgender|dob|year|birth|download\w*|issued|certificate|income|community|caste|category|resident|mobile|help|www|uidai|signature|tahsildar|district|state|department|republic|card|number|applicant|name)\b/i;

/** Turns a raw "text after the Name label" chunk into a clean person name, or null. */
function cleanNameCandidate(raw) {
  if (!raw) return null;
  let s = raw.replace(OCR_HONORIFICS, "");
  s = s.split(/\s+(?:[sdwc]\s*\/\s*o|son\s+of|daughter\s+of|wife\s+of|husband\s+of)\b/i)[0];
  s = s.split(/[:|\d\/\\()\[\]{}_=+*<>@#$%^&~`"]/)[0];

  const words = [];
  for (const w of s.split(/\s+/)) {
    const word = w.replace(/^[^A-Za-z]+|[^A-Za-z.]+$/g, "");
    if (!word) continue;
    if (OCR_NAME_STOP.test(word.replace(/\./g, ""))) break;
    if (!/^[A-Za-z][A-Za-z.'\-]*$/.test(word)) return null;
    words.push(word);
  }
  if (!words.length || words.length > 5) return null;
  const text = words.join(" ");
  const letters = text.replace(/[^A-Za-z]/g, "").length;
  if (letters < 3 || !words.some((w) => w.replace(/[^A-Za-z]/g, "").length >= 3)) return null;
  if (OCR_NAME_JUNK.test(text)) return null;
  if (words.filter((w) => w.replace(/[^A-Za-z]/g, "").length === 1).length >= 2 && words.length > 2) return null;
  return titleCase(text);
}

function extractName(lines, flat) {
  // 1) "Name: ..." / "Name of the applicant: ..." (skips Father's / Mother's / Husband's name)
  for (let i = 0; i < lines.length; i++) {
    const re = /\bname\b/gi;
    let m;
    while ((m = re.exec(lines[i]))) {
      if (OCR_RELATION.test(lines[i].slice(0, m.index))) continue;
      let after = lines[i].slice(m.index + 4);
      if (/^\s*of\b/i.test(after)) {
        const ap = after.match(/^\s*of\s+(?:the\s+)?(?:applicant|candidate|person|holder|beneficiary|student|card\s*holder|account\s*holder)\b/i);
        if (!ap) continue; // "Name of Father", "Name of the Institution" ...
        after = after.slice(ap[0].length);
      }
      after = after.replace(/^[\s:\-–.]+/, "");
      let value = cleanNameCandidate(after);
      if (!value && !after.trim() && lines[i + 1]) value = cleanNameCandidate(lines[i + 1]);
      if (value) return { value, confidence: "high" };
    }
  }

  // 2) "This is to certify that Shri/Smt. X S/o Y ..."
  const cert = flat.match(/certify\s+that\s+(?:(?:mr|mrs|ms|miss|shri|sri|smt|kum|kumari|selvi|thiru|tmt|dr)\b\.?\s*\/?\s*)*(.{3,80}?)(?:\s+(?:[sdwc]\s*\/\s*o|son\s+of|daughter\s+of|wife\s+of)\b|\s+(?:is|has|belongs|resides|was)\b|,|\.\s)/i);
  if (cert) {
    const value = cleanNameCandidate(cert[1]);
    if (value) return { value, confidence: "medium" };
  }

  // 3) Aadhaar layout: no "Name" label — the (English) name is the line just above the DOB line
  const dobIdx = lines.findIndex((l) => /\bd\s*\.?\s*[o0]\s*\.?\s*[b8]\b|date\s*of\s*birth|year\s*of\s*birth|\byob\b/i.test(l));
  if (dobIdx > 0) {
    for (let i = dobIdx - 1; i >= Math.max(0, dobIdx - 3); i--) {
      const line = lines[i].replace(/^[^A-Za-z]+|[^A-Za-z.]+$/g, "");
      if (!/^[A-Za-z][A-Za-z .'\-]*$/.test(line)) continue;
      const letters = line.replace(/[^A-Za-z]/g, "").length;
      if (letters / line.replace(/\s/g, "").length < 0.9) continue;
      const value = cleanNameCandidate(line);
      if (value) return { value, confidence: "medium" };
    }
  }
  return null;
}

function extractGender(clean) {
  const labelled = /\b(?:gender|sex)\b\s*[:\-–]?\s*(transgender|female|male|other|f|m|t)\b/i.exec(clean);
  const map = { f: "Female", female: "Female", m: "Male", male: "Male", t: "Other", transgender: "Other", other: "Other" };
  if (labelled) {
    // A form that lists the options ("Male / Female", "Male [ ] Female [ ]") hasn't been answered.
    const nearby = clean.slice(labelled.index, labelled.index + 50);
    const listsOptions = /\bmale\b/i.test(nearby) && /\bfemale\b/i.test(nearby);
    if (!listsOptions) return { value: map[labelled[1].toLowerCase()], confidence: "high" };
  }

  const hasF = /\bfemale\b/i.test(clean);
  const hasM = /\bmale\b/i.test(clean);
  const hasT = /\btransgender\b/i.test(clean);
  // Both words present (e.g. a form listing "Male / Female") = ambiguous, so don't guess.
  if (hasF && !hasM && !hasT) return { value: "Female", confidence: "medium" };
  if (hasM && !hasF && !hasT) return { value: "Male", confidence: "medium" };
  if (hasT && !hasF && !hasM) return { value: "Other", confidence: "medium" };
  return null;
}

function extractAge(clean) {
  const today = new Date();
  const thisYear = today.getFullYear();

  const full = clean.match(/(?:\bd\s*\.?\s*[o0]\s*\.?\s*[b8]\b|date\s*of\s*birth|birth\s*date|\bborn\b)[^0-9\n]{0,12}(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4}|\d{2})\b/i);
  if (full) {
    let d = parseInt(full[1], 10), mo = parseInt(full[2], 10), y = parseInt(full[3], 10);
    if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; } // MM/DD/YYYY
    if (y < 100) y += y <= thisYear % 100 ? 2000 : 1900;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= thisYear) {
      let age = thisYear - y;
      if (today.getMonth() + 1 < mo || (today.getMonth() + 1 === mo && today.getDate() < d)) age--;
      if (age >= 0 && age < 120) {
        return { value: age, confidence: full[3].length === 4 ? "high" : "medium", raw: `${full[1]}/${full[2]}/${full[3]}` };
      }
    }
  }

  // Aadhaar often prints only the year of birth — the exact age can be off by one.
  const yob = clean.match(/(?:year\s*of\s*birth|\byob\b|birth\s*year)[^0-9\n]{0,10}((?:19|20)\d{2})\b/i);
  if (yob) {
    const age = thisYear - parseInt(yob[1], 10);
    if (age >= 0 && age < 120) return { value: age, confidence: "low", raw: yob[1] };
  }
  return null;
}

function extractIncome(clean) {
  const re = /(monthly\s+)?(?:annual\s+|yearly\s+|family\s+|household\s+|total\s+|gross\s+)*income\b(?!\s*tax)/gi;
  let m;
  while ((m = re.exec(clean))) {
    const monthly = !!m[1];
    let window = clean.slice(re.lastIndex, re.lastIndex + 200);
    window = window.split(/\n\s*\n/)[0];
    window = window.split(/\b(?:certificate|ref\b|no\.|dated?|issued|valid)/i)[0];

    const tokenRe = /(rs\.?|inr|₹|rupees|\?)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)(\s*\/?-)?\s*(lakhs?|lacs?)?/gi;
    const cands = [];
    let t;
    while ((t = tokenRe.exec(window))) {
      const cur = !!t[1];
      const numStr = t[2];
      const next = window.slice(tokenRe.lastIndex, tokenRe.lastIndex + 3);
      if (!cur && /^(19|20)\d{2}$/.test(numStr)) continue;          // a year like 2024
      if (!cur && /^[-\/–]\s?\d/.test(next)) continue;                 // 2023-24, 12/03/2024
      let val = t[4] ? parseFloat(numStr.replace(/,/g, "")) * 100000 : parseFloat(numStr.replace(/,/g, ""));
      if (!isFinite(val)) continue;
      val = Math.round(val);
      if (val < 1000 || val > 1e9) continue;
      cands.push({ val, cur, indian: /,/.test(numStr) || !!t[4] });
    }
    const pick = cands.find((c) => c.cur) || cands.find((c) => c.indian) || cands[0];
    if (pick) {
      const value = monthly ? pick.val * 12 : pick.val;
      return { value, confidence: monthly ? "low" : pick.cur ? "high" : "medium" };
    }
  }
  return null;
}

// Verhoeff checksum — every real Aadhaar number passes it, so it catches OCR digit errors.
const VERHOEFF_D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const VERHOEFF_P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
function verhoeffValid(num) {
  let c = 0;
  const a = String(num).split("").reverse().map(Number);
  for (let i = 0; i < a.length; i++) c = VERHOEFF_D[c][VERHOEFF_P[i % 8][a[i]]];
  return c === 0;
}

function extractIdNumber(clean) {
  const re = /(?:^|[^\d])((?:[0-9OoIlSB|]{4})([ \-]?)(?:[0-9OoIlSB|]{4})\2(?:[0-9OoIlSB|]{4}))(?![\dA-Za-z])/g;
  const fix = { O: "0", o: "0", I: "1", l: "1", "|": "1", S: "5", B: "8" };
  const cands = [];
  let m;
  while ((m = re.exec(clean))) {
    const raw = m[1];
    const grouped = !!m[2];
    const digits = raw.replace(/[ \-]/g, "").replace(/[OoIlSB|]/g, (ch) => fix[ch]);
    const realDigits = (raw.match(/\d/g) || []).length;
    if (digits.length !== 12 || realDigits < 10) continue;
    const after = clean.slice(m.index + m[0].length, m.index + m[0].length + 6);
    if (/^[ \-]?\d{4}\b/.test(after)) continue;                                   // first 12 digits of a 16-digit VID
    if (/vid\s*[:\-]?\s*$/i.test(clean.slice(Math.max(0, m.index - 12), m.index + 1))) continue;
    if (!/^[2-9]/.test(digits)) continue;
    cands.push({ digits, grouped, valid: verhoeffValid(digits) });
  }
  const good = cands.find((c) => c.valid);
  if (good) return { value: good.digits, confidence: "high", valid: true };
  // Fails the checksum but is grouped like an Aadhaar: probably an OCR digit error — show it, flagged low.
  const near = cands.find((c) => c.grouped);
  if (near) return { value: near.digits, confidence: "low", valid: false };
  return null;
}

function extractCategory(clean) {
  const flat = clean.replace(/\s+/g, " ");
  const toCat = (s) => {
    const k = s.toUpperCase();
    if (k === "SC" || k === "ST" || k === "OBC" || k === "EWS") return k;
    if (k === "BC" || k === "MBC" || k === "DNC") return "OBC";
    if (k === "OC" || k === "GENERAL") return "General";
    return null;
  };

  // 1) Explicit label: "Community: BC", "Category: SC"
  const lab = flat.match(/\b(?:caste|category|community|class)\s*[:\-–]\s*(?:[A-Za-z\-]+\s+){0,3}?\(?\s*(SC|ST|OBC|EWS|GENERAL|MBC|BC|DNC|OC)\b/i);
  if (lab) return { value: toCat(lab[1]), confidence: "high" };

  // 2) Full phrases (skipping negated mentions like "does not belong to Scheduled Caste")
  const phrases = [
    [/scheduled\s+castes?/gi, "SC"],
    [/scheduled\s+tribes?/gi, "ST"],
    [/other\s+backward\s+class(?:es)?|most\s+backward|\bbackward\s+class(?:es)?|de-?notified/gi, "OBC"],
    [/economically\s+weaker/gi, "EWS"],
    [/general\s+(?:category|caste)|open\s+category|forward\s+(?:caste|community)/gi, "General"]
  ];
  const hits = [];
  for (const [rx, cat] of phrases) {
    let m;
    while ((m = rx.exec(flat))) {
      const before = flat.slice(Math.max(0, m.index - 35), m.index);
      if (/\b(not|non|neither|nor)\b[\s\w\-]*$/i.test(before)) continue;
      hits.push({ cat, idx: m.index });
    }
  }
  if (hits.length) {
    hits.sort((a, b) => a.idx - b.idx);
    const distinct = new Set(hits.map((h) => h.cat));
    return { value: hits[0].cat, confidence: distinct.size > 1 ? "low" : "medium" };
  }

  // 3) Bare upper-case code. Case-sensitive so "St." (street) / "sc" never match.
  const bare = flat.match(/(?:^|[^A-Za-z.])(OBC|EWS|MBC|DNC)(?![A-Za-z])|(?:^|[\s(\[])(SC|ST|BC)(?![A-Za-z.])/);
  if (bare) return { value: toCat(bare[1] || bare[2]), confidence: "low" };
  return null;
}

/**
 * Best-effort field extraction from OCR'd text of an Indian ID / income /
 * caste certificate. Returns only the fields it found a plausible match for.
 * @param {string} text
 * @returns {object} extracted fields, each paired with a confidence tier
 */
function parseOcrText(text) {
  const clean = (text || "").replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const lines = clean.split("\n").map((l) => l.trim()).filter(Boolean);
  const flat = clean.replace(/\s+/g, " ");
  const out = {};

  const name = extractName(lines, flat);
  if (name) out.name = name;
  const gender = extractGender(clean);
  if (gender) out.gender = gender;
  const age = extractAge(clean);
  if (age) out.age = age;
  const income = extractIncome(clean);
  if (income) out.income = income;
  const id = extractIdNumber(clean);
  if (id) out.idNumber = id;
  const category = extractCategory(clean);
  if (category) out.category = category;
  return out;
}

function titleCase(str) {
  return str.replace(/\w\S*/g, (t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase());
}

// Lets the parser be unit-tested under Node; a no-op in the browser.
if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseOcrText, verhoeffValid };
}
