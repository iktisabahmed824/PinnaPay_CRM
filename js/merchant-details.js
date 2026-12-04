/* PINNAPAY CRM - MERCHANT DETAILS */

(() => {
  "use strict";

  const STORAGE_KEY = "pinnapay_merchants_v1";
  const DEVICES_KEY = "pinnapay_pos_devices_v1";
  const $ = id => document.getElementById(id);

  let merchant = null;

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

  function getMerchant() {
    const id = new URLSearchParams(window.location.search).get("id");

    let merchants = [];

    try {
      merchants = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      merchants = [];
    }

    return merchants.find(item => item.id === id);
  }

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
          <p>Merchant ID: #${esc(merchant.id)}</p>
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
              ${field("Processing Rate", merchant.rate)}
              ${field("Monthly Processing Volume", merchant.volume ? "$" + merchant.volume : "")}
              ${field("Average Ticket", merchant.ticket ? "$" + merchant.ticket : "")}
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

    let devices = [];

    try {
      devices = JSON.parse(localStorage.getItem(DEVICES_KEY)) || [];
    } catch {
      devices = [];
    }

    const assigned = devices.filter(device =>
      (device.allocations || []).some(a => a.merchantId === merchant.id)
    );

    const totalUnits = assigned.reduce((sum, device) =>
      sum + (device.allocations || [])
        .filter(a => a.merchantId === merchant.id)
        .reduce((s, a) => s + (Number(a.quantity) || 0), 0)
    , 0);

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
                  const allocation = (device.allocations || []).find(
                    a => a.merchantId === merchant.id
                  );

                  const img = device.imageRemoved
                    ? ""
                    : (device.imageData || ({
                        "Clover Flex": "../../assets/Clover-Flex.png",
                        "Clover Duo Station": "../../assets/Clover-Duostation.png",
                        "Clover Solo Station": "../../assets/Clover-Solostation.png",
                        "Clover Mini": "../../assets/Clover-Mini.png",
                        "Clover Pocket": "../../assets/Clover-Flexpocket.png",
                        "Clover Kiosk": "../../assets/Clover-Kiosk(1).png"
                      }[device.name] || ""))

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
                        <strong>${Number(allocation.quantity) || 0}</strong>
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
    $("merchantNoteForm").addEventListener("submit", event => {
      event.preventDefault();

      const text = $("merchantNoteInput").value.trim();
      if (!text) return;

      merchant.notesHistory = merchant.notesHistory || [];
      merchant.activityHistory = merchant.activityHistory || [];

      const now = new Date().toISOString();

      merchant.notesHistory.unshift({ text, at: now });
      merchant.activityHistory.unshift({
        message: "Merchant note added",
        at: now
      });

      saveMerchant();
      $("merchantNoteInput").value = "";

      renderNotes();
      renderActivity();
    });
  }

  function saveMerchant() {
    const merchants = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];

    const updated = merchants.map(item =>
      item.id === merchant.id ? merchant : item
    );

    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  }

  function init() {
    merchant = getMerchant();
    render();

    const logoutButton = $("logoutButton");

    if (logoutButton) {
      logoutButton.addEventListener("click", () => {
        localStorage.removeItem("pinnapay_demo_session");
        window.location.href = "../login.html";
      });
    }
  }

  document.addEventListener("DOMContentLoaded", init);

})();