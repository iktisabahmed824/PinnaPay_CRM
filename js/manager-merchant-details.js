
/* PINNAPAY CRM - MANAGER MERCHANT DETAILS */

(() => {
  "use strict";

  const STORAGE_KEY = "pinnapay_merchants_v1";
  const DEVICES_KEY = "pinnapay_pos_devices_v1";
  const USERS_KEY = "pinnapay_users_v1";
  const SESSION_KEY = "pinnapay_demo_session";

  const $ = id => document.getElementById(id);

  let merchant = null;
  let manager = null;
  let allowedAgentUsers = [];

  function readJSON(key, fallback = []) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value == null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function normalized(value) {
    return String(value ?? "").trim().toLowerCase();
  }

  function userRole(user) {
    return normalized(
      user?.role || user?.userRole || user?.type
    );
  }

  function isActive(user) {
    const status = normalized(
      user?.status || user?.accountStatus || "active"
    );

    return ![
      "inactive",
      "disabled",
      "suspended",
      "deleted"
    ].includes(status);
  }

  function getSession() {
    const session = readJSON(SESSION_KEY, null);

    if (!session || typeof session !== "object") {
      return null;
    }

    return session;
  }

  function getManagerFromSession(session, users) {
    const id =
      session.userId ??
      session.id ??
      session.user?.id ??
      session.user?._id;

    const email = normalized(
      session.email ?? session.user?.email
    );

    return users.find(user => {
      const idMatch =
        id != null &&
        String(user.id ?? user._id) === String(id);

      const emailMatch =
        email && normalized(user.email) === email;

      return idMatch || emailMatch;

    }) || session.user || session;
  }

  function getAssignedAgentIds(user) {
    const raw =
      user?.assignedAgents ??
      user?.assignedAgentIds ??
      [];

    if (!Array.isArray(raw)) return [];

    return raw.map(item => {
      if (item && typeof item === "object") {
        return String(
          item.id ?? item.userId ?? item.agentId ?? ""
        );
      }

      return String(item);

    }).filter(Boolean);
  }

  function agentNames(agent) {
    return [
      agent?.name,
      agent?.fullName,
      agent?.username,
      agent?.userName,
      agent?.email
    ].map(normalized).filter(Boolean);
  }

  function merchantAgentValues(item) {
    return [
      item?.agent,
      item?.agentName,
      item?.assignedAgent,
      item?.assignedAgentName,
      item?.agentUsername,
      item?.assignedAgentUsername
    ].map(normalized).filter(Boolean);
  }

  function establishManagerAccess() {
    const session = getSession();
    const users = readJSON(USERS_KEY, []);

    if (
      !session ||
      normalized(
        session.role ||
        session.userRole ||
        session.user?.role
      ) !== "manager"
    ) {
      return {
        ok: false,
        reason: "Your manager session could not be verified. Please sign in again."
      };
    }

    manager = getManagerFromSession(session, users);

    if (!manager || userRole(manager) !== "manager") {
      return {
        ok: false,
        reason: "Manager account was not found. Please sign in again."
      };
    }

    const assignedIds = getAssignedAgentIds(manager);

    allowedAgentUsers = users.filter(user =>
      userRole(user) === "agent" &&
      isActive(user) &&
      assignedIds.includes(String(user.id ?? user._id))
    );

    return { ok: true };
  }

  function merchantBelongsToManager(item) {
    if (!item) return false;

    const assignedIds = getAssignedAgentIds(manager);

    const directAgentId = String(
      item.agentId ??
      item.assignedAgentId ??
      item.agentUserId ??
      ""
    );

    if (
      directAgentId &&
      assignedIds.includes(directAgentId)
    ) {
      const matched = allowedAgentUsers.some(user =>
        String(user.id ?? user._id) === directAgentId
      );

      if (matched) return true;
    }

    const merchantNames = merchantAgentValues(item);

    if (!merchantNames.length) return false;

    return allowedAgentUsers.some(agent =>
      agentNames(agent).some(name =>
        merchantNames.includes(name)
      )
    );
  }

  function field(label, value) {
    return `
      <div class="merchant-detail-field">
        <small>${esc(label)}</small>
        <strong>${esc(value || "—")}</strong>
      </div>
    `;
  }

  function getStatusClass(status) {
    return "merchant-status status-" +
      String(status || "pending")
        .toLowerCase()
        .replace(/\s+/g, "-");
  }

  function showAccessMessage(title, message, showLogin = false) {
    const content = $("merchantDetailContent");

    if (!content) return;

    content.innerHTML = `
      <div class="manager-access-message">
        <h2>${esc(title)}</h2>
        <p>${esc(message)}</p>

        <a href="${showLogin ? "../login.html" : "merchants.html"}">
          ${showLogin ? "Go to Sign In" : "← Back to Merchants"}
        </a>
      </div>
    `;
  }

  function render() {
    const content = $("merchantDetailContent");

    if (!content) return;

    if (!merchant) {
      showAccessMessage(
        "Merchant not found",
        "This merchant does not exist or is no longer available in your assigned team's records."
      );

      return;
    }

    content.innerHTML = `
      <div class="merchant-detail-heading">

        <div>
          <div class="eyebrow">MERCHANT PROFILE</div>

          <h1>Merchant Details</h1>

          <p>Merchant ID: #${esc(merchant.id)}</p>
        </div>

        <div class="merchant-detail-actions">

          <a href="merchants.html" class="back-merchant-btn">
            ← Back
          </a>

          <a
            href="merchants.html?edit=${encodeURIComponent(merchant.id)}"
            class="edit-merchant-btn"
          >
            ✎ Edit Merchant
          </a>

        </div>
      </div>

      <div class="merchant-profile-card">

        <div class="merchant-profile-avatar">
          ${esc((merchant.business || "?").charAt(0).toUpperCase())}
        </div>

        <div class="merchant-profile-info">

          <h2>${esc(merchant.business)}</h2>

          <p>
            ${esc(merchant.category || "Business")}
            ·
            ${esc(merchant.address || "Address not added")}
          </p>

          <span class="${getStatusClass(merchant.status)}">
            ${esc(merchant.status || "Pending")}
          </span>

        </div>
      </div>

      <div class="merchant-detail-tabs">

        <button class="merchant-detail-tab active" data-tab="overview">
          Overview
        </button>

        <button class="merchant-detail-tab" data-tab="devices">
          Devices
        </button>

        <button class="merchant-detail-tab" data-tab="applications">
          Applications
        </button>

        <button class="merchant-detail-tab" data-tab="notes">
          Notes
        </button>

        <button class="merchant-detail-tab" data-tab="activity">
          Activity
        </button>

      </div>

      <div class="merchant-tab-panel active" id="tab-overview">

        <div class="merchant-detail-grid">

          <section class="merchant-detail-card">

            <h2>Business &amp; Contact Information</h2>

            <div class="merchant-detail-fields">

              ${field("Business Name", merchant.business)}
              ${field("Owner / Contact", merchant.owner)}
              ${field("Phone Number", merchant.phone)}
              ${field("Email Address", merchant.email)}
              ${field("Business Category", merchant.category)}
              ${field("Business Address", merchant.address)}

              ${field(
                "Assigned Agent",
                merchant.agent ||
                merchant.agentName ||
                merchant.assignedAgent
              )}

              ${field("Created At", merchant.created)}

            </div>
          </section>

          <section class="merchant-detail-card">

            <h2>Payment &amp; Processing Information</h2>

            <div class="merchant-detail-fields">

              ${field("Current POS Provider", merchant.provider)}
              ${field("Payment Processor", merchant.processor)}
              ${field("Processing Rate", merchant.rate)}

              ${field(
                "Monthly Processing Volume",
                merchant.volume ? "$" + merchant.volume : ""
              )}

              ${field(
                "Average Ticket",
                merchant.ticket ? "$" + merchant.ticket : ""
              )}

              ${field("Merchant Status", merchant.status)}

            </div>
          </section>

        </div>

        <p class="manager-detail-security-note">
          This merchant is visible because it belongs to an active Agent assigned to your team.
        </p>

      </div>

      <div class="merchant-tab-panel" id="tab-devices">

        <section class="merchant-detail-card">
          <h2>POS Devices</h2>

          <p class="merchant-detail-empty">
            Loading assigned devices...
          </p>
        </section>

      </div>

      <div class="merchant-tab-panel" id="tab-applications">

        <section class="merchant-detail-card">

          <h2>Applications</h2>

          <p class="merchant-detail-empty">
            Merchant application records will appear here when the Applications module is connected.
          </p>

        </section>

      </div>

      <div class="merchant-tab-panel" id="tab-notes">

        <section class="merchant-detail-card">

          <h2>Merchant Notes</h2>

          <form id="merchantNoteForm">

            <div class="merchant-form-field">

              <textarea
                id="merchantNoteInput"
                placeholder="Add a merchant note..."
                required
              ></textarea>

            </div>

            <button class="merchant-save-btn" type="submit">
              Add Note
            </button>

          </form>

          <div id="merchantNotesList"></div>

        </section>

      </div>

      <div class="merchant-tab-panel" id="tab-activity">

        <section class="merchant-detail-card">

          <h2>Activity History</h2>

          <div id="merchantActivityList"></div>

        </section>

      </div>
    `;

    bindTabs();
    renderMerchantDevices();
    renderNotes();
    renderActivity();
    bindNotes();
  }

  function bindTabs() {
    document.querySelectorAll(".merchant-detail-tab")
      .forEach(button => {

        button.addEventListener("click", () => {

          document.querySelectorAll(".merchant-detail-tab")
            .forEach(tab => tab.classList.remove("active"));

          document.querySelectorAll(".merchant-tab-panel")
            .forEach(panel => panel.classList.remove("active"));

          button.classList.add("active");

          const panel = $("tab-" + button.dataset.tab);

          if (panel) {
            panel.classList.add("active");
          }

        });

      });
  }

  function renderMerchantDevices() {
    const panel = $("tab-devices");

    if (!panel || !merchant) return;

    const devices = readJSON(DEVICES_KEY, []);

    const assigned = devices.filter(device =>
      (device.allocations || []).some(allocation =>
        String(allocation.merchantId) === String(merchant.id)
      )
    );

    const totalUnits = assigned.reduce((sum, device) =>

      sum + (device.allocations || [])

        .filter(allocation =>
          String(allocation.merchantId) === String(merchant.id)
        )

        .reduce((subtotal, allocation) =>
          subtotal + (Number(allocation.quantity) || 0), 0
        ),

      0
    );

    panel.innerHTML = `

      <section class="merchant-detail-card merchant-devices-card">

        <div class="merchant-devices-heading">

          <div>
            <h2>POS Devices</h2>

            <p>
              ${assigned.length} device model${assigned.length === 1 ? "" : "s"}
              ·
              ${totalUnits} total unit${totalUnits === 1 ? "" : "s"}
            </p>
          </div>

          <a href="pos-devices.html" class="edit-merchant-btn">
            View POS Devices
          </a>

        </div>

        ${
          assigned.length
            ? `
              <div class="merchant-assigned-devices">

                ${assigned.map(device => {

                  const allocation = (device.allocations || []).find(
                    a => String(a.merchantId) === String(merchant.id)
                  );

                  const defaultImages = {

                    "Clover Flex": "../../assets/Clover-Flex.png",

                    "Clover Duo Station": "../../assets/Clover-Duostation.png",

                    "Clover Solo Station": "../../assets/Clover-Solostation.png",

                    "Clover Mini": "../../assets/Clover-Mini.png",

                    "Clover Pocket": "../../assets/Clover-Flexpocket.png",

                    "Clover Kiosk": "../../assets/Clover-Kiosk(1).png"

                  };

                  const img = device.imageRemoved
                    ? ""
                    : (
                        device.imageData ||
                        defaultImages[device.name] ||
                        ""
                      );

                  return `

                    <div class="merchant-device-item">

                      <div class="merchant-device-image">

                        ${
                          img
                            ? `<img src="${esc(img)}" alt="${esc(device.name)}">`
                            : "▣"
                        }

                      </div>

                      <div class="merchant-device-info">

                        <strong>${esc(device.name)}</strong>

                        <small>
                          ${esc(device.type || device.model || "POS device")}
                        </small>

                        <span class="merchant-device-status">
                          ${esc(device.status || "Active")}
                        </span>

                      </div>

                      <div class="merchant-device-quantity">

                        <small>Quantity</small>

                        <strong>
                          ${Number(allocation?.quantity) || 0}
                        </strong>

                      </div>

                    </div>

                  `;

                }).join("")}

              </div>
            `
            : `
              <p class="merchant-detail-empty">
                No POS devices assigned to this merchant yet.
              </p>
            `
        }

      </section>

    `;
  }

  function renderNotes() {
    const target = $("merchantNotesList");

    if (!target) return;

    const notes = Array.isArray(merchant.notesHistory)
      ? merchant.notesHistory
      : [];

    target.innerHTML = notes.length

      ? notes.map(note => `

          <div class="detail-note">

            <p>${esc(note.text)}</p>

            <small>
              ${esc(new Date(note.at).toLocaleString())}
            </small>

          </div>

        `).join("")

      : `
          <p class="merchant-detail-empty">
            No notes added yet.
          </p>
        `;
  }

  function renderActivity() {
    const target = $("merchantActivityList");

    if (!target) return;

    const activity = Array.isArray(merchant.activityHistory)
      ? merchant.activityHistory
      : [];

    target.innerHTML = activity.length

      ? activity.map(item => `

          <div class="detail-note">

            <p>${esc(item.message)}</p>

            <small>
              ${esc(new Date(item.at).toLocaleString())}
            </small>

          </div>

        `).join("")

      : `
          <p class="merchant-detail-empty">
            No activity recorded yet.
          </p>
        `;
  }

  function bindNotes() {
    const form = $("merchantNoteForm");

    if (!form) return;

    form.addEventListener("submit", event => {

      event.preventDefault();

      // Re-check ownership before saving a note.

      const current = readJSON(STORAGE_KEY, []).find(
        item => String(item.id) === String(merchant.id)
      );

      if (!current || !merchantBelongsToManager(current)) {

        showAccessMessage(
          "Access no longer available",
          "This merchant is no longer assigned to your team."
        );

        return;
      }

      const noteText = $("merchantNoteInput").value.trim();

      if (!noteText) return;

      current.notesHistory = Array.isArray(current.notesHistory)
        ? current.notesHistory
        : [];

      current.activityHistory = Array.isArray(current.activityHistory)
        ? current.activityHistory
        : [];

      const now = new Date().toISOString();

      current.notesHistory.unshift({
        text: noteText,
        at: now
      });

      current.activityHistory.unshift({
        message: "Merchant note added by Manager",
        at: now
      });

      const merchants = readJSON(STORAGE_KEY, []);

      const updated = merchants.map(item =>
        String(item.id) === String(current.id)
          ? current
          : item
      );

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(updated)
      );

      merchant = current;

      $("merchantNoteInput").value = "";

      renderNotes();
      renderActivity();

    });
  }

  function initProfile() {
    const displayName =
      manager?.name ||
      manager?.fullName ||
      manager?.username ||
      "Manager";

    if ($("sidebarUserName")) {
      $("sidebarUserName").textContent = displayName;
    }

    if ($("topProfileName")) {
      $("topProfileName").textContent = displayName;
    }

    const initial = displayName.charAt(0).toUpperCase();

    if ($("sidebarAvatar")) {
      $("sidebarAvatar").textContent = initial;
    }

    if ($("topProfileAvatar")) {
      $("topProfileAvatar").textContent = initial;
    }
  }

  function bindLogout() {
    const logoutButton = $("logoutButton");

    if (!logoutButton) return;

    logoutButton.addEventListener("click", () => {

      localStorage.removeItem(SESSION_KEY);

      window.location.href = "../login.html";

    });
  }

  function init() {

    const access = establishManagerAccess();

    if (!access.ok) {

      showAccessMessage(
        "Manager access required",
        access.reason,
        true
      );

      bindLogout();

      return;
    }

    initProfile();

    const id = new URLSearchParams(
      window.location.search
    ).get("id");

    const merchants = readJSON(STORAGE_KEY, []);

    const requestedMerchant = merchants.find(
      item => String(item.id) === String(id)
    );

    if (
      !requestedMerchant ||
      !merchantBelongsToManager(requestedMerchant)
    ) {

      merchant = null;

      showAccessMessage(
        "Merchant not found or access denied",
        "This merchant is not assigned to an active Agent in your team, or the merchant ID is invalid."
      );

      bindLogout();

      return;
    }

    merchant = requestedMerchant;

    render();

    bindLogout();
  }

  document.addEventListener(
    "DOMContentLoaded",
    init
  );

})();
