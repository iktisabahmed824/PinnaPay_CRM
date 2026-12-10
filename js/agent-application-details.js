/* AGENT APPLICATION-DETAILS — agent copy of js/manager-application-details.js (pages/agent/application-details.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */

/* PINNAPAY CRM - MANAGER / AGENT APPLICATION DETAILS (data from the backend)
   The backend only returns an application the signed-in user may see. */
(async () => {
  "use strict";

  const api = window.PinnaPayAPI;
  const LIST_PAGE = "applications.html";
  const $ = id => document.getElementById(id);

  const esc = value => String(value ?? "—").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[c]);

  function goBack() {
    window.location.assign(LIST_PAGE);
  }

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

  const session = api.getSession();
  if (!session) return; // api.js redirects to login
  if (!api.can("applications", "view")) return; // page shows "Access denied"
  const myName = session.name || (session.role === "agent" ? "Agent" : "Manager");

  ["managerName", "sidebarName"].forEach(id => { if ($(id)) $(id).textContent = myName; });
  ["profileAvatar", "sidebarAvatar"].forEach(id => { if ($(id)) $(id).textContent = myName.charAt(0).toUpperCase(); });

  const applicationId =
    new URLSearchParams(window.location.search).get("id") ||
    sessionStorage.getItem("pinnapay_application_view_id");

  let record = null;
  try {
    record = (await api.get(`/applications/${encodeURIComponent(applicationId || "")}`)).data;
  } catch (error) {
    showError(error.status === 404 || error.status === 403
      ? "This application is not available to you. Return to Applications to view your permitted records."
      : api.errorMessage(error));
    return;
  }

  $("detailBusiness").textContent = record.business || "Application Details";
  $("detailId").textContent = record.code || "";
  $("detailNotes").textContent = record.notes || "No notes recorded.";

  const item = (label, value) => `
    <div class="detail-item">
      <label>${esc(label)}</label>
      <strong>${esc(value || "—")}</strong>
    </div>
  `;
  const has = value => value !== null && value !== undefined && value !== "";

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
        ${item("Application ID", record.code)}
        ${item("Submission Date", record.date)}
        ${item("Status", record.status)}
        ${item("Assigned To", record.agent)}
        ${item("Lead", record.leadCode)}
      </div>

      <div class="details-card">
        <h2>Deal Information</h2>
        ${item("POS Device", record.device)}
        ${item("Device Quantity", record.quantity)}
        ${item("Monthly Lease", has(record.lease) ? `$${record.lease}` : "—")}
        ${item("Processing Rate", has(record.rate) ? `${record.rate}%` : "—")}
        ${item("Transaction Fee", has(record.transactionFee) ? `$${record.transactionFee}` : "—")}
        ${item("Surcharge / Other Fee", record.surcharge ? `$${record.surcharge}` : "—")}
      </div>
    </div>
  `;

  const documents = record.documentTypes || [
    "Business License", "Owner ID", "Bank Statement",
    "Voided Check", "Processing Statement", "Other Documents"
  ];

  $("detailDocuments").innerHTML = `
    <div class="details-doc-list">
      ${documents.map(doc => {
        const checked = (record.documents || []).includes(doc);
        return `
          <div class="details-doc-item ${checked ? "checked" : ""}">
            ${checked ? "✓" : "○"} ${esc(doc)}
          </div>
        `;
      }).join("")}
    </div>
  `;

  function edit() {
    sessionStorage.setItem("pinnapay_application_edit_id", record.id);
    goBack();
  }

  const canEdit = !window.PinnaPayPermissions || window.PinnaPayPermissions.can("applications", "edit");
  ["editApplication", "detailsEditButton"].forEach(id => {
    const button = $(id);
    if (!button) return;
    if (canEdit) button.addEventListener("click", edit);
    else { button.hidden = true; button.style.display = "none"; }
  });
})();
