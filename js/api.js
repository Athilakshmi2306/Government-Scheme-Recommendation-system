/* ==========================================================================
   SETU — API client
   Thin wrapper around fetch() for the backend at /api. Same-origin by
   default since the Express server serves both the API and this frontend.
   ========================================================================== */

const API_BASE = "/api";

async function apiRequest(path, options = {}) {
  const token = sessionStorage.getItem("setu.admin.token");
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = "Bearer " + token;

  const res = await fetch(API_BASE + path, { ...options, headers });
  let body = null;
  try { body = await res.json(); } catch (e) { /* no body */ }

  if (!res.ok) {
    const message = (body && body.error) || `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return body;
}

const api = {
  health: () => apiRequest("/health"),

  schemes: {
    list: () => apiRequest("/schemes"),
    get: (id) => apiRequest(`/schemes/${encodeURIComponent(id)}`),
    create: (scheme) => apiRequest("/schemes", { method: "POST", body: JSON.stringify(scheme) }),
    update: (id, scheme) => apiRequest(`/schemes/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(scheme) }),
    remove: (id) => apiRequest(`/schemes/${encodeURIComponent(id)}`, { method: "DELETE" }),
    resetToDefault: () => apiRequest("/schemes/reset/default", { method: "POST" })
  },

  analytics: {
    summary: () => apiRequest("/analytics/summary")
  },

  auth: {
    login: (username, password) => apiRequest("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
    verify: () => apiRequest("/auth/verify")
  }
};
