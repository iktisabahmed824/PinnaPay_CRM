/* =========================================================
   PINNAPAY CRM - API CLIENT
   Every page talks to the backend through this file.
   - keeps the login tokens and refreshes them automatically
   - sends people to the login page when the session ends
   - keeps "pinnapay_demo_session" filled in, so pages that read the
     signed-in user's name/role from it keep working unchanged
   Load it before any other script on the page.
========================================================= */
(function () {
  "use strict";

  const AUTH_KEY = "pinnapay_auth";
  const SESSION_KEY = "pinnapay_demo_session";

  const scriptSrc = document.currentScript && document.currentScript.src;
  // js/api.js -> site root
  const siteRoot = scriptSrc ? new URL("../", scriptSrc).href : location.origin + "/";

  // Same server by default. When the pages are opened with VS Code Live
  // Server (port 5500), talk to the backend on port 4000 instead.
  const API_BASE = window.PINNAPAY_API_BASE ||
    (["5500", "5501", "5502"].includes(location.port)
      ? `${location.protocol}//${location.hostname}:4000/api`
      : new URL("api", siteRoot).href.replace(/\/$/, ""));

  const page = location.pathname.toLowerCase();
  const onLoginPage = page.endsWith("/login.html");
  const onPasswordPage = page.endsWith("/change-password.html");

  // Keep the sidebar hidden until permissions.js has removed the modules
  // this user can't open, so they don't flash for a moment on page load.
  if (!onLoginPage) {
    const navStyle = document.createElement("style");
    navStyle.textContent = "html:not(.pp-nav-ready) .side-nav{visibility:hidden}";
    (document.head || document.documentElement).appendChild(navStyle);
    setTimeout(() => document.documentElement.classList.add("pp-nav-ready"), 2500);
  }

  /* ---------------- storage ---------------- */

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
  }

  function getAuth() { return read(AUTH_KEY); }

  function setAuth(auth) { localStorage.setItem(AUTH_KEY, JSON.stringify(auth)); }

  function getSession() { return read(SESSION_KEY); }

  function clearAuth() {
    localStorage.removeItem(AUTH_KEY);
    localStorage.removeItem(SESSION_KEY);
  }

  // Shape the older pages expect (see js/auth.js history), plus permissions.
  function saveSession(user) {
    const session = {
      role: String(user.role || "").toLowerCase(),
      roleName: user.role,
      id: user.id,
      userId: user.id,
      username: user.email,
      email: user.email,
      name: user.name,
      scope: user.scope,
      permissions: user.permissions || {},
      permissionsVersion: user.permissionsVersion,
      mustChangePassword: !!user.mustChangePassword,
      teamAgentIds: user.teamAgentIds || [],
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return session;
  }

  function url(path) {
    return path.startsWith("http") ? path : siteRoot + path.replace(/^\//, "");
  }

  function goToLogin() {
    clearAuth();
    if (!onLoginPage) location.replace(url("pages/login.html"));
  }

  function goToPasswordChange() {
    if (!onPasswordPage) location.replace(url("pages/change-password.html"));
  }

  function homeFor(role) {
    const r = String(role || "").toLowerCase();
    if (r === "admin") return url("pages/admin/dashboard.html");
    if (r === "manager") return url("pages/manager/dashboard.html");
    if (r === "agent") return url("pages/agent/dashboard.html");
    return "";
  }

  /* ---------------- errors ---------------- */

  class ApiError extends Error {
    constructor(status, body) {
      const err = (body && body.error) || {};
      super(err.message || `Request failed (${status})`);
      this.status = status;
      this.code = err.code || "ERROR";
      this.details = err.details;
    }
  }

  // Friendly one-line text for a toast.
  function errorMessage(error) {
    if (!error) return "Something went wrong.";
    if (error.code === "VALIDATION_ERROR" && Array.isArray(error.details) && error.details.length) {
      return error.details.map(d => `${d.field || "Field"}: ${d.message}`).join(" · ");
    }
    if (error instanceof TypeError) return "Cannot reach the server. Is the backend running?";
    return error.message || "Something went wrong.";
  }

  /* ---------------- requests ---------------- */

  let refreshing = null;

  function refreshTokens() {
    const auth = getAuth();
    if (!auth || !auth.refreshToken) return Promise.reject(new Error("no session"));
    if (!refreshing) {
      refreshing = fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: auth.refreshToken }),
      })
        .then(async res => {
          const body = await res.json().catch(() => null);
          if (!res.ok) throw new ApiError(res.status, body);
          setAuth({ accessToken: body.accessToken, refreshToken: body.refreshToken });
          saveSession(body.user);
          return body;
        })
        .finally(() => { refreshing = null; });
    }
    return refreshing;
  }

  function buildQuery(query) {
    if (!query) return "";
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") params.append(k, v);
    });
    const s = params.toString();
    return s ? `?${s}` : "";
  }

  // Saves still waiting for the server, so a slow connection + several
  // clicks on "Save" can't create the same record more than once.
  const pendingWrites = new Map(); // "POST /merchants {...}" -> promise

  function request(method, path, options = {}) {
    if (method === "GET") return send(method, path, options);
    const key = `${method} ${path} ${JSON.stringify(options.body ?? null)}`;
    if (pendingWrites.has(key)) return pendingWrites.get(key);
    const promise = send(method, path, options);
    pendingWrites.set(key, promise);
    const done = () => setTimeout(() => {
      if (pendingWrites.get(key) === promise) pendingWrites.delete(key);
    }, 1500); // also ignore a repeat right after it finished
    promise.then(done, done);
    return promise;
  }

  // Resolves once no save is waiting for the server.
  function writesSettled() {
    const pending = [...pendingWrites.values()];
    return pending.length ? Promise.allSettled(pending).then(() => undefined) : Promise.resolve();
  }

  async function send(method, path, { body, query, raw = false, retry = true } = {}) {
    const auth = getAuth();
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth && auth.accessToken) headers.Authorization = `Bearer ${auth.accessToken}`;

    const res = await fetch(`${API_BASE}${path}${buildQuery(query)}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (res.status === 401 && retry && auth && auth.refreshToken && !path.startsWith("/auth/login")) {
      try {
        await refreshTokens();
      } catch {
        goToLogin();
        throw new ApiError(401, { error: { code: "SESSION_ENDED", message: "Your session has ended. Please sign in again." } });
      }
      return send(method, path, { body, query, raw, retry: false });
    }

    if (raw && res.ok) return res;

    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const error = new ApiError(res.status, data);
      if (error.code === "PASSWORD_CHANGE_REQUIRED") goToPasswordChange();
      else if (res.status === 401 && !path.startsWith("/auth/login")) goToLogin();
      throw error;
    }
    return data;
  }

  // Download a CSV (or any file) from an authenticated endpoint.
  async function download(path, query, fallbackName) {
    const res = await request("GET", path, { query, raw: true });
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = /filename="([^"]+)"/.exec(disposition);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = (match && match[1]) || fallbackName || "export.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  /* ---------------- account ---------------- */

  async function login(email, password) {
    const body = await request("POST", "/auth/login", { body: { email, password }, retry: false });
    setAuth({ accessToken: body.accessToken, refreshToken: body.refreshToken });
    return saveSession(body.user);
  }

  async function changePassword(currentPassword, newPassword) {
    const body = await request("POST", "/auth/change-password", { body: { currentPassword, newPassword } });
    setAuth({ accessToken: body.accessToken, refreshToken: body.refreshToken });
    return saveSession(body.user);
  }

  async function logout() {
    const auth = getAuth();
    clearAuth();
    if (auth && auth.refreshToken) {
      await fetch(`${API_BASE}/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: auth.refreshToken }),
      }).catch(() => {});
    }
    if (!onLoginPage) location.replace(url("pages/login.html"));
  }

  // Fresh user + permissions from the server (role or toggles may have changed).
  async function refreshMe() {
    const body = await request("GET", "/auth/me");
    return saveSession(body.user);
  }

  // Can the signed-in user do this? (UI only; the backend checks too.)
  function can(module, action) {
    const session = getSession();
    if (!session) return false;
    if (String(session.role || "").toLowerCase() === "admin") return true;
    return !!(session.permissions && session.permissions[module] && session.permissions[module][action] === true);
  }

  let lookupCache = null;
  // Active users for dropdowns: [{ id, name, role, employeeCode }]
  function lookupUsers() {
    if (!lookupCache) {
      lookupCache = request("GET", "/users/lookup").then(r => r.data).catch(error => {
        lookupCache = null;
        throw error;
      });
    }
    return lookupCache;
  }

  // Seeded device images are stored as "assets/...", relative to the site root.
  function assetUrl(path) {
    if (!path) return "";
    if (/^(data:|https?:)/.test(path)) return path;
    if (path.startsWith("/uploads/")) return API_BASE.replace(/\/api$/, "") + path;
    return url(path);
  }

  /* ---------------- double-submit guard ---------------- */

  // While a form's save is running, further submits of that form are
  // ignored and its submit buttons are disabled (all pages, all roles).
  document.addEventListener("submit", event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || onLoginPage) return;
    if (form.dataset.ppBusy) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    form.dataset.ppBusy = "1";
    const buttons = [
      ...form.querySelectorAll('button[type="submit"], button:not([type]), input[type="submit"]'),
      ...(form.id ? document.querySelectorAll(`[form="${form.id}"]`) : [])
    ];
    buttons.forEach(button => { button.disabled = true; });
    // Give the page's own handler a moment to start its request.
    setTimeout(() => {
      writesSettled().then(() => {
        delete form.dataset.ppBusy;
        buttons.forEach(button => { button.disabled = false; });
      });
    }, 50);
  }, true);

  /* ---------------- page guard ---------------- */

  // Pages log out by removing "pinnapay_demo_session". If that happened,
  // also end the server session.
  if (getAuth() && !getSession()) {
    logout();
  } else if (!onLoginPage) {
    const session = getSession();
    if (!getAuth() || !session) {
      goToLogin();
    } else if (session.mustChangePassword && !onPasswordPage) {
      goToPasswordChange();
    }
  }

  // Sidebar/button permissions on every page, including the pages that
  // don't load navigation.js themselves.
  if (!onLoginPage) {
    document.addEventListener("DOMContentLoaded", () => {
      ["permissions.js", "topbar.js"].forEach(file => {
        if ([...document.scripts].some(s => s.src.split("?")[0].endsWith("/" + file))) return;
        const script = document.createElement("script");
        script.src = new URL(file, scriptSrc || location.href).href;
        document.body.appendChild(script);
      });
    });
  }

  // Keep name/role/permissions fresh in the background.
  const ready = !onLoginPage && getAuth()
    ? refreshMe().catch(() => getSession())
    : Promise.resolve(getSession());

  window.PinnaPayAPI = {
    base: API_BASE,
    get: (path, query) => request("GET", path, { query }),
    post: (path, body) => request("POST", path, { body: body === undefined ? {} : body }),
    patch: (path, body) => request("PATCH", path, { body }),
    put: (path, body) => request("PUT", path, { body }),
    del: path => request("DELETE", path),
    request,
    download,
    login,
    logout,
    changePassword,
    refreshMe,
    lookupUsers,
    can,
    getSession,
    homeFor,
    assetUrl,
    url,
    errorMessage,
    ApiError,
    ready,
  };
})();
