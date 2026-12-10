/* AGENT MERCHANTS — agent copy of js/manager-merchants.js (pages/agent/merchants.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */

/* PINNAPAY CRM - MANAGER MERCHANTS MODULE (data from the backend)
   The backend only returns merchants of the manager and their team. */

(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  let teamMerchants = [];
  let assignedAgents = [];
  let session = null;
  let editingMerchantId = null;
  let toastTimer = null;

  function hasPermission(action) {
    return api.can("merchants", action);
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
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 2800);
  }

  async function loadMerchants() {
    const all = [];
    let page = 1;
    for (;;) {
      const res = await api.get("/merchants", { page, pageSize: 200 });
      all.push(...res.data);
      if (all.length >= res.total || res.data.length === 0) break;
      page += 1;
    }
    teamMerchants = all;
  }

  async function reload() {
    try {
      await loadMerchants();
    } catch (error) {
      notify(api.errorMessage(error));
    }
    render();
  }

  async function loadTeam() {
    const me = api.getSession() || {};
    // An agent works only on their own merchants.
    if (String(me.role || "").toLowerCase() === "agent") {
      assignedAgents = [{ id: me.id, name: me.name || "Me" }];
      return;
    }
    const ids = me.teamAgentIds || [];
    try {
      const users = await api.lookupUsers();
      assignedAgents = users.filter(u => ids.includes(u.id));
    } catch {
      assignedAgents = [];
    }
  }

  function statusClass(status) {
    return "status-" + String(status || "Pending")
      .toLowerCase()
      .replace(/\s+/g, "-");
  }

  const showRate = rate => (rate === null || rate === undefined || rate === "" ? "" : `${rate}%`);

  function populateAgentOptions(selectedAgentId = "") {
    const formSelect = $("merchantAgent");
    const filterSelect = $("merchantAgentFilter");

    const me = api.getSession() || {};
    const isAgent = String(me.role || "").toLowerCase() === "agent";
    formSelect.innerHTML = `<option value="">Myself (${escapeHTML(me.name || "Me")})</option>`;
    // Agents can only add merchants for themselves: no "Assigned Agent" field.
    const field = formSelect.closest(".merchant-form-field");
    if (field && isAgent) field.style.display = "none";

    const currentFilter = filterSelect.value;
    filterSelect.innerHTML =
      '<option value="">All Assigned Agents</option>';
    if (isAgent) filterSelect.style.display = "none";
    else filterSelect.insertAdjacentHTML("beforeend", `<option value="${escapeHTML(me.id)}">My Merchants</option>`);

    assignedAgents.forEach(agent => {
      if (agent.id === me.id) return; // already the "Myself" option
      const option = document.createElement("option");
      option.value = agent.id;
      option.textContent = agent.name;
      formSelect.appendChild(option);

      const filterOption = document.createElement("option");
      filterOption.value = agent.id;
      filterOption.textContent = agent.name;
      filterSelect.appendChild(filterOption);
    });

    filterSelect.value = currentFilter;
    formSelect.value = selectedAgentId && selectedAgentId !== me.id ? selectedAgentId : "";
  }

  function render() {
    const query = $("merchantSearch").value.trim().toLowerCase();
    const status = $("merchantStatusFilter").value;
    const category = $("merchantCategoryFilter").value;
    const agent = $("merchantAgentFilter").value;

    const filtered = teamMerchants.filter(merchant => {
      const searchable = [
        merchant.code,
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
        (!agent || merchant.agentId === agent)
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

    $("merchantResultCount").textContent = `${filtered.length} records`;

    $("merchantFooterCount").textContent =
      `Showing ${filtered.length} of ${teamMerchants.length} team merchants`;

    $("merchantEmptyState").hidden = filtered.length !== 0;

    $("merchantsTableBody").innerHTML = filtered.map(merchant => `
      <tr>
        <td>
          <div class="merchant-business">
            <div class="merchant-avatar">
              ${escapeHTML((merchant.business || "?").charAt(0).toUpperCase())}
            </div>
            <div>
              <strong>
                <a
                  class="merchant-detail-link"
                  href="merchant-details.html?id=${encodeURIComponent(merchant.id)}">
                  ${escapeHTML(merchant.business || "Unnamed Business")}
                </a>
              </strong>
              <small>${escapeHTML(merchant.address || "Address not added")}</small>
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
              <button class="merchant-action-btn"
                type="button"
                data-edit="${escapeHTML(merchant.id)}">Edit</button>
            ` : ""}
          </div>
        </td>
      </tr>
    `).join("");
  }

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

    populateAgentOptions(merchant?.agentId || "");

    if (merchant) {
      $("merchantBusiness").value = merchant.business || "";
      $("merchantOwner").value = merchant.owner || "";
      $("merchantPhone").value = merchant.phone || "";
      $("merchantEmail").value = merchant.email || "";
      $("merchantCategory").value = merchant.category || "";
      $("merchantProvider").value = merchant.provider || "";
      $("merchantProcessor").value = merchant.processor || "";
      $("merchantRate").value = showRate(merchant.rate);
      $("merchantVolume").value = merchant.volume ?? "";
      $("merchantTicket").value = merchant.ticket ?? "";
      $("merchantAgent").value = merchant.agentId || "";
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

  async function saveMerchant(event) {
    event.preventDefault();

    const isEditing = Boolean(editingMerchantId);
    const permission = isEditing ? "edit" : "create";

    if (!hasPermission(permission)) {
      notify("You do not have permission to perform this action.");
      return;
    }

    const formData = new FormData($("merchantForm"));
    const data = Object.fromEntries(formData.entries());

    // Blank = the signed-in user keeps the merchant themself.
    const me = api.getSession() || {};
    const selectedAgent = data.agent
      ? assignedAgents.find(agent => agent.id === data.agent)
      : { id: me.id };

    if (!selectedAgent) {
      notify("Please select an Agent assigned to your team.");
      return;
    }
    delete data.agent;
    data.agentId = selectedAgent.id;

    const digits = String(data.phone || "").replace(/\D/g, "").slice(-10);
    const duplicate = digits && teamMerchants.find(merchant =>
      String(merchant.phone || "").replace(/\D/g, "").slice(-10) === digits &&
      String(merchant.id) !== String(editingMerchantId)
    );

    if (duplicate) {
      notify("A merchant with this phone number already exists.");
      return;
    }

    try {
      if (isEditing) {
        await api.patch(`/merchants/${encodeURIComponent(editingMerchantId)}`, data);
      } else {
        await api.post("/merchants", data);
      }
      closeModal();
      await reload();
      notify(isEditing
        ? "Merchant updated successfully."
        : "Merchant added successfully."
      );
    } catch (error) {
      notify(api.errorMessage(error));
    }
  }

  function handleTableActions(event) {
    const editButton = event.target.closest("[data-edit]");
    if (!editButton) return;

    const merchant = teamMerchants.find(m => String(m.id) === String(editButton.dataset.edit));

    if (!merchant) {
      notify("This merchant is not assigned to your team.");
      return;
    }

    openModal(merchant);
  }

  function initializeProfile() {
    const name = session?.name || (session?.role === "agent" ? "Agent" : "Manager");
    const initial = name.charAt(0).toUpperCase();

    $("sidebarUserName").textContent = name;
    $("topUserName").textContent = name;
    $("sidebarAvatar").textContent = initial;
    $("profileAvatar").textContent = initial;
  }

  function initializeEvents() {
    $("addMerchantButton").addEventListener("click", () => openModal());

    $("merchantsTableBody").addEventListener("click", handleTableActions);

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
      if (event.target === $("merchantModalOverlay")) closeModal();
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !$("merchantModalOverlay").hidden) {
        closeModal();
      }
    });

    $("logoutButton")?.addEventListener("click", () => api.logout());
  }

  async function init() {
    session = api.getSession();

    if (!session) return; // api.js redirects to login
    if (!["manager", "agent"].includes(String(session.role || "").toLowerCase())) {
      window.location.href = "../login.html";
      return;
    }

    initializeProfile();
    initializeEvents();
    render();

    await api.ready;
    await Promise.all([loadTeam(), reload()]);
    populateAgentOptions();
    render();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
