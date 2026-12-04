
/* PINNAPAY CRM - DEVICE DETAILS */

(() => {
  "use strict";

  const STORAGE_KEY = "pinnapay_pos_devices_v1";
  const $ = id => document.getElementById(id);

  const DEVICE_IMAGES = {
    "Clover Flex": "../../assets/Clover-Flex.png",
    "Clover Duo Station": "../../assets/Clover-Duostation.png",
    "Clover Solo Station": "../../assets/Clover-Solostation.png",
    "Clover Mini": "../../assets/Clover-Mini.png",
    "Clover Pocket": "../../assets/Clover-Flexpocket.png",
    "Clover Kiosk": "../../assets/Clover-Kiosk.png"
  };

  let devices = [];

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

 function getImage(device) {
  if (device.imageRemoved) return "";
  return device.imageData || DEVICE_IMAGES[device.name] || "";
}

  function notify(message) {
    const toast = $("detailsToast");
    toast.textContent = message;
    toast.classList.add("show");

    setTimeout(() => toast.classList.remove("show"), 2500);
  }

  function render() {
    const id = new URLSearchParams(window.location.search).get("id");
    const device = devices.find(item => item.id === id);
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
              ? `<img src="${image}" alt="${escapeHTML(device.name)}">`
              : `<div class="device-profile-placeholder">▣</div>`
          }
        </div>

        <div class="device-profile-info">
          <div class="eyebrow">POS DEVICE PROFILE</div>
          <h2>${escapeHTML(device.name)}</h2>
          <div class="device-profile-meta">
            <span class="device-status device-status-${escapeHTML(device.status.toLowerCase())}">
              ${escapeHTML(device.status)}
            </span>
            <span style="color:#929baa;font-size:11px">
              Device ID: ${escapeHTML(device.id)}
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
        <form class="device-note-form" id="deviceNoteForm">
          <textarea id="deviceNoteInput" placeholder="Write a note about this device..."></textarea>
          <button type="submit">＋ Add Note</button>
        </form>
        <div id="deviceNotesList"></div>
      </div>
    `;

    renderNotes(device);
    $("deviceNoteForm").addEventListener("submit", event => addNote(event, device));
  }

  function renderNotes(device) {
    const notes = device.notes || [];
    const container = $("deviceNotesList");

    if (!notes.length) {
      container.innerHTML = `<p style="color:#929baa;font-size:12px">No notes added yet.</p>`;
      return;
    }

    container.innerHTML = [...notes].reverse().map(note => `
      <div class="device-note">
        <p>${escapeHTML(note.text)}</p>
        <small>${escapeHTML(note.date)}</small>
      </div>
    `).join("");
  }

  function addNote(event, device) {
    event.preventDefault();

    const input = $("deviceNoteInput");
    const text = input.value.trim();

    if (!text) {
      notify("Please enter a note first.");
      return;
    }

    device.notes = device.notes || [];

    device.notes.push({
      text,
      date: new Date().toLocaleString()
    });

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(devices));
      render();
      notify("Note added successfully.");
    } catch (error) {
      console.error(error);
      notify("Unable to save note. Storage may be full.");
    }
  }

  function init() {
    try {
      devices = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch (error) {
      devices = [];
    }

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
