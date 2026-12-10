
/* PINNAPAY CRM - MANAGER APPLICATIONS */
(() => {
  "use strict";

  const APPLICATIONS_KEY = "pinnapay_applications_v1";
  const USERS_KEY = "pinnapay_users_v1";
  const SESSION_KEY = "pinnapay_demo_session";

  const $ = id => document.getElementById(id);
  const norm = value => String(value ?? "").trim().toLowerCase();

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[c]);

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function showAccessError(message) {
    const content = document.querySelector(".applications-content");
    if (content) {
      content.innerHTML = `
        <div class="application-table-card manager-access-message" style="padding:24px">
          <strong>Access restricted</strong>
          <span>${esc(message)}</span>
        </div>`;
    }
  }

  const session = readJSON(SESSION_KEY, null);
  const users = readJSON(USERS_KEY, []);
  let records = readJSON(APPLICATIONS_KEY, []);

  if (!session || norm(session.role || session.userRole || session.user?.role) !== "manager") {
    showAccessError("Manager session could not be verified. Please sign in again.");
    return;
  }

  const sessionId = String(
    session.userId ?? session.id ?? session.user?.id ??
    session.user?._id ?? ""
  );
  const sessionEmail = norm(session.email ?? session.user?.email);

  const manager = users.find(user =>
    (sessionId && String(user.id ?? user._id ?? user.userId) === sessionId) ||
    (sessionEmail && norm(user.email) === sessionEmail)
  ) || session.user || session;

  if (norm(manager.role || manager.userRole || manager.type) !== "manager") {
    showAccessError("Manager account was not found. Please sign in again.");
    return;
  }

  const managerId = String(manager.id ?? manager._id ?? manager.userId ?? sessionId);
  const managerName = manager.name || manager.fullName || manager.username ||
    manager.userName || manager.email || "Manager";

  const managerNames = [
    manager.name, manager.fullName, manager.username,
    manager.userName, manager.email
  ].map(norm).filter(Boolean);

  const rawAssigned = manager.assignedAgents ?? manager.assignedAgentIds ?? [];
  const assignedIds = Array.isArray(rawAssigned)
    ? rawAssigned.map(item => String(
        typeof item === "object" && item
          ? (item.id ?? item.userId ?? item.agentId ?? "")
          : item
      )).filter(Boolean)
    : [];

  function userId(user) {
    return String(user.id ?? user._id ?? user.userId ?? "");
  }

  function isActive(user) {
    return !["inactive", "disabled", "suspended", "deleted"].includes(
      norm(user.status || user.accountStatus || "active")
    );
  }

  const assignedAgents = users.filter(user =>
    norm(user.role || user.userRole || user.type) === "agent" &&
    isActive(user) &&
    assignedIds.includes(userId(user))
  );

  function agentNames(agent) {
    return [
      agent.name, agent.fullName, agent.username,
      agent.userName, agent.email
    ].map(norm).filter(Boolean);
  }

  function getRecordManagerId(record) {
    const raw = record.managerId ?? record.ownerManagerId ??
      record.createdByManagerId ?? record.submittedByManagerId ??
      record.managerUserId;

    if (raw && typeof raw === "object") {
      return String(raw.id ?? raw.userId ?? raw._id ?? "");
    }
    return String(raw ?? "");
  }

  function belongsToTeam(record) {
    if (!record) return false;

    const recordManagerId = getRecordManagerId(record);
    if (recordManagerId && recordManagerId === managerId) return true;

    const directAgentId = String(
      record.agentId ?? record.assignedAgentId ?? record.agentUserId ?? ""
    );

    if (
      directAgentId &&
      assignedIds.includes(directAgentId) &&
      assignedAgents.some(agent => userId(agent) === directAgentId)
    ) return true;

    const names = [
      record.agent,
      record.agentName,
      record.assignedAgent,
      record.assignedAgentName,
      record.agentUsername,
      record.assignedAgentUsername
    ].map(norm).filter(Boolean);

    if (managerNames.some(name => names.includes(name))) return true;

    return assignedAgents.some(agent =>
      agentNames(agent).some(name => names.includes(name))
    );
  }

  function getRecordOwner(record) {
    const directAgentId = String(
      record.agentId ?? record.assignedAgentId ?? record.agentUserId ?? ""
    );

    const agent = assignedAgents.find(item => userId(item) === directAgentId);
    if (agent) {
      return agent.name || agent.fullName || agent.username ||
        agent.userName || agent.email || "Agent";
    }

    const names = [
      record.agent,
      record.agentName,
      record.assignedAgent,
      record.assignedAgentName,
      record.agentUsername,
      record.assignedAgentUsername
    ].filter(Boolean);

    return names[0] || "Manager";
  }

  let teamRecords = records.filter(belongsToTeam);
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
    setTimeout(() => element.classList.remove("show"), 2400);
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function saveRecords() {
    localStorage.setItem(APPLICATIONS_KEY, JSON.stringify(records));
    teamRecords = records.filter(belongsToTeam);
  }

  function render() {
    const search = norm($("applicationSearch").value);
    const status = $("applicationStatusFilter").value;
    const category = $("applicationCategoryFilter").value;
    const ownerFilter = $("applicationAgentFilter").value;

    const filtered = teamRecords.filter(record => {
      const searchFields = [
        record.id, record.business, record.owner,
        record.agent, record.agentName, record.phone,
        record.device, record.email
      ];

      const matchesSearch = !search ||
        searchFields.some(value => norm(value).includes(search));

      const matchesStatus = !status || record.status === status;
      const matchesCategory = !category || record.category === category;

      let matchesOwner = true;

      if (ownerFilter === "__manager__") {
        matchesOwner = getRecordManagerId(record) === managerId ||
          managerNames.some(name =>
            [record.agent, record.agentName, record.assignedAgent,
             record.assignedAgentName].map(norm).includes(name)
          );
      } else if (ownerFilter) {
        const directAgentId = String(
          record.agentId ?? record.assignedAgentId ?? record.agentUserId ?? ""
        );

        const selectedAgent = assignedAgents.find(agent => userId(agent) === ownerFilter);

        const storedNames = [
          record.agent, record.agentName, record.assignedAgent,
          record.assignedAgentName, record.agentUsername,
          record.assignedAgentUsername
        ].map(norm);

        matchesOwner = directAgentId === ownerFilter ||
          (selectedAgent && agentNames(selectedAgent).some(name => storedNames.includes(name)));
      }

      return matchesSearch && matchesStatus && matchesCategory && matchesOwner;
    });

    $("totalApplications").textContent = teamRecords.length;

    $("reviewApplications").textContent =
      teamRecords.filter(record => record.status === "Under Review").length;

    $("approvedApplications").textContent =
      teamRecords.filter(record => ["Approved", "Activated"].includes(record.status)).length;

    $("pendingDocumentsApplications").textContent =
      teamRecords.filter(record => record.status === "Pending Documents").length;

    $("applicationResultCount").textContent =
      `${filtered.length} record${filtered.length === 1 ? "" : "s"}`;

    $("applicationFooterCount").textContent =
      `Showing ${filtered.length} application${filtered.length === 1 ? "" : "s"}`;

    $("applicationsTableBody").innerHTML = filtered.map(record => `
      <tr>
        <td><strong>${esc(record.id)}</strong></td>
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
        <td>${esc(getRecordOwner(record))}</td>
        <td>${esc(record.date || "—")}</td>
        <td>
          <span class="application-status application-status-${statusClass(record.status)}">
            ${esc(record.status || "Draft")}
          </span>
        </td>
        <td>
          <div class="application-actions">
            <button class="application-action-btn" data-view="${esc(record.id)}">View</button>
            <button class="application-action-btn" data-edit="${esc(record.id)}">Edit</button>
          </div>
        </td>
      </tr>
    `).join("");

    $("applicationEmptyState").hidden = filtered.length > 0;
  }

  function populateAgentSelect(selectedId = "") {
    const select = $("appAgent");
    select.innerHTML = '<option value="">Myself (Manager)</option>';

    assignedAgents.forEach(agent => {
      const option = document.createElement("option");
      option.value = userId(agent);
      option.textContent = agent.name || agent.fullName ||
        agent.username || agent.userName || agent.email || "Agent";
      select.appendChild(option);
    });

    if (selectedId && assignedAgents.some(agent => userId(agent) === selectedId)) {
      select.value = selectedId;
    }
  }

  function openModal(record = null) {
    editingId = record ? String(record.id) : null;
    $("applicationForm").reset();

    $("applicationModalTitle").textContent =
      record ? "Edit Application" : "Add New Application";

    populateAgentSelect();

    if (record) {
      const form = $("applicationForm");

      for (const [key, value] of Object.entries(record)) {
        const field = form.elements[key];
        if (field && field.type !== "checkbox" && key !== "agentId") {
          field.value = value ?? "";
        }
      }

      const savedAgentId = String(
        record.agentId ?? record.assignedAgentId ?? record.agentUserId ?? ""
      );

      if (savedAgentId) {
        populateAgentSelect(savedAgentId);
      } else {
        const oldAgentName = norm(record.agent || record.agentName);
        const matchedAgent = assignedAgents.find(agent =>
          agentNames(agent).includes(oldAgentName)
        );

        if (matchedAgent) populateAgentSelect(userId(matchedAgent));
        else if (managerNames.includes(oldAgentName)) $("appAgent").value = "";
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

  function bindEvents() {
    $("addApplicationButton").addEventListener("click", () => openModal());
    $("closeApplicationModal").addEventListener("click", closeModal);
    $("cancelApplicationForm").addEventListener("click", closeModal);

    $("applicationModalOverlay").addEventListener("click", event => {
      if (event.target === $("applicationModalOverlay")) closeModal();
    });

    $("applicationForm").addEventListener("submit", event => {
      event.preventDefault();

      const form = event.target;
      const formData = Object.fromEntries(new FormData(form).entries());
      const selectedAgentId = $("appAgent").value;
      const selectedAgent = assignedAgents.find(agent => userId(agent) === selectedAgentId);

      formData.documents = [...form.querySelectorAll('[name="documents"]:checked')]
        .map(checkbox => checkbox.value);

      formData.id = (formData.applicationId || "").trim() ||
        editingId ||
        `APP-${Date.now().toString().slice(-7)}`;

      delete formData.applicationId;

      formData.quantity = Number(formData.quantity || 1);
      formData.managerId = managerId;
      formData.managerName = managerName;
      formData.agentId = selectedAgent ? userId(selectedAgent) : "";

      formData.agent = selectedAgent
        ? (selectedAgent.name || selectedAgent.fullName ||
           selectedAgent.username || selectedAgent.userName || selectedAgent.email)
        : managerName;

      const existingIndex = records.findIndex(record =>
        String(record.id) === String(editingId)
      );

      if (editingId) {
        if (existingIndex < 0 || !belongsToTeam(records[existingIndex])) {
          toast("You cannot edit this application.");
          return;
        }

        records[existingIndex] = {
          ...records[existingIndex],
          ...formData,
          updatedAt: new Date().toISOString()
        };

        toast("Application updated");
      } else {
        const duplicate = records.some(record => String(record.id) === String(formData.id));

        if (duplicate) {
          toast("Application ID already exists. Please use another ID.");
          return;
        }

        records.unshift({
          ...formData,
          createdAt: new Date().toISOString()
        });

        toast("Application saved");
      }

      saveRecords();
      render();
      closeModal();
    });

    $("applicationSearch").addEventListener("input", render);
    $("applicationStatusFilter").addEventListener("change", render);
    $("applicationCategoryFilter").addEventListener("change", render);
    $("applicationAgentFilter").addEventListener("change", render);

    $("clearApplicationFilters").addEventListener("click", () => {
      $("applicationSearch").value = "";
      $("applicationStatusFilter").value = "";
      $("applicationCategoryFilter").value = "";
      $("applicationAgentFilter").value = "";
      render();
    });

    $("applicationsTableBody").addEventListener("click", event => {
      const viewButton = event.target.closest("[data-view]");
      const editButton = event.target.closest("[data-edit]");

      if (viewButton) {
        const viewId = viewButton.dataset.view;
        const target = teamRecords.find(record => String(record.id) === String(viewId));

        if (!target) {
          event.preventDefault();
          return;
        }

        sessionStorage.setItem("pinnapay_application_view_id", target.id);

        // Allow the application-name link to navigate normally.
        if (viewButton.tagName !== "A") {
          location.href = "application-details.html?id=" +
  encodeURIComponent(target.id);
        }
      }

      if (editButton) {
        const editId = editButton.dataset.edit;
        const target = teamRecords.find(record => String(record.id) === String(editId));
        if (target) openModal(target);
      }
    });

    const logout = $("logoutButton");

    if (logout) {
      logout.addEventListener("click", () => {
        localStorage.removeItem(SESSION_KEY);
        location.href = "../login.html";
      });
    }
  }

  // Manager profile labels.
  ["managerName", "sidebarName"].forEach(id => {
    if ($(id)) $(id).textContent = managerName;
  });

  ["profileAvatar", "sidebarAvatar"].forEach(id => {
    if ($(id)) $(id).textContent = managerName.charAt(0).toUpperCase();
  });

  // Add assigned agents to the filter.
  assignedAgents.forEach(agent => {
    const option = document.createElement("option");
    option.value = userId(agent);
    option.textContent = agent.name || agent.fullName ||
      agent.username || agent.userName || agent.email || "Agent";

    $("applicationAgentFilter").appendChild(option);
  });

  bindEvents();
  render();

  const pendingEdit = sessionStorage.getItem("pinnapay_application_edit_id");

  if (pendingEdit) {
    sessionStorage.removeItem("pinnapay_application_edit_id");

    const target = teamRecords.find(record => String(record.id) === String(pendingEdit));
    if (target) openModal(target);
  }
})();
