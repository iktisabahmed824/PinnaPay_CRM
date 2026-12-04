/* ==========================================
   PINNAPAY CRM - CENTRAL PERMISSIONS ENGINE
   Frontend demo only (localStorage)
========================================== */

(function () {
  "use strict";

  const USERS_KEY = "pinnapay_users_v1";
  const SESSION_KEY = "pinnapay_demo_session";

  const MODULES = [
    "dashboard", "leads", "merchants", "devices", "applications",
    "attendance", "dialpad", "targets", "announcements", "chat",
    "reports", "users", "settings"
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

  function getUsers() {
    const users = readJSON(USERS_KEY, []);
    return Array.isArray(users) ? users : [];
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

    if (String(session.role || "").toLowerCase() === "admin") {
      return {
        ...session,
        role: "Admin",
        permissions: ROLE_DEFAULTS.Admin
      };
    }

    const users = getUsers();

    const identifiers = [
      session.userId,
      session.id,
      session.email,
      session.username
    ]
      .filter(Boolean)
      .map(value => String(value).toLowerCase());

    return users.find(user => {
      const candidates = [
        user.id,
        user.email,
        user.username,
        user.name
      ]
        .filter(Boolean)
        .map(value => String(value).toLowerCase());

      return identifiers.some(id => candidates.includes(id));
    }) || null;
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

  /* ==========================================
     SIDEBAR PERMISSIONS
  ========================================== */

  function applySidebarPermissions() {

    document.querySelectorAll(".side-nav a.nav-link")
      .forEach(link => {

        const moduleKey =
          link.dataset.permissionModule || inferModule(link);

        if (!moduleKey) return;

        if (!can(moduleKey, "view")) {
          link.hidden = true;
        }
      });

    hideEmptySidebarSections();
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
      ["settings", ["settings", "settings"]]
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

      node.hidden = !visible;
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
        element.hidden = true;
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

  document.addEventListener("DOMContentLoaded", function () {

    applySidebarPermissions();

    applyActionPermissions();

    guardCurrentPage();

  });

})();