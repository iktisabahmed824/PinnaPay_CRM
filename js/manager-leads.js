
/* PinnaPay Manager Leads
   Manager-specific controller.
   Admin files and Admin data are not modified.
*/

(() => {
  "use strict";

  const STORAGE_KEY = "pinnapay_leads_v1";
  const USERS_KEY = "pinnapay_users_v1";
  const SESSION_KEY = "pinnapay_demo_session";

  const $ = id => document.getElementById(id);

  const statuses = [
    "New",
    "Contacted",
    "Follow-up",
    "Interested",
    "Negotiation",
    "Converted",
    "Lost"
  ];

  let allLeads = [];
  let teamLeads = [];
  let teamAgents = [];
  let session = null;

  function readJSON(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }

  function saveAllLeads() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(allLeads));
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

  function slug(value) {
    return String(value || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function notify(message) {
    const toast = $("managerToast");
    toast.textContent = message;
    toast.classList.add("show");

    setTimeout(() => {
      toast.classList.remove("show");
    }, 2600);
  }

  function getManager() {
    const users = readJSON(USERS_KEY, []);
    const userId = session?.userId || session?.id;

    return users.find(user => user.id === userId) || session;
  }

  function getAssignedAgents() {
    const users = readJSON(USERS_KEY, []);
    const manager = getManager();

    const assignedIds = Array.isArray(manager?.assignedAgents)
      ? manager.assignedAgents
      : [];

    return users.filter(user =>
      assignedIds.includes(user.id) &&
      String(user.role || "").toLowerCase() === "agent" &&
      String(user.status || "Active").toLowerCase() === "active"
    );
  }

  function getTeamLeadRecords() {
    const agentNames = teamAgents.map(agent =>
      String(agent.name || agent.username || "").trim().toLowerCase()
    );

    return allLeads.filter(lead => {
      const assignedName = String(lead.agent || "")
        .trim()
        .toLowerCase();

      return assignedName && agentNames.includes(assignedName);
    });
  }

  function refreshTeamLeads() {
    teamLeads = getTeamLeadRecords();
  }

  function fillAgentDropdowns() {
    const filter = $("agentFilter");
    const assigned = $("assignedAgent");

    filter.innerHTML = '<option value="">All Team Agents</option>';
    assigned.innerHTML = '<option value="">Select Agent</option>';

    teamAgents.forEach(agent => {
      const name = agent.name || agent.username || "";

      const filterOption = document.createElement("option");
      filterOption.value = name;
      filterOption.textContent = name;
      filter.appendChild(filterOption);

      const formOption = document.createElement("option");
      formOption.value = name;
      formOption.textContent = name;
      assigned.appendChild(formOption);
    });
  }

  function init() {
    session = readJSON(SESSION_KEY, null);

    if (!session) {
      window.location.href = "../login.html";
      return;
    }

    if (String(session.role || session.roleName || "").toLowerCase() !== "manager") {
      window.location.href = "../login.html";
      return;
    }

    allLeads = readJSON(STORAGE_KEY, []);
    if (!Array.isArray(allLeads)) allLeads = [];

    teamAgents = getAssignedAgents();

    refreshTeamLeads();
    fillAgentDropdowns();
    setUserInformation();
    bindEvents();
    render();
  }

  function setUserInformation() {
    const name = session.name || session.username || "Manager";

    $("sidebarUserName").textContent = name;
    $("topUserName").textContent = name;
  }

  function bindEvents() {
    $("addLeadButton").addEventListener("click", () => openModal());
    $("emptyAddButton").addEventListener("click", () => openModal());

    $("closeModal").addEventListener("click", closeModal);
    $("cancelModal").addEventListener("click", closeModal);

    $("leadModal").addEventListener("click", event => {
      if (event.target === $("leadModal")) closeModal();
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape") closeModal();
    });

    $("leadForm").addEventListener("submit", saveLead);

    ["searchInput", "statusFilter", "priorityFilter", "agentFilter"]
      .forEach(id => {
        $(id).addEventListener(
          id === "searchInput" ? "input" : "change",
          render
        );
      });

    $("clearFilters").addEventListener("click", clearFilters);
    $("leadsTableBody").addEventListener("click", handleTableAction);

    $("exportButton").addEventListener("click", exportCSV);

    $("importButton").addEventListener("click", () => {
      $("importFile").click();
    });

    $("importFile").addEventListener("change", importCSV);
  }

  function openModal(lead = null) {
    if (!teamAgents.length) {
      notify("No active agents are assigned to your account.");
      return;
    }

    $("leadForm").reset();

    $("leadId").value = lead?.id || "";
    $("modalTitle").textContent = lead ? "Edit Lead" : "Add New Lead";

    $("businessName").value = lead?.business || "";
    $("contactName").value = lead?.contact || "";
    $("phone").value = lead?.phone || "";
    $("email").value = lead?.email || "";
    $("category").value = lead?.category || "";
    $("city").value = lead?.city || "";
    $("state").value = lead?.state || "";
    $("country").value = lead?.country || "USA";
    $("website").value = lead?.website || "";
    $("source").value = lead?.source || "Cold Calling";
    $("assignedAgent").value = lead?.agent || "";
    $("leadStatus").value = lead?.status || "New";
    $("priority").value = lead?.priority || "Medium";
    $("notes").value = lead?.notes || "";

    $("leadModal").hidden = false;
    $("businessName").focus();
  }

  function closeModal() {
    $("leadModal").hidden = true;
  }

  function saveLead(event) {
    event.preventDefault();

    const id = $("leadId").value;
    const business = $("businessName").value.trim();
    const phone = $("phone").value.trim();
    const agent = $("assignedAgent").value;

    if (!business || !phone || !agent) {
      notify("Please complete all required fields.");
      return;
    }

    if (!teamAgents.some(item =>
      (item.name || item.username) === agent
    )) {
      notify("Please select an agent from your assigned team.");
      return;
    }

    refreshTeamLeads();

    const existing = teamLeads.find(item => item.id === id);

    const phoneDigits = phone.replace(/\D/g, "");

    const duplicate = teamLeads.find(item =>
      item.id !== id && (
        (phoneDigits &&
          String(item.phone || "").replace(/\D/g, "") === phoneDigits) ||
        String(item.business || "").toLowerCase() === business.toLowerCase()
      )
    );

    if (duplicate && !confirm(
      `Possible duplicate: ${duplicate.business}. Save anyway?`
    )) return;

    const lead = {
      id: id || `L-${Date.now()}`,
      business,
      contact: $("contactName").value.trim(),
      phone,
      email: $("email").value.trim(),
      category: $("category").value,
      city: $("city").value.trim(),
      state: $("state").value.trim(),
      country: $("country").value.trim(),
      website: $("website").value.trim(),
      source: $("source").value,
      agent,
      status: $("leadStatus").value,
      priority: $("priority").value,
      created: existing?.created || new Date().toISOString().slice(0, 10),
      notes: $("notes").value.trim(),
      updated: new Date().toISOString()
    };

    if (existing) {
      const index = allLeads.findIndex(item => item.id === id);
      if (index === -1) {
        notify("Lead could not be found.");
        return;
      }
      allLeads[index] = lead;
    } else {
      allLeads.unshift(lead);
    }

    saveAllLeads();
    refreshTeamLeads();
    closeModal();
    render();

    notify(existing ? "Lead updated successfully." : "Lead added successfully.");
  }

  function handleTableAction(event) {
    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");

    if (editButton) {
      const lead = teamLeads.find(item =>
        item.id === editButton.dataset.edit
      );

      if (lead) openModal(lead);
      return;
    }

    if (deleteButton) {
      const lead = teamLeads.find(item =>
        item.id === deleteButton.dataset.delete
      );

      if (!lead) return;

      if (!confirm(`Delete ${lead.business}?`)) return;

      allLeads = allLeads.filter(item => item.id !== lead.id);

      saveAllLeads();
      refreshTeamLeads();
      render();

      notify("Lead deleted successfully.");
    }
  }

  function clearFilters() {
    $("searchInput").value = "";
    $("statusFilter").value = "";
    $("priorityFilter").value = "";
    $("agentFilter").value = "";
    render();
  }

  function render() {
    refreshTeamLeads();

    const query = $("searchInput").value.trim().toLowerCase();
    const status = $("statusFilter").value;
    const priority = $("priorityFilter").value;
    const agent = $("agentFilter").value;

    const filtered = teamLeads.filter(lead => {
      const haystack = [
        lead.business,
        lead.contact,
        lead.phone,
        lead.email,
        lead.city,
        lead.state
      ].join(" ").toLowerCase();

      return (
        (!query || haystack.includes(query)) &&
        (!status || lead.status === status) &&
        (!priority || lead.priority === priority) &&
        (!agent || lead.agent === agent)
      );
    });

    $("totalCount").textContent = teamLeads.length;
    $("newCount").textContent = teamLeads.filter(
      lead => lead.status === "New"
    ).length;

    $("followCount").textContent = teamLeads.filter(
      lead => lead.status === "Follow-up"
    ).length;

    $("interestedCount").textContent = teamLeads.filter(
      lead => ["Interested", "Negotiation"].includes(lead.status)
    ).length;

    $("resultCount").textContent = `${filtered.length} records`;
    $("footerCount").textContent =
      `Showing ${filtered.length} of ${teamLeads.length} leads`;

    $("emptyState").hidden = filtered.length !== 0;

    $("leadsTableBody").innerHTML = filtered.map(lead => `
      <tr>
        <td>
          <div class="business-cell">
            <div class="business-avatar">
              ${escapeHTML((lead.business || "?").slice(0, 1).toUpperCase())}
            </div>
            <div>
             <b>
  <a
    class="lead-detail-link"
    href="lead-details.html?id=${encodeURIComponent(lead.id)}"
  >
    ${escapeHTML(lead.business || "Unnamed Business")}
  </a>
</b>
              <small>
                ${escapeHTML(lead.contact || "No contact name")}
                ·
                ${escapeHTML([lead.city, lead.state].filter(Boolean).join(", "))}
              </small>
            </div>
          </div>
        </td>

        <td>${escapeHTML(lead.phone)}</td>
        <td>${escapeHTML(lead.source)}</td>
        <td>${escapeHTML(lead.agent)}</td>

        <td>
          <span class="status-pill status-${slug(lead.status)}">
            ${escapeHTML(lead.status)}
          </span>
        </td>

        <td>
          <span class="priority-pill priority-${slug(lead.priority)}">
            ${escapeHTML(lead.priority)}
          </span>
        </td>

        <td>${escapeHTML(lead.created)}</td>

        <td>
          <div class="row-actions">
            <button class="icon-btn" data-edit="${escapeHTML(lead.id)}">
              Edit
            </button>
            <button class="icon-btn" data-delete="${escapeHTML(lead.id)}">
              Delete
            </button>
          </div>
        </td>
      </tr>
    `).join("");
  }

  function exportCSV() {
    refreshTeamLeads();

    if (!teamLeads.length) {
      notify("No team leads available to export.");
      return;
    }

    const headers = [
      "Business Name", "Contact Name", "Phone", "Email",
      "Category", "City", "State", "Country", "Website",
      "Source", "Assigned Agent", "Status", "Priority",
      "Created", "Notes"
    ];

    const keys = [
      "business", "contact", "phone", "email",
      "category", "city", "state", "country", "website",
      "source", "agent", "status", "priority", "created", "notes"
    ];

    const csv = [
      headers,
      ...teamLeads.map(lead => keys.map(key => lead[key] || ""))
    ].map(row =>
      row.map(value =>
        `"${String(value).replace(/"/g, '""')}"`
      ).join(",")
    ).join("\r\n");

    downloadCSV(csv, "pinnapay-manager-team-leads.csv");
    notify("Team leads exported.");
  }

  function downloadCSV(csv, filename) {
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;
    link.click();

    URL.revokeObjectURL(url);
  }

  async function importCSV(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (!teamAgents.length) {
      notify("Assign agents to your Manager account first.");
      event.target.value = "";
      return;
    }

    const text = await file.text();
    const rows = parseCSV(text);

    if (rows.length < 2) {
      notify("CSV has no lead rows.");
      event.target.value = "";
      return;
    }

    const headers = rows[0].map(header =>
      header.trim().toLowerCase().replace(/[\s/_-]+/g, "")
    );

    const get = (row, ...names) => {
      const index = headers.findIndex(header => names.includes(header));
      return index >= 0 ? String(row[index] || "").trim() : "";
    };

    let added = 0;

    rows.slice(1).forEach((row, index) => {
      const business = get(row, "business", "businessname", "company");
      const phone = get(row, "phone", "phonenumber");

      if (!business || !phone) return;

      const agentName = get(row, "agent", "assignedagent", "assignee");

      if (!teamAgents.some(agent =>
        (agent.name || agent.username) === agentName
      )) return;

      const phoneDigits = phone.replace(/\D/g, "");

      const duplicate = allLeads.some(lead =>
        (phoneDigits &&
          String(lead.phone || "").replace(/\D/g, "") === phoneDigits) ||
        String(lead.business || "").toLowerCase() === business.toLowerCase()
      );

      if (duplicate) return;

      const statusValue = get(row, "status", "leadstatus");
      const priorityValue = get(row, "priority");

      allLeads.push({
        id: `L-${Date.now()}-${index}`,
        business,
        phone,
        contact: get(row, "contact", "contactname", "owner"),
        email: get(row, "email"),
        category: get(row, "category"),
        city: get(row, "city"),
        state: get(row, "state"),
        country: get(row, "country") || "USA",
        website: get(row, "website"),
        source: get(row, "source", "leadsource") || "Other",
        agent: agentName,
        status: statuses.includes(statusValue) ? statusValue : "New",
        priority: ["High", "Medium", "Low"].includes(priorityValue)
          ? priorityValue
          : "Medium",
        created: new Date().toISOString().slice(0, 10),
        notes: get(row, "notes")
      });

      added++;
    });

    saveAllLeads();
    refreshTeamLeads();
    render();

    event.target.value = "";
    notify(`${added} team lead(s) imported.`);
  }

  function parseCSV(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const next = text[i + 1];

      if (char === '"' && quoted && next === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = !quoted;
      } else if (char === "," && !quoted) {
        row.push(cell);
        cell = "";
      } else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r" && next === "\n") i++;
        row.push(cell);

        if (row.some(value => value.trim())) rows.push(row);

        row = [];
        cell = "";
      } else {
        cell += char;
      }
    }

    row.push(cell);
    if (row.some(value => value.trim())) rows.push(row);

    return rows;
  }

  document.addEventListener("DOMContentLoaded", init);
})();
