
/* PINNAPAY CRM - MANAGER MERCHANTS */

(() => {
  "use strict";

  const MERCHANTS_KEY = "pinnapay_merchants_v1";
  const USERS_KEY = "pinnapay_users_v1";
  const SESSION_KEY = "pinnapay_demo_session";

  const $ = id => document.getElementById(id);

  let allMerchants = [];
  let teamMerchants = [];
  let assignedAgents = [];
  let manager = null;
  let session = null;
  let editingMerchantId = null;
  let toastTimer;

  function readJSON(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch (error) {
      console.error("Storage error:", key, error);
      return fallback;
    }
  }

  function getRole() {
    return String(session?.role || session?.roleName || "").toLowerCase();
  }

  function getUserId(user) {
    return String(user?.id || user?.userId || user?._id || "");
  }

  function getUserName(user) {
    return String(
      user?.name || user?.fullName || user?.username || ""
    ).trim();
  }

  function getUserEmail(user) {
    return String(user?.email || "").trim().toLowerCase();
  }

  function isActiveAgent(user) {
    const status = String(user?.status || "Active").toLowerCase();
    const role = String(user?.role || "").toLowerCase();

    return role === "agent" && status === "active";
  }

  function hasPermission(action) {
    const permissions = window.PinnaPayPermissions;

    if (permissions && typeof permissions.can === "function") {
      return permissions.can("merchants", action);
    }

    return true;
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function notify(message) {
    const toast = $("merchantToast");

    if (!toast) {
      console.log(message);
      return;
    }

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 2600);
  }

  function findManager(users) {
    const sessionId = String(
      session?.userId || session?.id || session?.user?.id || ""
    );

    const sessionEmail = String(
      session?.email || session?.user?.email || ""
    ).toLowerCase();

    return users.find(user => {
      const idMatch =
        sessionId && getUserId(user) === sessionId;

      const emailMatch =
        sessionEmail && getUserEmail(user) === sessionEmail;

      return idMatch || emailMatch;
    }) || session?.user || null;
  }

  function getAssignedAgentIds() {
    const assigned =
      manager?.assignedAgents ||
      manager?.assignedAgentIds ||
      [];

    if (!Array.isArray(assigned)) return [];

    return assigned.map(item => {
      if (item && typeof item === "object") {
        return String(item.id || item.userId || item.agentId || "");
      }

      return String(item);
    }).filter(Boolean);
  }

  function setupTeam(users) {
    const assignedIds = getAssignedAgentIds();

    assignedAgents = users.filter(user =>
      isActiveAgent(user) &&
      assignedIds.includes(getUserId(user))
    );
  }

  function isMerchantInTeam(merchant) {
    const agentNames = assignedAgents.flatMap(agent => [
      getUserName(agent).toLowerCase(),
      String(agent.username || "").trim().toLowerCase(),
      String(agent.email || "").trim().toLowerCase()
    ]).filter(Boolean);

    const merchantAgent = [
      merchant.agent,
      merchant.agentName,
      merchant.assignedAgent,
      merchant.assignedAgentName,
      merchant.agentUsername
    ].map(value => String(value || "").trim().toLowerCase());

    const directAgentId = String(
      merchant.agentId ||
      merchant.assignedAgentId ||
      merchant.agentUserId ||
      ""
    );

    if (
      directAgentId &&
      getAssignedAgentIds().includes(directAgentId)
    ) {
      return assignedAgents.some(agent =>
        getUserId(agent) === directAgentId
      );
    }

    return merchantAgent.some(name =>
      name && agentNames.includes(name)
    );
  }

  function getMerchantById(id) {
    return allMerchants.find(
      merchant => String(merchant.id) === String(id)
    );
  }

  function saveAllMerchants() {
    try {
      localStorage.setItem(
        MERCHANTS_KEY,
        JSON.stringify(allMerchants)
      );
      return true;
    } catch (error) {
      console.error(error);
      notify("Unable to save merchant data.");
      return false;
    }
  }

  function statusClass(status) {
    return "status-" + String(status || "Pending")
      .toLowerCase()
      .replace(/\s+/g, "-");
  }

  function populateAgentOptions(selectedAgent = "") {
    const formSelect = $("merchantAgent");
    const filterSelect = $("merchantAgentFilter");

    if (!formSelect || !filterSelect) return;

    formSelect.innerHTML =
      '<option value="">Select assigned agent</option>';

    filterSelect.innerHTML =
      '<option value="">All Assigned Agents</option>';

    assignedAgents.forEach(agent => {
      const name = getUserName(agent);
      if (!name) return;

      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      formSelect.appendChild(option);

      const filterOption = document.createElement("option");
      filterOption.value = name;
      filterOption.textContent = name;
      filterSelect.appendChild(filterOption);
    });

    if (selectedAgent) {
      formSelect.value = selectedAgent;
    }
  }

  function refreshTeamMerchants() {
    teamMerchants = allMerchants.filter(isMerchantInTeam);
  }

  // ==================================
  // RENDER
  // ==================================

  function render() {
    const query = $("merchantSearch").value.trim().toLowerCase();
    const status = $("merchantStatusFilter").value;
    const category = $("merchantCategoryFilter").value;
    const agent = $("merchantAgentFilter").value;

    refreshTeamMerchants();

    const filtered = teamMerchants.filter(merchant => {
      const searchable = [
        merchant.business,
        merchant.owner,
        merchant.phone,
        merchant.email,
        merchant.agent,
        merchant.provider,
        merchant.category,
        merchant.address
      ].join(" ").toLowerCase();

      return (
        (!query || searchable.includes(query)) &&
        (!status || merchant.status === status) &&
        (!category || merchant.category === category) &&
        (!agent || merchant.agent === agent)
      );
    });

    $("totalMerchants").textContent = teamMerchants.length;

    $("activeMerchants").textContent =
      teamMerchants.filter(m => m.status === "Active").length;

    $("pendingMerchants").textContent =
      teamMerchants.filter(m => m.status === "Pending").length;

    $("inactiveMerchants").textContent =
      teamMerchants.filter(m =>
        ["Inactive", "Suspended", "Closed"].includes(m.status)
      ).length;

    $("merchantResultCount").textContent =
      `${filtered.length} records`;

    $("merchantFooterCount").textContent =
      `Showing ${filtered.length} of ${teamMerchants.length} team merchants`;

    $("merchantEmptyState").hidden = filtered.length !== 0;

    $("merchantsTableBody").innerHTML = filtered.map(merchant => `
      <tr>
        <td>
          <div class="merchant-business">

            <div class="merchant-avatar">
              ${escapeHTML(
                (merchant.business || "?").charAt(0).toUpperCase()
              )}
            </div>

            <div>
              <strong>
                <a
                  class="merchant-detail-link"
                  href="merchant-details.html?id=${encodeURIComponent(merchant.id)}"
                  data-merchant-detail="${escapeHTML(merchant.id)}">
                  ${escapeHTML(merchant.business || "Unnamed Business")}
                </a>
              </strong>

              <small>
                ${escapeHTML(merchant.address || "Address not added")}
              </small>
            </div>

          </div>
        </td>

        <td>${escapeHTML(merchant.owner || "—")}</td>
        <td>${escapeHTML(merchant.phone || "—")}</td>
        <td>${escapeHTML(merchant.category || "—")}</td>
        <td>${escapeHTML(merchant.provider || "Not specified")}</td>
        <td>${escapeHTML(merchant.agent || "Unassigned")}</td>

        <td>
          <span class="merchant-status ${statusClass(merchant.status)}">
            ${escapeHTML(merchant.status || "Pending")}
          </span>
        </td>

        <td>
          <div class="merchant-actions">
            ${hasPermission("edit") ? `
              <button
                class="merchant-action-btn"
                type="button"
                data-edit="${escapeHTML(merchant.id)}">
                Edit
              </button>
            ` : ""}
          </div>
        </td>
      </tr>
    `).join("");
  }

  // ==================================
  // ADD / EDIT
  // ==================================

  function openModal(merchant = null) {
    if (!merchant && !hasPermission("create")) {
      notify("You do not have permission to add merchants.");
      return;
    }

    if (merchant && !hasPermission("edit")) {
      notify("You do not have permission to edit merchants.");
      return;
    }

    if (!assignedAgents.length) {
      notify("No active Agents are assigned to your account.");
      return;
    }

    $("merchantForm").reset();

    editingMerchantId = merchant ? merchant.id : null;

    $("merchantModalTitle").textContent =
      merchant ? "Edit Merchant" : "Add New Merchant";

    $("merchantSaveButton").textContent =
      merchant ? "Save Changes" : "Add Merchant";

    populateAgentOptions(merchant?.agent || "");

    if (merchant) {
      $("merchantBusiness").value = merchant.business || "";
      $("merchantOwner").value = merchant.owner || "";
      $("merchantPhone").value = merchant.phone || "";
      $("merchantEmail").value = merchant.email || "";
      $("merchantCategory").value = merchant.category || "";
      $("merchantProvider").value = merchant.provider || "";
      $("merchantProcessor").value = merchant.processor || "";
      $("merchantRate").value = merchant.rate || "";
      $("merchantVolume").value = merchant.volume || "";
      $("merchantTicket").value = merchant.ticket || "";
      $("merchantAgent").value = merchant.agent || "";
      $("merchantStatus").value = merchant.status || "Pending";
      $("merchantAddress").value = merchant.address || "";
    } else {
      $("merchantStatus").value = "Pending";
    }

    $("merchantModalOverlay").hidden = false;
  }

  function closeModal() {
    $("merchantModalOverlay").hidden = true;
    $("merchantForm").reset();
    editingMerchantId = null;
  }

  function saveMerchant(event) {
    event.preventDefault();

    const isEditing = Boolean(editingMerchantId);

    if (!hasPermission(isEditing ? "edit" : "create")) {
      notify("You do not have permission to perform this action.");
      return;
    }

    const formData = new FormData($("merchantForm"));
    const data = Object.fromEntries(formData.entries());

    const selectedAgent = assignedAgents.find(agent =>
      getUserName(agent) === data.agent
    );

    if (!selectedAgent) {
      notify("Please select an Agent assigned to your team.");
      return;
    }

    const duplicate = allMerchants.find(merchant =>
      String(merchant.phone || "").trim().toLowerCase() ===
      String(data.phone || "").trim().toLowerCase() &&
      String(merchant.id) !== String(editingMerchantId)
    );

    if (duplicate) {
      notify("A merchant with this phone number already exists.");
      return;
    }

    if (isEditing) {
      const existing = getMerchantById(editingMerchantId);

      if (!existing || !isMerchantInTeam(existing)) {
        notify("You cannot edit a merchant outside your assigned team.");
        closeModal();
        return;
      }

      allMerchants = allMerchants.map(merchant =>
        String(merchant.id) === String(editingMerchantId)
          ? {
              ...merchant,
              ...data,
              updated: new Date().toISOString()
            }
          : merchant
      );

    } else {
      allMerchants.unshift({
        id: "m" + Date.now(),
        ...data,
        created: new Date().toISOString().slice(0, 10)
      });
    }

    if (!saveAllMerchants()) return;

    render();
    closeModal();

    notify(
      isEditing
        ? "Merchant updated successfully."
        : "Merchant added successfully."
    );
  }

  // ==================================
  // TABLE ACTIONS
  // ==================================

  function handleTableActions(event) {
    const detailLink = event.target.closest("[data-merchant-detail]");

    if (detailLink) {
      const merchant = getMerchantById(
        detailLink.dataset.merchantDetail
      );

      if (!merchant || !isMerchantInTeam(merchant)) {
        event.preventDefault();
        notify("This merchant is not assigned to your team.");
      }

      return;
    }

    const editButton = event.target.closest("[data-edit]");

    if (!editButton) return;

    const merchant = getMerchantById(editButton.dataset.edit);

    if (!merchant || !isMerchantInTeam(merchant)) {
      notify("This merchant is not assigned to your team.");
      return;
    }

    openModal(merchant);
  }

  // ==================================
  // PROFILE
  // ==================================

  function initializeProfile() {
    const name = getUserName(manager) || session?.name || "Manager";
    const initial = name.charAt(0).toUpperCase();

    $("sidebarUserName").textContent = name;
    $("topUserName").textContent = name;
    $("sidebarAvatar").textContent = initial;
    $("profileAvatar").textContent = initial;
  }

  // ==================================
  // EVENTS
  // ==================================

  function initializeEvents() {
    $("addMerchantButton").addEventListener(
      "click",
      () => openModal()
    );

    $("merchantsTableBody").addEventListener(
      "click",
      handleTableActions
    );

    $("merchantSearch").addEventListener("input", render);
    $("merchantStatusFilter").addEventListener("change", render);
    $("merchantCategoryFilter").addEventListener("change", render);
    $("merchantAgentFilter").addEventListener("change", render);

    $("clearMerchantFilters").addEventListener("click", () => {
      $("merchantSearch").value = "";
      $("merchantStatusFilter").value = "";
      $("merchantCategoryFilter").value = "";
      $("merchantAgentFilter").value = "";
      render();
    });

    $("closeMerchantModal").addEventListener("click", closeModal);
    $("cancelMerchantModal").addEventListener("click", closeModal);
    $("merchantForm").addEventListener("submit", saveMerchant);

    $("merchantModalOverlay").addEventListener("click", event => {
      if (event.target === $("merchantModalOverlay")) {
        closeModal();
      }
    });

    document.addEventListener("keydown", event => {
      if (
        event.key === "Escape" &&
        !$("merchantModalOverlay").hidden
      ) {
        closeModal();
      }
    });

    $("logoutButton").addEventListener("click", () => {
      localStorage.removeItem(SESSION_KEY);
      window.location.href = "../login.html";
    });
  }

  // ==================================
  // INITIALIZE
  // ==================================

  function init() {
    session = readJSON(SESSION_KEY, null);

    if (
      !session ||
      getRole() !== "manager"
    ) {
      window.location.href = "../login.html";
      return;
    }

    const users = readJSON(USERS_KEY, []);

    if (!Array.isArray(users)) {
      notify("Unable to load users.");
      return;
    }

    manager = findManager(users);

    if (!manager) {
      notify("Manager account could not be found.");
      return;
    }

    setupTeam(users);

    allMerchants = readJSON(MERCHANTS_KEY, []);

    if (!Array.isArray(allMerchants)) {
      allMerchants = [];
    }

    initializeProfile();
    populateAgentOptions();
    initializeEvents();
    render();

    console.log("Manager Merchants loaded successfully.");
  }

  document.addEventListener("DOMContentLoaded", init);

})();
