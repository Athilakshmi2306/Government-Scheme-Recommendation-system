/* ==========================================================================
   SETU — live data store
   Schemes now live in the backend database. This module fetches them via
   the API client (js/api.js) and caches the result in the SCHEMES global
   that every existing page already reads from — so recommendations.html,
   engine.js, assistant.js etc. work unchanged.

   If the backend isn't running (e.g. the frontend is opened as static
   files with no server), SCHEMES quietly falls back to the bundled
   DEFAULT_SCHEMES from schemes-data.js so the demo still works offline.
   ========================================================================== */

let SCHEMES = typeof DEFAULT_SCHEMES !== "undefined" ? DEFAULT_SCHEMES : [];
let schemesSource = "default"; // "api" once a live fetch succeeds

/** Fetches the current scheme list from the backend and updates SCHEMES. */
async function refreshSchemes() {
  try {
    const list = await api.schemes.list();
    if (Array.isArray(list) && list.length) {
      SCHEMES = list;
      schemesSource = "api";
    }
  } catch (err) {
    console.warn("Setu backend not reachable — using bundled scheme data instead.", err.message);
    schemesSource = "default";
  }
  return SCHEMES;
}

/** Admin: create or update a scheme via the API, then refresh the local cache. */
async function saveSchemeRemote(scheme, isNew) {
  const saved = isNew ? await api.schemes.create(scheme) : await api.schemes.update(scheme.id, scheme);
  await refreshSchemes();
  return saved;
}

/** Admin: delete a scheme via the API, then refresh the local cache. */
async function deleteSchemeRemote(id) {
  await api.schemes.remove(id);
  await refreshSchemes();
}

/** Admin: reset the backend's scheme table to the original 18 schemes. */
async function resetSchemesRemote() {
  await api.schemes.resetToDefault();
  await refreshSchemes();
}

function slugify(text) {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
