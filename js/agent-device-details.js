/* AGENT DEVICE-DETAILS — agent copy of js/manager-device-details.js (pages/agent/device-details.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */
/* MANAGER DEVICE DETAILS — copy of js/device-details.js for pages/manager/device-details.html.
   Allocations shown are only to merchants this manager may see. */

/* PINNAPAY CRM - DEVICE DETAILS (data from the backend) */

(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  const DEVICE_IMAGES = {
    "Clover Flex": "../../assets/Clover-Flex.png",
    "Clover Duo Station": "../../assets/Clover-Duostation.png",
    "Clover Solo Station": "../../assets/Clover-Solostation.png",
    "Clover Mini": "../../assets/Clover-Mini.png",
    "Clover Pocket": "../../assets/Clover-Flexpocket.png",
    "Clover Kiosk": "../../assets/Clover-Kiosk.png"
  };

  let device = null;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function getImage(item) {
    return item.imageUrl ? api.assetUrl(item.imageUrl) : (DEVICE_IMAGES[item.name] || "");
  }

  function notify(message) {
    const toast = $("detailsToast");
    toast.textContent = message;
    toast.classList.add("show");

    setTimeout(() => toast.classList.remove("show"), 2500);
  }

  async function load() {
    const id = new URLSearchParams(window.location.search).get("id");
    try {
      device = (await api.get(`/devices/${encodeURIComponent(id || "")}`)).data;
    } catch {
      device = null;
    }
  }

  function render() {
    const container = $("deviceDetailsContent");

    if (!device) {
      container.innerHTML = `
        <div class="device-not-found">
          <h2>Device Not Found</h2>
          <p>This device may have been deleted or the link is incorrect.</p>
          <a class="details-edit-btn" href="pos-devices.html">Back to Devices</a>
        </div>
      `;
      return;
    }

    const image = getImage(device);

    container.innerHTML = `
      <div class="device-profile-card">
        <div class="device-profile-image">
          ${
            image
              ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(device.name)}">`
              : `<div class="device-profile-placeholder">▣</div>`
          }
        </div>

        <div class="device-profile-info">
          <div class="eyebrow">POS DEVICE PROFILE</div>
          <h2>${escapeHTML(device.name)}</h2>
          <div class="device-profile-meta">
            <span class="device-status device-status-${escapeHTML(String(device.status).toLowerCase())}">
              ${escapeHTML(device.status)}
            </span>
            <span style="color:#929baa;font-size:11px">
              Device ID: ${escapeHTML(device.id.slice(0, 8).toUpperCase())}
            </span>
          </div>
          <p>${escapeHTML(device.description || "No description available.")}</p>
          <a class="details-edit-btn" href="pos-devices.html?edit=${encodeURIComponent(device.id)}">
            Edit Device
          </a>
        </div>
      </div>

      <div class="device-info-card">
        <h3>Device Information</h3>
        <div class="device-info-grid">
          <div class="device-info-item">
            <span>Device Name</span>
            <strong>${escapeHTML(device.name)}</strong>
          </div>
          <div class="device-info-item">
            <span>Device Type</span>
            <strong>${escapeHTML(device.type || "—")}</strong>
          </div>
          <div class="device-info-item">
            <span>Model Number</span>
            <strong>${escapeHTML(device.model || "—")}</strong>
          </div>
          <div class="device-info-item">
            <span>Status</span>
            <strong>${escapeHTML(device.status)}</strong>
          </div>
          <div class="device-info-item">
            <span>Date Created</span>
            <strong>${escapeHTML(device.created || "—")}</strong>
          </div>
          <div class="device-info-item">
            <span>Last Updated</span>
            <strong>${escapeHTML(device.updated ? new Date(device.updated).toLocaleDateString() : "—")}</strong>
          </div>
        </div>
      </div>

      <div class="device-notes-card">
        <h3>Device Notes</h3>
        ${api.can("devices", "edit") ? `<form class="device-note-form" id="deviceNoteForm">
          <textarea id="deviceNoteInput" placeholder="Write a note about this device..."></textarea>
          <button type="submit">＋ Add Note</button>
        </form>` : ""}
        <div id="deviceNotesList"></div>
      </div>
    `;

    renderNotes();
    $("deviceNoteForm")?.addEventListener("submit", addNote);
  }

  function renderNotes() {
    const notes = device.notes || [];
    const container = $("deviceNotesList");

    if (!notes.length) {
      container.innerHTML = `<p style="color:#929baa;font-size:12px">No notes added yet.</p>`;
      return;
    }

    // newest first (the API already returns them that way)
    container.innerHTML = notes.map(note => `
      <div class="device-note">
        <p>${escapeHTML(note.text)}</p>
        <small>${escapeHTML(new Date(note.date).toLocaleString())}${note.by ? " · " + escapeHTML(note.by) : ""}</small>
      </div>
    `).join("");
  }

  async function addNote(event) {
    event.preventDefault();

    const input = $("deviceNoteInput");
    const text = input.value.trim();

    if (!text) {
      notify("Please enter a note first.");
      return;
    }

    try {
      await api.post(`/devices/${encodeURIComponent(device.id)}/notes`, { text });
      await load();
      render();
      notify("Note added successfully.");
    } catch (error) {
      notify(api.errorMessage(error));
    }
  }

  async function init() {
    const logoutButton = $("logoutButton");
    if (logoutButton) logoutButton.addEventListener("click", () => api.logout());

    await load();
    render();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
