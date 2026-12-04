
/* PINNAPAY CRM - MERCHANTS MODULE (data from the backend) */

(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  let merchants = [];
  let agents = [];
  let toastTimer;
  let editingMerchantId = null;

  async function loadMerchants() {
    const all = [];
    let page = 1;
    for (;;) {
      const res = await api.get("/merchants", { page, pageSize: 200 });
      all.push(...res.data);
      if (all.length >= res.total || res.data.length === 0) break;
      page += 1;
    }
    return all;
  }

  async function reload() {
    try {
      merchants = await loadMerchants();
    } catch (error) {
      notify(api.errorMessage(error));
    }
    render();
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
    }, 2600);
  }

  function statusClass(status) {
    return "status-" + String(status || "").toLowerCase().replace(/\s+/g, "-");
  }

  // "2.6" -> "2.6%" for display, like the old sample data
  const showRate = rate => (rate === null || rate === undefined || rate === "" ? "" : `${rate}%`);

  function render() {
    const query = $("merchantSearch").value.trim().toLowerCase();
    const status = $("merchantStatusFilter").value;
    const category = $("merchantCategoryFilter").value;

    const filtered = merchants.filter(merchant => {
      const searchable = [
        merchant.code,
        merchant.business,
        merchant.owner,
        merchant.phone,
        merchant.email,
        merchant.agent,
        merchant.provider
      ].join(" ").toLowerCase();

      return (
        (!query || searchable.includes(query)) &&
        (!status || merchant.status === status) &&
        (!category || merchant.category === category)
      );
    });

    $("totalMerchants").textContent = merchants.length;

    $("activeMerchants").textContent =
      merchants.filter(m => m.status === "Active").length;

    $("pendingMerchants").textContent =
      merchants.filter(m => m.status === "Pending").length;

    $("inactiveMerchants").textContent =
      merchants.filter(m =>
        ["Inactive", "Suspended", "Closed"].includes(m.status)
      ).length;

    $("merchantResultCount").textContent =
      `${filtered.length} records`;

    $("merchantFooterCount").textContent =
      `Showing ${filtered.length} of ${merchants.length} merchants`;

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
                <a class="merchant-detail-link"
                href="merchant-details.html?id=${encodeURIComponent(merchant.id)}">
                ${escapeHTML(merchant.business)}
                </a>
              </strong>>
              <small>${escapeHTML(merchant.address || "Address not added")}</small>
            </div>
          </div>
        </td>
        <td>${escapeHTML(merchant.owner)}</td>
        <td>${escapeHTML(merchant.phone)}</td>
        <td>${escapeHTML(merchant.category)}</td>
        <td>${escapeHTML(merchant.provider || "Not specified")}</td>
        <td>${escapeHTML(merchant.agent || "Unassigned")}</td>
        <td>
          <span class="merchant-status ${statusClass(merchant.status)}">
            ${escapeHTML(merchant.status)}
          </span>
        </td>
        <td>
          <div class="merchant-actions">
            <button class="merchant-action-btn" data-edit="${escapeHTML(merchant.id)}">Edit</button>
            <button class="merchant-action-btn delete" data-delete="${escapeHTML(merchant.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join("");
  }

  // Agent field stays a text box; suggestions come from the real users.
  async function setupAgentSuggestions() {
    try {
      agents = (await api.lookupUsers()).filter(u => u.role === "Agent" || u.role === "Manager");
    } catch {
      agents = [];
    }
    const input = $("merchantAgent");
    if (!input) return;
    let list = $("merchantAgentList");
    if (!list) {
      list = document.createElement("datalist");
      list.id = "merchantAgentList";
      document.body.appendChild(list);
    }
    list.innerHTML = agents.map(a => `<option value="${escapeHTML(a.name)}"></option>`).join("");
    input.setAttribute("list", "merchantAgentList");
    input.setAttribute("autocomplete", "off");
  }

  // OPEN ADD / EDIT MODAL
  function openModal(merchant = null) {
    const overlay = $("merchantModalOverlay");
    const form = $("merchantForm");

    form.reset();

    editingMerchantId = merchant ? merchant.id : null;

    $("merchantModalTitle").textContent =
      merchant ? "Edit Merchant" : "Add New Merchant";

    $("merchantSaveButton").textContent =
      merchant ? "Save Changes" : "Add Merchant";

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
      $("merchantAgent").value = merchant.agent || "";
      $("merchantStatus").value = merchant.status || "Pending";
      $("merchantAddress").value = merchant.address || "";
    }

    overlay.hidden = false;
  }

  // CLOSE MODAL
  function closeMerchantModal() {
    $("merchantModalOverlay").hidden = true;
    $("merchantForm").reset();
    editingMerchantId = null;
  }

  // SAVE ADD / EDIT FORM
  async function saveMerchant(event) {
    event.preventDefault();

    const formData = new FormData($("merchantForm"));
    const data = Object.fromEntries(formData.entries());

    const digits = String(data.phone || "").replace(/\D/g, "").slice(-10);
    const duplicate = digits && merchants.find(m =>
      String(m.phone || "").replace(/\D/g, "").slice(-10) === digits &&
      m.id !== editingMerchantId
    );

    if (duplicate) {
      notify("A merchant with this phone number already exists.");
      return;
    }

    // agent name -> user id
    const agentName = String(data.agent || "").trim();
    delete data.agent;
    if (agentName) {
      const agent = agents.find(a => a.name.toLowerCase() === agentName.toLowerCase());
      if (!agent) {
        notify(`No active agent named "${agentName}". Pick one from the suggestions.`);
        return;
      }
      data.agentId = agent.id;
    } else if (editingMerchantId) {
      data.agentId = null;
    }

    try {
      if (editingMerchantId) {
        await api.patch(`/merchants/${encodeURIComponent(editingMerchantId)}`, data);
        notify("Merchant updated successfully.");
      } else {
        await api.post("/merchants", data);
        notify("Merchant added successfully.");
      }
      closeMerchantModal();
      await reload();
    } catch (error) {
      notify(api.errorMessage(error));
    }
  }

  // TABLE EDIT / DELETE ACTIONS
  async function handleTableActions(event) {
    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");

    if (editButton) {
      const merchant = merchants.find(
        m => m.id === editButton.dataset.edit
      );

      if (merchant) openModal(merchant);
    }

    if (deleteButton) {
      const merchant = merchants.find(
        m => m.id === deleteButton.dataset.delete
      );

      if (
        merchant &&
        confirm(`Delete ${merchant.business}? This cannot be undone.`)
      ) {
        try {
          await api.del(`/merchants/${encodeURIComponent(merchant.id)}`);
          merchants = merchants.filter(m => m.id !== merchant.id);
          render();
          notify("Merchant deleted.");
        } catch (error) {
          notify(api.errorMessage(error));
        }
      }
    }
  }

  // INITIALIZE PAGE EVENTS
  async function init() {

    $("addMerchantButton").addEventListener("click", () => {
      openModal();
    });

    $("merchantsTableBody").addEventListener("click", handleTableActions);

    $("merchantSearch").addEventListener("input", render);
    $("merchantStatusFilter").addEventListener("change", render);
    $("merchantCategoryFilter").addEventListener("change", render);

    $("clearMerchantFilters").addEventListener("click", () => {
      $("merchantSearch").value = "";
      $("merchantStatusFilter").value = "";
      $("merchantCategoryFilter").value = "";

      render();
    });

    $("closeMerchantModal").addEventListener("click", closeMerchantModal);
    $("cancelMerchantModal").addEventListener("click", closeMerchantModal);

    $("merchantModalOverlay").addEventListener("click", event => {
      if (event.target === $("merchantModalOverlay")) {
        closeMerchantModal();
      }
    });

    document.addEventListener("keydown", event => {
      if (
        event.key === "Escape" &&
        !$("merchantModalOverlay").hidden
      ) {
        closeMerchantModal();
      }
    });

    $("merchantForm").addEventListener("submit", saveMerchant);

    const logoutButton = $("logoutButton");
    if (logoutButton) logoutButton.addEventListener("click", () => api.logout());

    render();
    await Promise.all([reload(), setupAgentSuggestions()]);

    const editId = new URLSearchParams(window.location.search).get("edit");
    if (editId) {
      const merchantToEdit = merchants.find(m => m.id === editId);
      if (merchantToEdit) openModal(merchantToEdit);
    }
  }

  document.addEventListener("DOMContentLoaded", init);

})();
