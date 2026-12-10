
/* PINNAPAY CRM - MANAGER POS DEVICES */

(() => {
  "use strict";

  const DEVICES_KEY = "pinnapay_pos_devices_v1";
  const MERCHANTS_KEY = "pinnapay_merchants_v1";
  const USERS_KEY = "pinnapay_users_v1";
  const SESSION_KEY = "pinnapay_demo_session";

  const $ = id => document.getElementById(id);

  let manager = null;
  let allowedAgentUsers = [];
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

  function readJSON(key, fallback = []) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value == null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  function saveDevices() {
    localStorage.setItem(DEVICES_KEY, JSON.stringify(devices));
  }

  function normalized(value) {
    return String(value ?? "").trim().toLowerCase();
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

  function userRole(user) {
    return normalized(user?.role || user?.userRole || user?.type);
  }

  function isActive(user) {
    const status = normalized(
      user?.status || user?.accountStatus || "active"
    );

    return !["inactive", "disabled", "suspended", "deleted"].includes(status);
  }

  function getManagerFromSession(session, users) {
    const id =
      session.userId ??
      session.id ??
      session.user?.id ??
      session.user?._id;

    const email = normalized(session.email ?? session.user?.email);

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
    const raw = user?.assignedAgents ?? user?.assignedAgentIds ?? [];

    if (!Array.isArray(raw)) return [];

    return raw.map(item => {
      if (item && typeof item === "object") {
        return String(item.id ?? item.userId ?? item.agentId ?? "");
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

  function merchantAgentValues(merchant) {
    return [
      merchant?.agent,
      merchant?.agentName,
      merchant?.assignedAgent,
      merchant?.assignedAgentName,
      merchant?.agentUsername,
      merchant?.assignedAgentUsername
    ].map(normalized).filter(Boolean);
  }

  function establishAccess() {
    const session = readJSON(SESSION_KEY, null);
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
        message: "Your manager session could not be verified. Please sign in again."
      };
    }

    manager = getManagerFromSession(session, users);

    if (!manager || userRole(manager) !== "manager") {
      return {
        ok: false,
        message: "Manager account was not found. Please sign in again."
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

  function merchantBelongsToManager(merchant) {
    if (!merchant) return false;

    const assignedIds = getAssignedAgentIds(manager);

    const directAgentId = String(
      merchant.agentId ??
      merchant.assignedAgentId ??
      merchant.agentUserId ??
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

    const names = merchantAgentValues(merchant);

    if (!names.length) return false;

    return allowedAgentUsers.some(agent =>
      agentNames(agent).some(name => names.includes(name))
    );
  }

  function getTeamMerchants() {
    return merchants.filter(merchant =>
      merchantBelongsToManager(merchant)
    );
  }

  function getTeamAllocations(device) {
    const teamMerchantIds = getTeamMerchants().map(m =>
      String(m.id)
    );

    return (device.allocations || []).filter(allocation =>
      teamMerchantIds.includes(String(allocation.merchantId))
    );
  }

  function getMerchantName(id) {
    const merchant = merchants.find(item =>
      String(item.id) === String(id)
    );

    return merchant?.business || "Unknown merchant";
  }

  function getDeviceImage(device) {
    if (device.imageRemoved) return "";
    return device.imageData || DEVICE_IMAGES[device.name] || "";
  }

  function notify(message) {
    const toast = $("deviceToast");
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(notify.timer);

    notify.timer = setTimeout(() => {
      toast.classList.remove("show");
    }, 2600);
  }

  function renderProfile() {
    const name =
      manager?.name ||
      manager?.fullName ||
      manager?.username ||
      "Manager";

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
      const searchable = [
        device.name,
        device.type,
        device.model,
        device.description
      ].join(" ").toLowerCase();

      return (
        (!query || searchable.includes(query)) &&
        (!status || device.status === status)
      );
    });

    const active = devices.filter(d => d.status === "Active").length;

    const totalTeamUnits = devices.reduce((sum, device) => {
      return sum + getTeamAllocations(device).reduce(
        (subtotal, allocation) =>
          subtotal + (Number(allocation.quantity) || 0),
        0
      );
    }, 0);

    $("totalDevices").textContent = devices.length;
    $("activeDevices").textContent = active;
    $("teamAllocations").textContent = totalTeamUnits;
    $("deviceResultCount").textContent = `${filtered.length} devices`;
    $("deviceFooterCount").textContent =
      `Showing ${filtered.length} of ${devices.length} devices`;

    $("deviceEmptyState").hidden = filtered.length !== 0;

    $("devicesTableBody").innerHTML = filtered.map(device => {
      const image = getDeviceImage(device);
      const allocations = getTeamAllocations(device);

      const units = allocations.reduce(
        (sum, allocation) =>
          sum + (Number(allocation.quantity) || 0),
        0
      );

      return `
        <tr>
          <td>
            <div class="device-name-cell">
              ${
                image
                  ? `<div class="device-image-wrap">
                       <img class="device-image"
                            src="${esc(image)}"
                            alt="${esc(device.name)}">
                     </div>`
                  : `<div class="device-avatar">▣</div>`
              }

              <div>
                <strong>${esc(device.name || "Unnamed device")}</strong>
                <small>${esc(device.id)}</small>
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
            <span class="device-status ${
              normalized(device.status) === "active"
                ? "status-active"
                : "status-inactive"
            }">
              ${esc(device.status || "Unknown")}
            </span>
          </td>

          <td>${esc(device.created || "—")}</td>

          <td>
            <button
              type="button"
              class="device-action-btn"
              data-manage-device="${esc(device.id)}">
              Manage Allocation
            </button>
          </td>
        </tr>
      `;
    }).join("");
  }

  function openAllocationModal(deviceId) {
    const device = devices.find(item =>
      String(item.id) === String(deviceId)
    );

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
    const select = $("allocationMerchantSelect");
    const teamMerchants = getTeamMerchants();

    select.innerHTML =
      '<option value="">Select merchant</option>' +
      teamMerchants.map(merchant => `
        <option value="${esc(merchant.id)}">
          ${esc(merchant.business || "Unnamed merchant")}
        </option>
      `).join("");
  }

  function renderAllocationList() {
    const device = devices.find(item =>
      String(item.id) === String(currentDeviceId)
    );

    if (!device) return;

    const allocations = getTeamAllocations(device);

    $("deviceAllocationsList").innerHTML = allocations.length
      ? allocations.map(allocation => `
          <div class="device-allocation-row">
            <span>
              <strong>${esc(getMerchantName(allocation.merchantId))}</strong>
              <small>${Number(allocation.quantity) || 0} unit(s)</small>
            </span>

            <button
              type="button"
              data-remove-merchant="${esc(allocation.merchantId)}">
              Remove
            </button>
          </div>
        `).join("")
      : '<p class="allocation-empty">No team allocations yet.</p>';
  }

  function addAllocation() {
    const merchantId = $("allocationMerchantSelect").value;
    const quantity = Number.parseInt($("allocationQuantity").value, 10);

    if (!currentDeviceId) return;

    if (!merchantId) {
      notify("Please select a team merchant.");
      return;
    }

    const merchant = getTeamMerchants().find(item =>
      String(item.id) === String(merchantId)
    );

    if (!merchant) {
      notify("This merchant is not assigned to your team.");
      return;
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      notify("Quantity must be at least 1.");
      return;
    }

    const device = devices.find(item =>
      String(item.id) === String(currentDeviceId)
    );

    if (!device) return;

    device.allocations = Array.isArray(device.allocations)
      ? device.allocations
      : [];

    const existing = device.allocations.find(allocation =>
      String(allocation.merchantId) === String(merchantId)
    );

    if (existing) {
      existing.quantity =
        (Number(existing.quantity) || 0) + quantity;
    } else {
      device.allocations.push({
        merchantId: merchantId,
        quantity: quantity
      });
    }

    saveDevices();

    $("allocationMerchantSelect").value = "";
    $("allocationQuantity").value = 1;

    renderAllocationList();
    render();

    notify("Allocation added successfully.");
  }

  function removeAllocation(merchantId) {
    if (!currentDeviceId) return;

    const device = devices.find(item =>
      String(item.id) === String(currentDeviceId)
    );

    if (!device) return;

    const merchantIsInTeam = getTeamMerchants().some(merchant =>
      String(merchant.id) === String(merchantId)
    );

    if (!merchantIsInTeam) {
      notify("You cannot change another team's allocation.");
      return;
    }

    // Remove only the selected team's merchant allocation.
    // All other merchants' allocations remain untouched.
    device.allocations = (device.allocations || []).filter(allocation =>
      String(allocation.merchantId) !== String(merchantId)
    );

    saveDevices();

    renderAllocationList();
    render();

    notify("Team allocation removed.");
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
      if (!button) return;

      openAllocationModal(button.dataset.manageDevice);
    });

    $("addAllocationButton").addEventListener("click", addAllocation);

    $("deviceAllocationsList").addEventListener("click", event => {
      const button = event.target.closest("[data-remove-merchant]");
      if (!button) return;

      removeAllocation(button.dataset.removeMerchant);
    });

    $("closeAllocationModal").addEventListener("click", closeAllocationModal);
    $("cancelAllocationModal").addEventListener("click", closeAllocationModal);

    $("allocationModalOverlay").addEventListener("click", event => {
      if (event.target === $("allocationModalOverlay")) {
        closeAllocationModal();
      }
    });

    document.addEventListener("keydown", event => {
      if (
        event.key === "Escape" &&
        !$("allocationModalOverlay").hidden
      ) {
        closeAllocationModal();
      }
    });

    $("logoutButton").addEventListener("click", () => {
      localStorage.removeItem(SESSION_KEY);
      window.location.href = "../login.html";
    });
  }

  function showAccessError(message, showLogin = false) {
    const content = document.querySelector(".devices-content");

    if (!content) return;

    content.innerHTML = `
      <div class="device-table-card" style="padding:30px;">
        <h2>Manager Access Required</h2>
        <p>${esc(message)}</p>
        ${
          showLogin
            ? '<a href="../login.html">Go to Sign In</a>'
            : ""
        }
      </div>
    `;
  }

  function init() {
    const access = establishAccess();

    if (!access.ok) {
      showAccessError(access.message, true);
      return;
    }

    renderProfile();

    devices = readJSON(DEVICES_KEY, []);
    merchants = readJSON(MERCHANTS_KEY, []);

    if (!Array.isArray(devices)) devices = [];
    if (!Array.isArray(merchants)) merchants = [];

    bindEvents();
    render();
  }

  document.addEventListener("DOMContentLoaded", init);

})();
