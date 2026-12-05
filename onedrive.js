/* Cow Database tablet - OneDrive sync through Microsoft Graph.
 *
 * Sign-in: OAuth 2.0 authorization code + PKCE (no client secret), personal
 * Microsoft account, scope Files.ReadWrite.AppFolder only. The app can reach
 * nothing but its own folder, which Microsoft names after the app
 * registration: OneDrive\Apps\Cow_Database\.
 *
 * The client (application) ID is typed in once on the Sync screen and kept
 * in this tablet's storage only - never in the code or the website.
 */
"use strict";

const OneDrive = (() => {
  const AUTH = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
  const GRAPH = "https://graph.microsoft.com/v1.0/me/drive/special/approot";
  const SCOPE = "Files.ReadWrite.AppFolder offline_access";
  const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, "");

  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  function randomString(n = 48) {
    const a = new Uint8Array(n);
    crypto.getRandomValues(a);
    return b64url(a);
  }
  async function challenge(verifier) {
    return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  }
  function stash(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function unstash(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  async function clientId() { return (await Core.kvGet("clientId")) || ""; }

  /** Go to Microsoft's sign-in page; we come back to this page with ?code=. */
  async function signIn() {
    const id = await clientId();
    if (!id) throw new Error("Enter the app's client ID on the Sync screen first");
    const verifier = randomString();
    const state = randomString(16);
    stash("pkce_verifier", verifier);
    stash("pkce_state", state);
    const q = new URLSearchParams({
      client_id: id, response_type: "code", redirect_uri: redirectUri(), scope: SCOPE,
      code_challenge: await challenge(verifier), code_challenge_method: "S256", state,
      prompt: "select_account",
    });
    location.assign(`${AUTH}/authorize?${q}`);
  }

  async function tokenRequest(params) {
    const r = await fetch(`${AUTH}/token`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description ? j.error_description.split("\r\n")[0] : `Sign-in failed (${r.status})`);
    const tok = { access: j.access_token, refresh: j.refresh_token || "",
      expires: Date.now() + (Number(j.expires_in) || 3600) * 1000 - 60000 };
    await Core.kvSet("token", tok);
    return tok;
  }

  /** Call on every page load: finishes a sign-in that just came back. */
  async function handleRedirect() {
    const p = new URLSearchParams(location.search);
    if (!p.has("code") && !p.has("error")) return null;
    history.replaceState(null, "", redirectUri());
    if (p.has("error")) throw new Error(p.get("error_description") || p.get("error"));
    if (p.get("state") !== unstash("pkce_state")) throw new Error("Sign-in answer did not match; try again");
    const tok = await tokenRequest({ client_id: await clientId(), grant_type: "authorization_code",
      code: p.get("code"), redirect_uri: redirectUri(), code_verifier: unstash("pkce_verifier") || "", scope: SCOPE });
    stash("pkce_verifier", null);
    stash("pkce_state", null);
    return tok;
  }

  async function signedIn() { const t = await Core.kvGet("token"); return !!(t && (t.refresh || t.expires > Date.now())); }
  async function signOut() { await Core.kvSet("token", null); }

  async function accessToken() {
    const t = await Core.kvGet("token");
    if (t && t.access && t.expires > Date.now()) return t.access;
    if (t && t.refresh) {
      try {
        return (await tokenRequest({ client_id: await clientId(), grant_type: "refresh_token",
          refresh_token: t.refresh, scope: SCOPE })).access;
      } catch (e) {
        await signOut();
        throw new Error("Microsoft sign-in has expired - tap Sign in again");
      }
    }
    throw new Error("Not signed in to OneDrive - tap Sign in on the Sync screen");
  }

  async function graph(path, opts = {}) {
    const tok = await accessToken();
    const r = await fetch(GRAPH + path, Object.assign({}, opts,
      { headers: Object.assign({ Authorization: "Bearer " + tok }, opts.headers || {}) }));
    return r;
  }

  /** herd.json written by the PC, or null when the PC has not published yet. */
  async function getHerd() {
    const meta = await graph(":/herd.json");
    if (meta.status === 404) return null;
    if (!meta.ok) throw new Error(`OneDrive answered ${meta.status} reading herd.json`);
    const m = await meta.json();
    const dl = await fetch(m["@microsoft.graph.downloadUrl"]);
    if (!dl.ok) throw new Error(`Download of herd.json failed (${dl.status})`);
    return dl.json();
  }

  /** Replace tablet.json (the tablet is its only writer). */
  async function putTabletFile(doc) {
    const r = await graph(":/tablet.json:/content", { method: "PUT",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(doc) });
    if (!r.ok) throw new Error(`OneDrive answered ${r.status} writing tablet.json`);
    return true;
  }

  return { signIn, handleRedirect, signedIn, signOut, getHerd, putTabletFile, redirectUri };
})();
