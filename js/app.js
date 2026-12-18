/* ==========================================================================
   SETU — shared app shell: nav highlighting, profile storage, small helpers
   ========================================================================== */

const STORAGE_KEY = "setu.profile";
const SAVED_KEY = "setu.saved";
const APPLIED_KEY = "setu.applied";

function getProfile() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null; }
  catch (e) { return null; }
}
function setProfile(p) { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); }

function getList(key) {
  try { return JSON.parse(localStorage.getItem(key)) || []; }
  catch (e) { return []; }
}
function toggleListItem(key, id) {
  let list = getList(key);
  if (list.includes(id)) list = list.filter(x => x !== id);
  else list.push(id);
  localStorage.setItem(key, JSON.stringify(list));
  return list;
}

function highlightNav() {
  const path = location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll(".nav-links a[data-page]").forEach(a => {
    if (a.dataset.page === path) a.classList.add("active");
  });
}

function fmtINR(n) {
  return "₹" + Number(n).toLocaleString("en-IN");
}

function qs(name) {
  return new URLSearchParams(location.search).get(name);
}

// Simple mobile nav toggle
document.addEventListener("DOMContentLoaded", () => {
  highlightNav();
  const toggle = document.querySelector(".nav-toggle");
  const links = document.querySelector(".nav-links");
  if (toggle && links) {
    toggle.addEventListener("click", () => {
      links.style.display = links.style.display === "flex" ? "none" : "flex";
      links.style.flexDirection = "column";
      links.style.position = "absolute";
      links.style.top = "72px";
      links.style.left = "0";
      links.style.right = "0";
      links.style.background = "var(--paper)";
      links.style.padding = "12px 28px 20px";
      links.style.borderBottom = "1px solid var(--line)";
    });
  }
});
