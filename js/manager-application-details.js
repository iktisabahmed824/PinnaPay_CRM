
/* PINNAPAY CRM - MANAGER APPLICATION DETAILS */
(() => {
  "use strict";

  const APPLICATIONS_KEY = "pinnapay_applications_v1";
  const USERS_KEY = "pinnapay_users_v1";
  const SESSION_KEY = "pinnapay_demo_session";
  const LIST_PAGE = "applications.html";

  const $ = id => document.getElementById(id);
  const norm = value => String(value ?? "").trim().toLowerCase();

  const esc = value => String(value ?? "—").replace(/[&<>"']/g, c => ({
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

  const session = readJSON(SESSION_KEY, null);
  const users = readJSON(USERS_KEY, []);
  const records = readJSON(APPLICATIONS_KEY, []);

  function goBack() {
    window.location.assign(LIST_PAGE);
  }

  // Back button works even if the page's other scripts fail.
  const backButton = $("backToApplications");
  if (backButton) {
    backButton.addEventListener("click", event => {
      event.preventDefault();
      goBack();
    });
  }

  function showError(message) {
    const body = $("applicationDetailsBody");

    if (body) {
      body.innerHTML = `
        <div class="details-card manager-access-message">
          <strong>Access restricted</strong>
          <span>${esc(message)}</span>
          <a href="${LIST_PAGE}">Return to Applications</a>
        </div>`;
    }

    ["editApplication", "detailsEditButton"].forEach(id => {
      if ($(id)) $(id).hidden = true;
    });
  }

  if (!session || norm(session.role || session.userRole || session.user?.role) !== "manager") {
    showError("Manager session could not be verified. Please sign in again.");
    return;
  }

  const sessionId = String(
    session.userId ?? session.id ?? session.user?.id ??
    session.user?._id ?? ""
  );

  const email = norm(session.email ?? session.user?.email);

  const manager = users.find(user =>
    (sessionId && String(user.id ?? user._id ?? user.userId) === sessionId) ||
    (email && norm(user.email) === email)
  ) || session.user || session;

  if (norm(manager.role || manager.userRole || manager.type) !== "manager") {
    showError("Manager account was not found. Please sign in again.");
    return;
  }

  const managerId = String(manager.id ?? manager._id ?? manager.userId ?? sessionId);

  const managerName = manager.name || manager.fullName ||
    manager.username || manager.userName || "Manager";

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

  const assignedAgents = users.filter(user =>
    norm(user.role || user.userRole || user.type) === "agent" &&
    !["inactive", "disabled", "suspended", "deleted"].includes(
      norm(user.status || user.accountStatus || "active")
    ) &&
    assignedIds.includes(userId(user))
  );

  function agentNames(agent) {
    return [
      agent.name, agent.fullName, agent.username,
      agent.userName, agent.email
    ].map(norm).filter(Boolean);
  }

  const applicationId =
    new URLSearchParams(window.location.search).get("id") ||
    sessionStorage.getItem("pinnapay_application_view_id");

  const record = records.find(item => String(item.id) === String(applicationId));

  function belongsToTeam(item) {
    if (!item) return false;

    const rawManagerId = item.managerId ?? item.ownerManagerId ??
      item.createdByManagerId ?? item.submittedByManagerId ??
      item.managerUserId;

    const recordManagerId = rawManagerId && typeof rawManagerId === "object"
      ? String(rawManagerId.id ?? rawManagerId.userId ?? rawManagerId._id ?? "")
      : String(rawManagerId ?? "");

    if (recordManagerId && recordManagerId === managerId) return true;

    const directAgentId = String(
      item.agentId ?? item.assignedAgentId ?? item.agentUserId ?? ""
    );

    if (
      directAgentId &&
      assignedIds.includes(directAgentId) &&
      assignedAgents.some(agent => userId(agent) === directAgentId)
    ) return true;

    const storedNames = [
      item.agent,
      item.agentName,
      item.assignedAgent,
      item.assignedAgentName,
      item.agentUsername,
      item.assignedAgentUsername
    ].map(norm).filter(Boolean);

    if (managerNames.some(name => storedNames.includes(name))) return true;

    return assignedAgents.some(agent =>
      agentNames(agent).some(name => storedNames.includes(name))
    );
  }

  if (!record || !belongsToTeam(record)) {
    showError("This application is not available in your team. Return to Applications to view your permitted records.");
    return;
  }

  ["managerName", "sidebarName"].forEach(id => {
    if ($(id)) $(id).textContent = managerName;
  });

  ["profileAvatar", "sidebarAvatar"].forEach(id => {
    if ($(id)) $(id).textContent = managerName.charAt(0).toUpperCase();
  });

  $("detailBusiness").textContent = record.business || "Application Details";
  $("detailId").textContent = record.id || "";
  $("detailNotes").textContent = record.notes || "No notes recorded.";

  const item = (label, value) => `
    <div class="detail-item">
      <label>${esc(label)}</label>
      <strong>${esc(value || "—")}</strong>
    </div>
  `;

  $("applicationDetailsBody").innerHTML = `
    <div class="details-grid">
      <div class="details-card">
        <h2>Business Information</h2>
        ${item("Business / DBA", record.business)}
        ${item("Owner / Contact", record.owner)}
        ${item("Phone", record.phone)}
        ${item("Email", record.email)}
        ${item("Business Category", record.category)}
        ${item("Address", record.address)}
      </div>

      <div class="details-card">
        <h2>Application Information</h2>
        ${item("Application ID", record.id)}
        ${item("Submission Date", record.date)}
        ${item("Status", record.status)}
        ${item("Assigned To", record.agent || managerName)}
        ${item("Manager", record.managerName || managerName)}
      </div>

      <div class="details-card">
        <h2>Deal Information</h2>
        ${item("POS Device", record.device)}
        ${item("Device Quantity", record.quantity)}
        ${item("Monthly Lease", record.lease ? `$${record.lease}` : "—")}
        ${item("Processing Rate", record.rate ? `${record.rate}%` : "—")}
        ${item("Transaction Fee", record.transactionFee ? `$${record.transactionFee}` : "—")}
        ${item("Surcharge / Other Fee", record.surcharge ? `$${record.surcharge}` : "—")}
      </div>
    </div>
  `;

  const documents = [
    "Business License",
    "Owner ID",
    "Bank Statement",
    "Voided Check",
    "Processing Statement",
    "Other Documents"
  ];

  $("detailDocuments").innerHTML = `
    <div class="details-doc-list">
      ${documents.map(document => {
        const checked = (record.documents || []).includes(document);

        return `
          <div class="details-doc-item ${checked ? "checked" : ""}">
            ${checked ? "✓" : "○"} ${esc(document)}
          </div>
        `;
      }).join("")}
    </div>
  `;

  function edit() {
    sessionStorage.setItem("pinnapay_application_edit_id", record.id);
    goBack();
  }

  if ($("editApplication")) {
    $("editApplication").addEventListener("click", edit);
  }

  if ($("detailsEditButton")) {
    $("detailsEditButton").addEventListener("click", edit);
  }

  const logout = $("logoutButton");

  if (logout) {
    logout.addEventListener("click", () => {
      localStorage.removeItem(SESSION_KEY);
      window.location.href = "../login.html";
    });
  }
})();
