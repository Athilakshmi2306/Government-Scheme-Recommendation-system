/* ==========================================================================
   SETU Assistant — a lightweight, keyword-matching Q&A layer over the
   scheme dataset. It looks for scheme names, categories, tags and common
   question patterns (eligibility / documents / benefits / how to apply)
   and answers from structured data rather than free text generation.
   ========================================================================== */

function findSchemeInText(text) {
  const lower = text.toLowerCase();
  let best = null, bestHits = 0;
  SCHEMES.forEach(s => {
    const haystack = (s.name + " " + s.tags.join(" ") + " " + s.category).toLowerCase();
    const words = s.name.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    let hits = 0;
    words.forEach(w => { if (lower.includes(w)) hits++; });
    s.tags.forEach(t => { if (lower.includes(t.toLowerCase())) hits++; });
    if (lower.includes(s.category.toLowerCase())) hits += 1;
    if (hits > bestHits) { bestHits = hits; best = s; }
  });
  return bestHits > 0 ? best : null;
}

function categoryFromText(text) {
  const lower = text.toLowerCase();
  const cats = [...new Set(SCHEMES.map(s => s.category))];
  return cats.find(c => lower.includes(c.toLowerCase().split(" ")[0].toLowerCase()));
}

function answerQuery(text) {
  const lower = text.toLowerCase();
  const scheme = findSchemeInText(text);

  if (/hi|hello|hey|namaste/.test(lower) && lower.length < 20) {
    return "Hello! I can help you find government schemes, check documents needed, or explain how to apply. Try asking something like <b>\"Am I eligible for PM-KISAN?\"</b> or <b>\"What documents do I need for Ayushman Bharat?\"</b>";
  }

  if (scheme) {
    if (/document|paper|certificate|required/.test(lower)) {
      return `For <b>${scheme.name}</b>, you'll typically need: ${scheme.documents.join(", ")}.`;
    }
    if (/benefit|amount|how much|money/.test(lower)) {
      return `<b>${scheme.name}</b> offers: ${scheme.benefits.join(" · ")}`;
    }
    if (/apply|process|how do i|how to/.test(lower)) {
      return `To apply for <b>${scheme.name}</b>: ${scheme.process}`;
    }
    if (/eligib|qualify|can i/.test(lower)) {
      return `<b>${scheme.name}</b> — ${scheme.summary} Head to the Eligibility Check to get a personalised match score against your profile.`;
    }
    return `<b>${scheme.name}</b> (${scheme.ministry}): ${scheme.summary}`;
  }

  const cat = categoryFromText(text);
  if (cat) {
    const list = SCHEMES.filter(s => s.category === cat).slice(0, 4).map(s => s.name).join(", ");
    return `In the <b>${cat}</b> category, you might look at: ${list}. Want me to check which of these you're eligible for?`;
  }

  if (/eligib|qualify/.test(lower)) {
    return `The fastest way is the <b>Eligibility Check</b> — a short questionnaire that scores every scheme in our database against your profile in seconds.`;
  }

  if (/how does.*work|how do you|ai|algorithm/.test(lower)) {
    return `I compare the details you share — age, income, occupation, location, category — against each scheme's published eligibility rules, then score every scheme from 0–100 based on how many criteria match. It's a transparent rules engine, not a black box.`;
  }

  return `I couldn't find an exact match for that. Try naming a scheme (like "Ayushman Bharat"), a category (like "Education" or "Housing"), or ask "Am I eligible for..." followed by a scheme name.`;
}

document.addEventListener("DOMContentLoaded", () => {
  const log = document.getElementById("chatLog");
  const form = document.getElementById("chatForm");
  const input = document.getElementById("chatInput");
  if (!form) return;

  function addMsg(text, who) {
    const div = document.createElement("div");
    div.className = "msg " + (who === "user" ? "msg-user" : "msg-bot");
    div.innerHTML = text;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  function botReply(text) {
    const typingEl = document.createElement("div");
    typingEl.className = "msg msg-bot typing";
    typingEl.innerHTML = "<span></span><span></span><span></span>";
    log.appendChild(typingEl);
    log.scrollTop = log.scrollHeight;
    setTimeout(() => {
      typingEl.remove();
      addMsg(answerQuery(text), "bot");
    }, 500 + Math.random() * 400);
  }

  form.addEventListener("submit", e => {
    e.preventDefault();
    const val = input.value.trim();
    if (!val) return;
    addMsg(val, "user");
    input.value = "";
    botReply(val);
  });

  document.querySelectorAll(".chat-suggest").forEach(btn => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.q || btn.textContent;
      addMsg(val, "user");
      botReply(val);
    });
  });
});
