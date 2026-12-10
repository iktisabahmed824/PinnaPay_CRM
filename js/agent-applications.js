/* AGENT APPLICATIONS — agent copy of js/manager-applications.js (pages/agent/applications.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */
/* PINNAPAY CRM - MANAGER / AGENT APPLICATIONS (data from the backend)
   The backend only returns applications of the signed-in user and, for a
   manager, their assigned agents. The same file serves pages/manager and
   pages/agent. */

(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);
  const norm = value => String(value ?? "").trim().toLowerCase();
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));

  const session = api.getSession();
  if (!session) return; // api.js redirects to login
  if (!api.can("applications", "view")) return; // page shows "Access denied"

  const role = session.role;                          // "manager" | "agent"
  const roleLabel = role === "agent" ? "Agent" : "Manager";
  const myId = session.id;
  const myName = session.name || roleLabel;

  let records = [];
  let teamAgents = [];                                // manager's agents
  let editingId = null;

  const statusClass = status => ({
    Draft: "draft",
    Submitted: "submitted",
    "Under Review": "review",
    "Pending Documents": "documents",
    Approved: "approved",
    Rejected: "rejected",
    Activated: "activated"
  }[status] || "draft");

  function toast(message) {
    const element = $("applicationToast");
    if (!element) return;
    element.textContent = message;
    element.classList.add("show");
    setTimeout(() => element.classList.remove("show"), 2800);
  }

  const today = () => new Date().toISOString().slice(0, 10);

  async function load() {
    const all = [];
    let page = 1;
    for (;;) {
      const res = await api.get("/applications", { page, pageSize: 200 });
      all.push(...res.data);
      if (all.length >= res.total || res.data.length === 0) break;
      page += 1;
    }
    records = all;
  }

  async function reload() {
    try {
      await load();
    } catch (error) {
      toast(api.errorMessage(error));
    }
    render();
  }

  async function loadTeam() {
    if (role !== "manager") return;
    const ids = session.teamAgentIds || [];
    try {
      teamAgents = (await api.lookupUsers()).filter(u => ids.includes(u.id));
    } catch {
      teamAgents = [];
    }
  }

  function render() {
    const search = norm($("applicationSearch").value);
    const status = $("applicationStatusFilter").value;
    const category = $("applicationCategoryFilter").value;
    const ownerFilter = $("applicationAgentFilter") ? $("applicationAgentFilter").value : "";

    const filtered = records.filter(record => {
      const matchesSearch = !search ||
        [record.code, record.business, record.owner, record.agent, record.phone, record.device, record.email]
          .some(value => norm(value).includes(search));

      const matchesOwner = !ownerFilter ||
        (ownerFilter === "__manager__" ? record.agentId === myId : record.agentId === ownerFilter);

      return matchesSearch &&
        (!status || record.status === status) &&
        (!category || record.category === category) &&
        matchesOwner;
    });

    $("totalApplications").textContent = records.length;
    $("reviewApplications").textContent = records.filter(r => r.status === "Under Review").length;
    $("approvedApplications").textContent = records.filter(r => ["Approved", "Activated"].includes(r.status)).length;
    $("pendingDocumentsApplications").textContent = records.filter(r => r.status === "Pending Documents").length;

    $("applicationResultCount").textContent =
      `${filtered.length} record${filtered.length === 1 ? "" : "s"}`;
    $("applicationFooterCount").textContent =
      `Showing ${filtered.length} application${filtered.length === 1 ? "" : "s"}`;

    $("applicationsTableBody").innerHTML = filtered.map(record => `
      <tr>
        <td><strong>${esc(record.code)}</strong></td>
        <td>
          <div class="application-business">
            <strong>
              <a
                href="application-details.html?id=${encodeURIComponent(record.id)}"
                class="application-name-link"
                data-view="${esc(record.id)}"
              >${esc(record.business)}</a>
            </strong>
            <small>${esc(record.owner)}</small>
          </div>
        </td>
        <td>${esc(record.phone)}</td>
        <td>${esc(record.category)}</td>
        <td>${esc(record.device || "—")}</td>
        <td>${esc(record.agent || "—")}</td>
        <td>${esc(record.date || "—")}</td>
        <td>
          <span class="application-status application-status-${statusClass(record.status)}">
            ${esc(record.status || "Draft")}
          </span>
        </td>
        <td>
          <div class="application-actions">
            <button class="application-action-btn" data-view="${esc(record.id)}">View</button>
            <button class="application-action-btn" data-edit="${esc(record.id)}"
              data-permission-module="applications" data-permission-action="edit">Edit</button>
          </div>
        </td>
      </tr>
    `).join("");

    window.PinnaPayPermissions?.applyActionPermissions();
    $("applicationEmptyState").hidden = filtered.length > 0;
  }

  // "Assigned To": yourself, or (managers) one of your agents
  function populateAgentSelect(selectedId = "") {
    const select = $("appAgent");
    select.innerHTML = `<option value="">Myself (${roleLabel})</option>`;
    teamAgents.forEach(agent => {
      const option = document.createElement("option");
      option.value = agent.id;
      option.textContent = agent.name;
      select.appendChild(option);
    });
    if (selectedId && teamAgents.some(agent => agent.id === selectedId)) select.value = selectedId;
  }

  function populateOwnerFilter() {
    const filter = $("applicationAgentFilter");
    if (!filter) return;
    if (role === "agent") {
      // an agent only has their own applications
      filter.hidden = true;
      filter.style.display = "none";
      return;
    }
    filter.innerHTML = '<option value="">My Team</option><option value="__manager__">My Applications</option>';
    teamAgents.forEach(agent => {
      const option = document.createElement("option");
      option.value = agent.id;
      option.textContent = agent.name;
      filter.appendChild(option);
    });
  }

  function openModal(record = null) {
    editingId = record ? record.id : null;
    $("applicationForm").reset();

    $("applicationModalTitle").textContent = record ? "Edit Application" : "Add New Application";
    if ($("appId")) $("appId").readOnly = !!record; // fixed once created

    populateAgentSelect(record && record.agentId !== myId ? record.agentId : "");

    if (record) {
      const form = $("applicationForm");
      const values = { ...record, applicationId: record.code };
      for (const [key, value] of Object.entries(values)) {
        const field = form.elements[key];
        if (field && field.type !== "checkbox" && field.type !== undefined && key !== "agent") {
          field.value = value ?? "";
        }
      }
      form.querySelectorAll('[name="documents"]').forEach(checkbox => {
        checkbox.checked = (record.documents || []).includes(checkbox.value);
      });
    } else {
      $("appDate").value = today();
      $("appQuantity").value = 1;
      $("appStatus").value = "Draft";
    }

    $("applicationModalOverlay").hidden = false;
  }

  function closeModal() {
    $("applicationModalOverlay").hidden = true;
    editingId = null;
  }

  async function save(event) {
    event.preventDefault();

    const form = event.target;
    const data = Object.fromEntries(new FormData(form).entries());
    data.documents = [...form.querySelectorAll('[name="documents"]:checked')].map(c => c.value);

    const code = (data.applicationId || "").trim();
    delete data.applicationId;
    if (!editingId && code) data.code = code;

    delete data.agent;
    data.agentId = $("appAgent").value || myId; // blank = myself
    if (!data.quantity) data.quantity = 1;

    try {
      if (editingId) {
        await api.patch(`/applications/${encodeURIComponent(editingId)}`, data);
        toast("Application updated");
      } else {
        await api.post("/applications", data);
        toast("Application saved");
      }
      closeModal();
      await reload();
    } catch (error) {
      toast(api.errorMessage(error));
    }
  }

  function bindEvents() {
    $("addApplicationButton").addEventListener("click", () => openModal());
    $("closeApplicationModal").addEventListener("click", closeModal);
    $("cancelApplicationForm").addEventListener("click", closeModal);

    $("applicationModalOverlay").addEventListener("click", event => {
      if (event.target === $("applicationModalOverlay")) closeModal();
    });

    $("applicationForm").addEventListener("submit", save);

    $("applicationSearch").addEventListener("input", render);
    $("applicationStatusFilter").addEventListener("change", render);
    $("applicationCategoryFilter").addEventListener("change", render);
    $("applicationAgentFilter")?.addEventListener("change", render);

    $("clearApplicationFilters").addEventListener("click", () => {
      $("applicationSearch").value = "";
      $("applicationStatusFilter").value = "";
      $("applicationCategoryFilter").value = "";
      if ($("applicationAgentFilter")) $("applicationAgentFilter").value = "";
      render();
    });

    $("applicationsTableBody").addEventListener("click", event => {
      const viewButton = event.target.closest("[data-view]");
      const editButton = event.target.closest("[data-edit]");

      if (viewButton) {
        sessionStorage.setItem("pinnapay_application_view_id", viewButton.dataset.view);
        if (viewButton.tagName !== "A") {
          location.href = "application-details.html?id=" + encodeURIComponent(viewButton.dataset.view);
        }
      }

      if (editButton) {
        const target = records.find(record => record.id === editButton.dataset.edit);
        if (target) openModal(target);
      }
    });
  }

  // profile labels
  ["managerName", "sidebarName"].forEach(id => { if ($(id)) $(id).textContent = myName; });
  ["profileAvatar", "sidebarAvatar"].forEach(id => { if ($(id)) $(id).textContent = myName.charAt(0).toUpperCase(); });

  bindEvents();
  render();

  Promise.all([loadTeam(), api.ready]).then(async () => {
    populateOwnerFilter();
    await reload();

    const pendingEdit = sessionStorage.getItem("pinnapay_application_edit_id");
    if (pendingEdit) {
      sessionStorage.removeItem("pinnapay_application_edit_id");
      const target = records.find(record => record.id === pendingEdit);
      if (target) openModal(target);
    }
  });
})();
