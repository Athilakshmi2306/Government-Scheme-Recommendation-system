/* ==========================================================================
   SETU Admin — auth guard + shared sidebar behaviour
   Real authentication: POST /api/auth/login returns a JWT, stored in
   sessionStorage and sent as a Bearer token on every admin API call
   (see js/api.js). requireAdminAuth() checks the token is present, then
   asks the backend to confirm it's still valid.
   ========================================================================== */

const ADMIN_TOKEN_KEY = "setu.admin.token";

function isAdminLoggedIn() {
  return !!sessionStorage.getItem(ADMIN_TOKEN_KEY);
}

function adminLogout() {
  sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  window.location.href = "login.html";
}

/** Every admin page (except login.html) calls this immediately. */
function requireAdminAuth() {
  if (!isAdminLoggedIn()) {
    window.location.href = "login.html";
    return;
  }
  api.auth.verify().catch(() => adminLogout());
}

function highlightAdminNav() {
  const path = location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll(".admin-link[data-page]").forEach(a => {
    a.classList.toggle("active", a.dataset.page === path);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  highlightAdminNav();
  const logoutBtn = document.getElementById("adminLogout");
  if (logoutBtn) logoutBtn.addEventListener("click", adminLogout);
});
