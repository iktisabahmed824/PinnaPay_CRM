/* PINNAPAY CRM - MERCHANT DETAILS */

(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  let merchant = null;
  let applications = null; // null = no access to applications

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function field(label, value) {
    return `
      <div class="merchant-detail-field">
        <small>${esc(label)}</small>
        <strong>${esc(value || "—")}</strong>
      </div>
    `;
  }

  async function getMerchant() {
    const id = new URLSearchParams(window.location.search).get("id");
    try {
      return (await api.get(`/merchants/${encodeURIComponent(id || "")}`)).data;
    } catch (error) {
      if (error.status !== 404) console.error(api.errorMessage(error));
      return null;
    }
  }

  async function getApplications(merchantId) {
    try {
      return (await api.get("/applications", { merchantId, pageSize: 50 })).data;
    } catch {
      return null; // this user has no applications access
    }
  }

  const showRate = rate => (rate === null || rate === undefined || rate === "" ? "" : `${rate}%`);
  const money = value => (value === null || value === undefined || value === "" ? "" : "$" + Number(value).toLocaleString());

  function getStatusClass(status) {
    return "merchant-status status-" +
      String(status || "pending").toLowerCase().replace(/\s+/g, "-");
  }

  function render() {
    const content = $("merchantDetailContent");

    if (!merchant) {
      content.innerHTML = `
        <div class="merchant-detail-card">
          <h2>Merchant not found</h2>
          <p>This merchant may have been deleted.</p>
          <a href="merchants.html">← Back to Merchants</a>
        </div>
      `;
      return;
    }

    content.innerHTML = `
      <div class="merchant-detail-heading">
        <div>
          <div class="eyebrow">MERCHANT PROFILE</div>
          <h1>Merchant Details</h1>
          <p>Merchant ID: #${esc(merchant.code || merchant.id)}</p>
        </div>

        <div class="merchant-detail-actions">
          <a href="merchants.html" class="back-merchant-btn">← Back</a>
          <a href="merchants.html?edit=${encodeURIComponent(merchant.id)}"
             class="edit-merchant-btn">✎ Edit Merchant</a>
        </div>
      </div>

      <div class="merchant-profile-card">
        <div class="merchant-profile-avatar">
          ${esc((merchant.business || "?").charAt(0).toUpperCase())}
        </div>

        <div class="merchant-profile-info">
          <h2>${esc(merchant.business)}</h2>
          <p>${esc(merchant.category || "Business")} · ${esc(merchant.address || "Address not added")}</p>
          <span class="${getStatusClass(merchant.status)}">
            ${esc(merchant.status)}
          </span>
        </div>
      </div>

      <div class="merchant-detail-tabs">
        <button class="merchant-detail-tab active" data-tab="overview">Overview</button>
        <button class="merchant-detail-tab" data-tab="devices">Devices</button>
        <button class="merchant-detail-tab" data-tab="applications">Applications</button>
        <button class="merchant-detail-tab" data-tab="notes">Notes</button>
        <button class="merchant-detail-tab" data-tab="activity">Activity</button>
      </div>

      <div class="merchant-tab-panel active" id="tab-overview">
        <div class="merchant-detail-grid">
          <section class="merchant-detail-card">
            <h2>Business & Contact Information</h2>
            <div class="merchant-detail-fields">
              ${field("Business Name", merchant.business)}
              ${field("Owner / Contact", merchant.owner)}
              ${field("Phone Number", merchant.phone)}
              ${field("Email Address", merchant.email)}
              ${field("Business Category", merchant.category)}
              ${field("Business Address", merchant.address)}
              ${field("Assigned Agent", merchant.agent)}
              ${field("Created At", merchant.created)}
            </div>
          </section>

          <section class="merchant-detail-card">
            <h2>Payment & Processing Information</h2>
            <div class="merchant-detail-fields">
              ${field("Current POS Provider", merchant.provider)}
              ${field("Payment Processor", merchant.processor)}
              ${field("Processing Rate", showRate(merchant.rate))}
              ${field("Monthly Processing Volume", money(merchant.volume))}
              ${field("Average Ticket", money(merchant.ticket))}
              ${field("Merchant Status", merchant.status)}
            </div>
          </section>
        </div>
      </div>

      <div class="merchant-tab-panel" id="tab-devices">
        <section class="merchant-detail-card">
          <h2>POS Devices</h2>
          <p class="merchant-detail-empty">
            Device assignment and device history will appear here when the POS Devices module is connected.
          </p>
        </section>
      </div>

      <div class="merchant-tab-panel" id="tab-applications">
        <section class="merchant-detail-card">
          <h2>Applications</h2>
          ${
            applications === null
              ? `<p class="merchant-detail-empty">You do not have access to applications.</p>`
              : applications.length
                ? applications.map(app => `
                    <div class="detail-note">
                      <p><a href="applications-details.html?id=${encodeURIComponent(app.id)}">${esc(app.code)}</a>
                        · ${esc(app.status)} · ${esc(app.device || "No device")}</p>
                      <small>${esc(app.date || "")}${app.agent ? " · " + esc(app.agent) : ""}</small>
                    </div>
                  `).join("")
                : `<p class="merchant-detail-empty">No applications for this merchant yet.</p>`
          }
        </section>
      </div>

      <div class="merchant-tab-panel" id="tab-notes">
        <section class="merchant-detail-card">
          <h2>Merchant Notes</h2>
          <form id="merchantNoteForm">
            <div class="merchant-form-field">
              <textarea id="merchantNoteInput" placeholder="Add a merchant note..." required></textarea>
            </div>
            <button class="merchant-save-btn" type="submit">Add Note</button>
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
    document.querySelectorAll(".merchant-detail-tab").forEach(button => {
      button.addEventListener("click", () => {
        document.querySelectorAll(".merchant-detail-tab").forEach(tab =>
          tab.classList.remove("active")
        );

        document.querySelectorAll(".merchant-tab-panel").forEach(panel =>
          panel.classList.remove("active")
        );

        button.classList.add("active");
        $("tab-" + button.dataset.tab).classList.add("active");
      });
    });
  }

  function renderMerchantDevices() {
    const panel = $("tab-devices");

    if (!panel || !merchant) return;

    // The merchant detail API already returns this merchant's devices.
    const assigned = merchant.devices || [];
    const totalUnits = assigned.reduce((sum, device) => sum + (Number(device.quantity) || 0), 0);

    panel.innerHTML = `
      <section class="merchant-detail-card merchant-devices-card">
        <div class="merchant-devices-heading">
          <div>
            <h2>POS Devices</h2>
            <p>${assigned.length} device model${assigned.length === 1 ? "" : "s"} · ${totalUnits} total unit${totalUnits === 1 ? "" : "s"}</p>
          </div>
          <a href="pos-devices.html" class="edit-merchant-btn">Manage Devices</a>
        </div>

        ${
          assigned.length
            ? `<div class="merchant-assigned-devices">
                ${assigned.map(device => {
                  const img = api.assetUrl(device.imageUrl);

                  return `
                    <div class="merchant-device-item">
                      <div class="merchant-device-image">
                        ${img ? `<img src="${img}" alt="${esc(device.name)}">` : "▣"}
                      </div>

                      <div class="merchant-device-info">
                        <strong>${esc(device.name)}</strong>
                        <small>${esc(device.type || device.model || "POS device")}</small>
                        <span class="merchant-device-status">${esc(device.status || "Active")}</span>
                      </div>

                      <div class="merchant-device-quantity">
                        <small>Quantity</small>
                        <strong>${Number(device.quantity) || 0}</strong>
                      </div>
                    </div>
                  `;
                }).join("")}
              </div>`
            : `<p class="merchant-detail-empty">
                No POS devices assigned to this merchant yet.
                Assign devices from the POS Devices module.
              </p>`
        }
      </section>
    `;
  }

  function renderNotes() {
    const notes = merchant.notesHistory || [];

    $("merchantNotesList").innerHTML = notes.length
      ? notes.map(note => `
          <div class="detail-note">
            <p>${esc(note.text)}</p>
            <small>${esc(new Date(note.at).toLocaleString())}</small>
          </div>
        `).join("")
      : `<p class="merchant-detail-empty">No notes added yet.</p>`;
  }

  function renderActivity() {
    const activity = merchant.activityHistory || [];

    $("merchantActivityList").innerHTML = activity.length
      ? activity.map(item => `
          <div class="detail-note">
            <p>${esc(item.message)}</p>
            <small>${esc(new Date(item.at).toLocaleString())}</small>
          </div>
        `).join("")
      : `<p class="merchant-detail-empty">No activity recorded yet.</p>`;
  }

  function bindNotes() {
    $("merchantNoteForm").addEventListener("submit", async event => {
      event.preventDefault();

      const text = $("merchantNoteInput").value.trim();
      if (!text) return;

      try {
        await api.post(`/merchants/${encodeURIComponent(merchant.id)}/notes`, { text });
        $("merchantNoteInput").value = "";
        const fresh = await getMerchant();
        if (fresh) merchant = fresh;
        renderNotes();
        renderActivity();
      } catch (error) {
        window.showToast ? window.showToast(api.errorMessage(error)) : alert(api.errorMessage(error));
      }
    });
  }

  async function init() {
    const logoutButton = $("logoutButton");
    if (logoutButton) logoutButton.addEventListener("click", () => api.logout());

    merchant = await getMerchant();
    if (merchant) applications = await getApplications(merchant.id);
    render();
  }

  document.addEventListener("DOMContentLoaded", init);

})();