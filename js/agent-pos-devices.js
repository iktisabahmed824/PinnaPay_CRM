/* AGENT POS-DEVICES — agent copy of js/manager-pos-devices.js (pages/agent/pos-devices.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */
/* PINNAPAY CRM - MANAGER / AGENT POS DEVICES (data from the backend)
   The backend returns only allocations to merchants inside the user's scope
   (manager: own + team, agent: own), and only lets them change those. */

(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  let currentDeviceId = null;
  let devices = [];
  let merchants = [];

  const DEVICE_IMAGES = {
    "Clover Flex": "../../assets/Clover-Flex.png",
    "Clover Duo Station": "../../assets/Clover-Duostation.png",
    "Clover Solo Station": "../../assets/Clover-Solostation.png",
    "Clover Mini": "../../assets/Clover-Mini.png",
    "Clover Pocket": "../../assets/Clover-Flexpocket.png",
    "Clover Kiosk": "../../assets/Clover-Kiosk.png"
  };

  const normalized = value => String(value ?? "").trim().toLowerCase();

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    })[char]);
  }

  const canEdit = () =>
    !window.PinnaPayPermissions || window.PinnaPayPermissions.can("devices", "edit");

  async function loadMerchants() {
    try {
      const all = [];
      for (let page = 1; ; page += 1) {
        const res = await api.get("/merchants", { page, pageSize: 200 });
        all.push(...res.data);
        if (all.length >= res.total || res.data.length === 0) break;
      }
      return all;
    } catch {
      return [];
    }
  }

  async function reload() {
    try {
      devices = (await api.get("/devices")).data;
    } catch (error) {
      notify(api.errorMessage(error));
    }
    render();
  }

  const teamAllocations = device => device.allocations || [];

  function getMerchantName(id, fallback) {
    const merchant = merchants.find(item => String(item.id) === String(id));
    return merchant?.business || fallback || "Unknown merchant";
  }

  function getDeviceImage(device) {
    return device.imageUrl ? api.assetUrl(device.imageUrl) : (DEVICE_IMAGES[device.name] || "");
  }

  function notify(message) {
    const toast = $("deviceToast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function renderProfile() {
    const session = api.getSession() || {};
    const name = session.name || (session.role === "agent" ? "Agent" : "Manager");
    const initial = name.charAt(0).toUpperCase();
    if ($("sidebarUserName")) $("sidebarUserName").textContent = name;
    if ($("topProfileName")) $("topProfileName").textContent = name;
    if ($("sidebarAvatar")) $("sidebarAvatar").textContent = initial;
    if ($("topProfileAvatar")) $("topProfileAvatar").textContent = initial;
  }

  function render() {
    const query = $("deviceSearch").value.trim().toLowerCase();
    const status = $("deviceStatusFilter").value;

    const filtered = devices.filter(device => {
      const searchable = [device.name, device.type, device.model, device.description].join(" ").toLowerCase();
      return (!query || searchable.includes(query)) && (!status || device.status === status);
    });

    const active = devices.filter(d => d.status === "Active").length;
    const totalTeamUnits = devices.reduce((sum, d) => sum + (Number(d.allocatedUnits) || 0), 0);

    $("totalDevices").textContent = devices.length;
    $("activeDevices").textContent = active;
    $("teamAllocations").textContent = totalTeamUnits;
    $("deviceResultCount").textContent = `${filtered.length} devices`;
    $("deviceFooterCount").textContent = `Showing ${filtered.length} of ${devices.length} devices`;
    $("deviceEmptyState").hidden = filtered.length !== 0;

    const editable = canEdit();

    $("devicesTableBody").innerHTML = filtered.map(device => {
      const image = getDeviceImage(device);
      const allocations = teamAllocations(device);
      const units = Number(device.allocatedUnits) || 0;

      return `
        <tr>
          <td>
            <div class="device-name-cell">
              ${image
                ? `<div class="device-image-wrap"><img class="device-image" src="${esc(image)}" alt="${esc(device.name)}"></div>`
                : `<div class="device-avatar">▣</div>`}
              <div>
                <strong><a class="device-detail-link" href="device-details.html?id=${encodeURIComponent(device.id)}">${esc(device.name || "Unnamed device")}</a></strong>
                <small>${esc(device.type || "")}</small>
              </div>
            </div>
          </td>
          <td>
            ${esc(device.model || "—")}
            <small>${esc(device.type || "")}</small>
          </td>
          <td>${esc(device.description || "—")}</td>
          <td>
            <strong>${units} unit${units === 1 ? "" : "s"}</strong>
            <small>${allocations.length} merchant${allocations.length === 1 ? "" : "s"}</small>
          </td>
          <td>
            <span class="device-status ${normalized(device.status) === "active" ? "status-active" : "status-inactive"}">
              ${esc(device.status || "Unknown")}
            </span>
          </td>
          <td>${esc(device.created || "—")}</td>
          <td>
            ${editable
              ? `<button type="button" class="device-action-btn" data-manage-device="${esc(device.id)}">Manage Allocation</button>`
              : "—"}
          </td>
        </tr>
      `;
    }).join("");
  }

  const currentDevice = () => devices.find(item => String(item.id) === String(currentDeviceId));

  function openAllocationModal(deviceId) {
    const device = devices.find(item => String(item.id) === String(deviceId));
    if (!device) return;
    currentDeviceId = String(device.id);
    $("allocationDeviceName").value = device.name || "";
    $("allocationQuantity").value = 1;
    renderMerchantOptions();
    renderAllocationList();
    $("allocationModalOverlay").hidden = false;
  }

  function closeAllocationModal() {
    $("allocationModalOverlay").hidden = true;
    currentDeviceId = null;
  }

  function renderMerchantOptions() {
    $("allocationMerchantSelect").innerHTML =
      '<option value="">Select merchant</option>' +
      merchants.map(merchant => `
        <option value="${esc(merchant.id)}">${esc(merchant.business || "Unnamed merchant")}</option>
      `).join("");
  }

  function renderAllocationList() {
    const device = currentDevice();
    if (!device) return;
    const allocations = teamAllocations(device);

    $("deviceAllocationsList").innerHTML = allocations.length
      ? allocations.map(allocation => `
          <div class="device-allocation-row">
            <span>
              <strong>${esc(getMerchantName(allocation.merchantId, allocation.merchant))}</strong>
              <small>${Number(allocation.quantity) || 0} unit(s)</small>
            </span>
            <button type="button" data-remove-merchant="${esc(allocation.merchantId)}">Remove</button>
          </div>
        `).join("")
      : '<p class="allocation-empty">No team allocations yet.</p>';
  }

  // Sends the full list of in-scope allocations; the backend leaves
  // other teams' allocations untouched.
  async function saveAllocations(device, allocations, message) {
    try {
      const res = await api.patch(`/devices/${encodeURIComponent(device.id)}`, {
        allocations: allocations.map(a => ({ merchantId: a.merchantId, quantity: Number(a.quantity) }))
      });
      const updated = res.data;
      const index = devices.findIndex(d => d.id === device.id);
      if (updated && index >= 0) devices[index] = { ...devices[index], ...updated };
      else await reload();
      renderAllocationList();
      render();
      notify(message);
    } catch (error) {
      notify(api.errorMessage(error));
    }
  }

  function addAllocation() {
    const merchantId = $("allocationMerchantSelect").value;
    const quantity = Number.parseInt($("allocationQuantity").value, 10);
    const device = currentDevice();
    if (!device) return;

    if (!merchantId) return notify("Please select a merchant.");
    if (!merchants.some(m => String(m.id) === String(merchantId))) {
      return notify("This merchant is not assigned to you or your team.");
    }
    if (!Number.isInteger(quantity) || quantity < 1) return notify("Quantity must be at least 1.");

    const allocations = teamAllocations(device).map(a => ({ ...a }));
    const existing = allocations.find(a => String(a.merchantId) === String(merchantId));
    if (existing) existing.quantity = (Number(existing.quantity) || 0) + quantity;
    else allocations.push({ merchantId, quantity });

    $("allocationMerchantSelect").value = "";
    $("allocationQuantity").value = 1;
    saveAllocations(device, allocations, "Allocation added successfully.");
  }

  function removeAllocation(merchantId) {
    const device = currentDevice();
    if (!device) return;
    const allocations = teamAllocations(device).filter(a => String(a.merchantId) !== String(merchantId));
    saveAllocations(device, allocations, "Allocation removed.");
  }

  function bindEvents() {
    $("deviceSearch").addEventListener("input", render);
    $("deviceStatusFilter").addEventListener("change", render);

    $("clearDeviceFilters").addEventListener("click", () => {
      $("deviceSearch").value = "";
      $("deviceStatusFilter").value = "";
      render();
    });

    $("devicesTableBody").addEventListener("click", event => {
      const button = event.target.closest("[data-manage-device]");
      if (button) openAllocationModal(button.dataset.manageDevice);
    });

    $("addAllocationButton").addEventListener("click", addAllocation);

    $("deviceAllocationsList").addEventListener("click", event => {
      const button = event.target.closest("[data-remove-merchant]");
      if (button) removeAllocation(button.dataset.removeMerchant);
    });

    $("closeAllocationModal").addEventListener("click", closeAllocationModal);
    $("cancelAllocationModal").addEventListener("click", closeAllocationModal);
    $("allocationModalOverlay").addEventListener("click", event => {
      if (event.target === $("allocationModalOverlay")) closeAllocationModal();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !$("allocationModalOverlay").hidden) closeAllocationModal();
    });
  }

  async function init() {
    if (!api.getSession()) return; // api.js redirects to login
    renderProfile();
    bindEvents();
    merchants = await loadMerchants();
    await reload();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
