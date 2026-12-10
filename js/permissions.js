/* ==========================================
   PINNAPAY CRM - CENTRAL PERMISSIONS ENGINE
   Permissions come from the backend (GET /api/auth/me) and are kept in
   the session by js/api.js. Hiding things here is only for the UI —
   the backend checks every request itself.
========================================== */

(function () {
  "use strict";

  const SESSION_KEY = "pinnapay_demo_session";

  const MODULES = [
    "dashboard", "leads", "merchants", "devices", "applications",
    "attendance", "dialpad", "targets", "announcements", "chat",
    "reports", "users", "settings", "password"
  ];

  const ACTIONS = ["view", "create", "edit", "delete", "export"];

  const ROLE_DEFAULTS = {
    Agent: {
      dashboard: ["view"],
      leads: ["view", "create", "edit"],
      merchants: ["view", "create", "edit"],
      devices: ["view"],
      applications: ["view", "create", "edit"],
      attendance: ["view"],
      dialpad: ["view"],
      targets: ["view"],
      announcements: ["view"],
      chat: ["view", "create"],
      reports: [],
      users: [],
      settings: []
    },

    Manager: {
      dashboard: ["view"],
      leads: ["view", "create", "edit"],
      merchants: ["view", "create", "edit"],
      devices: ["view", "create", "edit"],
      applications: ["view", "create", "edit"],
      attendance: ["view", "edit", "export"],
      dialpad: ["view", "export"],
      targets: ["view", "create", "edit", "export"],
      announcements: ["view", "create"],
      chat: ["view", "create"],
      reports: ["view", "export"],
      users: [],
      settings: []
    },

    Admin: Object.fromEntries(
      MODULES.map(module => [module, ACTIONS.slice()])
    )
  };

  /* ==========================================
     STORAGE HELPERS
  ========================================== */

  function readJSON(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch (error) {
      return fallback;
    }
  }

  function getSession() {
    return readJSON(SESSION_KEY, null);
  }

  /* ==========================================
     ROLE HELPERS
  ========================================== */

  function normalizeRole(role) {
    const value = String(role || "").toLowerCase();

    if (value === "admin") return "Admin";
    if (value === "manager") return "Manager";

    return "Agent";
  }

  /* ==========================================
     CURRENT USER
  ========================================== */

  function findCurrentUser() {
    const session = getSession();

    if (!session) return null;

    return {
      ...session,
      role: session.roleName || normalizeRole(session.role),
      permissions: session.permissions || {}
    };
  }

  /* ==========================================
     GET PERMISSIONS
  ========================================== */

  function getPermissions() {
    const current = findCurrentUser();

    if (!current) return {};

    const role = normalizeRole(current.role);

    if (role === "Admin") {
      return ROLE_DEFAULTS.Admin;
    }

    return current.permissions ||
      ROLE_DEFAULTS[role] ||
      ROLE_DEFAULTS.Agent;
  }

  /* ==========================================
     CHECK PERMISSION
  ========================================== */

  function can(moduleKey, action) {
    const current = findCurrentUser();

    if (!current) return false;

    if (normalizeRole(current.role) === "Admin") {
      return true;
    }

    const permissions = getPermissions();

    return permissions?.[moduleKey]?.[action] === true;
  }

  // Page CSS sets display on links/buttons (e.g. .nav-link{display:flex}),
  // which overrides the hidden attribute, so also set display:none.
  function hide(element) {
    element.hidden = true;
    element.style.display = "none";
  }

  /* ==========================================
     SIDEBAR PERMISSIONS
  ========================================== */

  function applySidebarPermissions() {

    document.querySelectorAll(".side-nav a.nav-link")
      .forEach(link => {

        const moduleKey =
          link.dataset.permissionModule || inferModule(link);

        if (!moduleKey || link.dataset.passwordLink) return;

        if (!can(moduleKey, "view")) {
          hide(link);
        }
      });

    updatePasswordLink();
    hideEmptySidebarSections();
    document.documentElement.classList.add("pp-nav-ready");
  }

  /* ==========================================
     "CHANGE PASSWORD" SIDEBAR LINK
     Shown only when the admin has switched on "Change Own Password"
     for this user (admins always have it).
  ========================================== */

  function updatePasswordLink() {
    const nav = document.querySelector(".side-nav");
    if (!nav) return;

    let link = nav.querySelector("a[data-password-link]");
    const allowed = can("password", "edit");

    if (!allowed) {
      if (link) link.remove();
      return;
    }
    if (link) return;

    const href = window.PinnaPayAPI
      ? window.PinnaPayAPI.url("pages/change-password.html")
      : "../change-password.html";

    link = document.createElement("a");
    link.className = "nav-link";
    link.href = href;
    link.dataset.passwordLink = "true";
    link.innerHTML = '<span class="nav-icon">⚿</span>Change Password';
    nav.appendChild(link);
  }

  /* ==========================================
     IDENTIFY SIDEBAR MODULE
  ========================================== */

  function inferModule(link) {

    const href = (link.getAttribute("href") || "")
      .toLowerCase();

    const text = (link.textContent || "")
      .toLowerCase()
      .trim();

    const mapping = [
      ["dashboard", ["dashboard.html", "dashboard"]],
      ["leads", ["leads.html", "leads"]],
      ["merchants", ["merchants.html", "merchants"]],
      ["devices", ["pos-devices.html", "pos devices"]],
      ["applications", ["applications.html", "applications"]],
      ["attendance", ["attendance.html", "attendance"]],
      ["dialpad", ["dialpad reports"]],
      ["targets", ["targets.html", "targets & performance"]],
      ["announcements", ["announcements.html", "announcements"]],
      ["chat", ["chat.html", "team chat"]],
      ["reports", ["reports.html", "reports"]],
      ["users", ["users.html", "user management"]],
      ["settings", ["settings", "settings"]],
      ["password", ["change-password.html"]]
    ];

    for (const [key, patterns] of mapping) {

      if (
        patterns.some(pattern =>
          href.includes(pattern) || text.includes(pattern)
        )
      ) {
        return key;
      }
    }

    return null;
  }

  /* ==========================================
     HIDE EMPTY SIDEBAR SECTIONS
  ========================================== */

  function hideEmptySidebarSections() {

    document.querySelectorAll(
      ".side-nav .nav-caption, .side-nav .nav-divider"
    ).forEach(node => {

      let next = node.nextElementSibling;
      let visible = false;

      while (
        next &&
        !next.classList.contains("nav-caption") &&
        !next.classList.contains("nav-divider")
      ) {

        if (
          next.matches("a.nav-link") &&
          !next.hidden
        ) {
          visible = true;
        }

        next = next.nextElementSibling;
      }

      if (!visible) hide(node);
    });
  }

  /* ==========================================
     ACTION PERMISSIONS
  ========================================== */

  function applyActionPermissions() {

    document.querySelectorAll(
      "[data-permission-module][data-permission-action]"
    ).forEach(element => {

      const moduleKey = element.dataset.permissionModule;
      const action = element.dataset.permissionAction;

      if (!can(moduleKey, action)) {
        hide(element);
      }
    });
  }

  /* ==========================================
     PAGE ACCESS GUARD
  ========================================== */

  function guardCurrentPage() {

    const moduleKey = document.body.dataset.module;

    if (!moduleKey || can(moduleKey, "view")) {
      return true;
    }

    document.body.innerHTML = `
      <main style="
        font-family:DM Sans,Arial,sans-serif;
        padding:48px;
        max-width:680px;
        margin:auto
      ">
        <h1>Access denied</h1>

        <p>
          You do not have permission to view this module.
        </p>

        <a href="dashboard.html">
          Return to Dashboard
        </a>
      </main>
    `;

    return false;
  }

  /* ==========================================
     PUBLIC API
  ========================================== */

  window.PinnaPayPermissions = {

    modules: MODULES.slice(),

    actions: ACTIONS.slice(),

    getSession,

    getCurrentUser: findCurrentUser,

    getPermissions,

    can,

    applySidebarPermissions,

    applyActionPermissions,

    guardCurrentPage
  };

  /* ==========================================
     INITIALIZE
  ========================================== */

  function applyAll() {
    applySidebarPermissions();
    applyActionPermissions();
    guardCurrentPage();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyAll);
  } else {
    applyAll();
  }

  // Permissions may have changed since the last page (admin toggles):
  // re-apply once js/api.js has fetched the fresh ones.
  if (window.PinnaPayAPI && window.PinnaPayAPI.ready) {
    window.PinnaPayAPI.ready.then(applyAll).catch(() => {});
  }

})();