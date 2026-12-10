/* AGENT LEADS — agent copy of js/manager-leads.js (pages/agent/leads.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */

/* PinnaPay Manager Leads
   Manager-specific controller (data from the backend).
   The backend only returns the manager's own and their team's leads.
*/

(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  // This page labels two statuses differently from the backend.
  const TO_BACKEND = { Converted: "Closed Won", Lost: "Closed Lost" };
  const TO_PAGE = { "Closed Won": "Converted", "Closed Lost": "Lost" };
  const label = status => TO_PAGE[status] || status;

  let teamLeads = [];
  let teamAgents = [];
  let session = null;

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
    }, 2800);
  }

  async function loadLeads() {
    const all = [];
    let page = 1;
    for (;;) {
      const res = await api.get("/leads", { page, pageSize: 200 });
      all.push(...res.data);
      if (all.length >= res.total || res.data.length === 0) break;
      page += 1;
    }
    teamLeads = all.map(lead => ({ ...lead, created: String(lead.created || "").slice(0, 10) }));
  }

  async function reload() {
    try {
      await loadLeads();
    } catch (error) {
      notify(api.errorMessage(error));
    }
    render();
  }

  async function loadTeamAgents() {
    const me = api.getSession() || {};
    // An agent works only on their own leads.
    if (String(me.role || "").toLowerCase() === "agent") {
      teamAgents = [{ id: me.id, name: me.name || "Me" }];
      return;
    }
    const ids = me.teamAgentIds || [];
    try {
      const users = await api.lookupUsers();
      teamAgents = users.filter(u => ids.includes(u.id));
    } catch {
      teamAgents = [];
    }
    // A manager may also keep a lead themself.
    teamAgents.unshift({ id: me.id, name: `${me.name || "Me"} (Me)`, self: true });
  }

  // Offered device list from the POS catalog (same as the admin form).
  async function fillDevices() {
    const select = $("offeredDevice");
    if (!select) return;
    try {
      const res = await api.get("/devices", { status: "Active" });
      const current = select.value;
      select.innerHTML =
        '<option value="">Select device</option>' +
        res.data.map(d => `<option>${escapeHTML(d.name)}</option>`).join("") +
        "<option>Other</option>";
      select.value = current;
    } catch {
      // keep the options written in the page
    }
  }

  function fillAgentDropdowns() {
    const filter = $("agentFilter");
    const assigned = $("assignedAgent");

    filter.innerHTML = '<option value="">All Team Agents</option>';
    if (String((api.getSession() || {}).role || "").toLowerCase() === "agent") {
      filter.style.display = "none";
      // agents only add leads for themselves: hide the "Assigned Agent" field
      if ($("assignedAgentField")) $("assignedAgentField").style.display = "none";
    }
    assigned.innerHTML = '<option value="">Select Agent</option>';

    teamAgents.forEach(agent => {
      if (agent.self && String((api.getSession() || {}).role || "").toLowerCase() === "manager") {
        const formOption = document.createElement("option");
        formOption.value = agent.id;
        formOption.textContent = agent.name;
        assigned.appendChild(formOption);
        const mine = document.createElement("option");
        mine.value = agent.id;
        mine.textContent = "My Leads";
        filter.appendChild(mine);
        return;
      }
      const filterOption = document.createElement("option");
      filterOption.value = agent.id;
      filterOption.textContent = agent.name;
      filter.appendChild(filterOption);

      const formOption = document.createElement("option");
      formOption.value = agent.id;
      formOption.textContent = agent.name;
      assigned.appendChild(formOption);
    });
  }

  async function init() {
    session = api.getSession();

    if (!session) return; // api.js redirects to login

    if (!["manager", "agent"].includes(String(session.role || "").toLowerCase())) {
      window.location.href = "../login.html";
      return;
    }

    setUserInformation();
    bindEvents();
    render();

    await api.ready;
    await Promise.all([loadTeamAgents(), fillDevices(), loadLeads().catch(error => notify(api.errorMessage(error)))]);
    fillAgentDropdowns();
    render();

    // "Edit Lead" on the lead details page links here with ?edit=<id>
    const editId = new URLSearchParams(location.search).get("edit");
    const toEdit = editId && teamLeads.find(item => item.id === editId);
    if (toEdit && api.can("leads", "edit")) {
      history.replaceState(null, "", location.pathname);
      openModal(toEdit);
    }
  }

  function setUserInformation() {
    const name = session.name || session.username || (session.role === "agent" ? "Agent" : "Manager");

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

    $("createFollowup").addEventListener("change", toggleFollowupFields);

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

    document.querySelectorAll("#logoutButton, #managerLogout, [data-logout]")
      .forEach(btn => btn.addEventListener("click", () => api.logout()));
  }

  function setSelectValue(id, value) {
    const select = $(id);
    if (!select) return;
    if (value && ![...select.options].some(o => o.value === value || o.textContent === value)) {
      select.insertAdjacentHTML("beforeend", `<option>${escapeHTML(value)}</option>`);
    }
    select.value = value;
  }

  const OFFER_FIELDS = {
    offeredDevice: "offeredDevice",
    offeredQuantity: "offeredQuantity",
    offeredLease: "offeredLease",
    offeredRate: "offeredRate",
    offeredTransactionFee: "offeredTransactionFee",
    offeredSurcharge: "offeredSurcharge",
    currentTransactionFee: "currentTransactionFee",
    monthlyVolume: "monthlyVolume",
    currentProvider: "currentProvider",
    offeredPromotion: "offeredPromotion",
    offeredDetails: "offeredDetails",
    remarks: "remarks"
  };

  function toggleFollowupFields() {
    const on = $("createFollowup").checked;
    $("followupAtField").hidden = !on;
    $("followupNoteField").hidden = !on;
  }

  function openModal(lead = null) {
    if (!teamAgents.length) {
      notify("Your account list could not be loaded. Please refresh the page.");
      return;
    }

    $("leadForm").reset();

    $("leadId").value = lead?.id || "";
    $("modalTitle").textContent = lead ? "Edit Lead" : "Add New Lead";

    $("businessName").value = lead?.business || "";
    $("contactName").value = lead?.contact || "";
    $("phone").value = lead?.phone || "";
    $("email").value = lead?.email || "";
    setSelectValue("category", lead?.category || "");
    $("city").value = lead?.city || "";
    $("state").value = lead?.state || "";
    $("country").value = lead?.country || "USA";
    $("website").value = lead?.website || "";
    setSelectValue("source", lead?.source || "Cold Calling");
    $("assignedAgent").value = lead?.agentId || "";
    setSelectValue("leadStatus", lead?.status || "New");
    $("priority").value = lead?.priority || "Medium";
    for (const [id, key] of Object.entries(OFFER_FIELDS)) {
      if (id === "offeredDevice") setSelectValue(id, lead?.[key] || "");
      else $(id).value = lead?.[key] ?? "";
    }
    $("notes").value = ""; // anything typed here is added as a new note

    // Follow-up only when adding (existing leads: from the lead's page)
    $("followupBlock").hidden = !!lead;
    $("createFollowup").checked = false;
    toggleFollowupFields();
    if (!lead && teamAgents.length === 1) $("assignedAgent").value = teamAgents[0].id;

    $("leadModal").hidden = false;
    $("businessName").focus();
  }

  function closeModal() {
    $("leadModal").hidden = true;
  }

  async function send(method, path, body) {
    try {
      return await api.request(method, path, { body });
    } catch (error) {
      if (error.code === "POSSIBLE_DUPLICATE") {
        const dup = error.details && error.details.duplicate;
        if (confirm(`Possible duplicate: ${dup ? dup.business : "existing lead"}. Save anyway?`)) {
          return api.request(method, path, { body: { ...body, allowDuplicate: true } });
        }
        return null;
      }
      throw error;
    }
  }

  async function saveLead(event) {
    event.preventDefault();

    const id = $("leadId").value;
    const business = $("businessName").value.trim();
    const phone = $("phone").value.trim();
    const agentId = $("assignedAgent").value;

    if (!$("remarks").value.trim()) {
      notify("Please add Agent Remarks.");
      return;
    }

    if (!business || !phone || !agentId) {
      notify("Please complete all required fields.");
      return;
    }

    if (!teamAgents.some(item => item.id === agentId)) {
      notify("Please select an agent from your assigned team.");
      return;
    }

    const status = $("leadStatus").value;
    const offer = {};
    for (const [id, key] of Object.entries(OFFER_FIELDS)) offer[key] = $(id).value.trim();
    if (offer.offeredDevice === "Other") {
      offer.offeredDevice = "";
      if (!/other device/i.test(offer.offeredDetails)) {
        offer.offeredDetails = ["Other device", offer.offeredDetails].filter(Boolean).join(" — ");
      }
    }
    const body = {
      ...offer,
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
      agentId,
      status: TO_BACKEND[status] || status,
      priority: $("priority").value
    };
    const note = $("notes").value.trim();

    try {
      let saved;
      if (id) {
        saved = await send("PATCH", `/leads/${encodeURIComponent(id)}`, body);
        if (saved && note) await api.post(`/leads/${encodeURIComponent(id)}/notes`, { text: note });
      } else {
        saved = await send("POST", "/leads", { ...body, note: note || undefined });
      }
      if (!saved) return;

      const followupAt = $("followupAt").value;
      if (!id && $("createFollowup").checked && followupAt) {
        await api.post(`/leads/${encodeURIComponent(saved.data.id)}/followups`, {
          at: new Date(followupAt).toISOString(),
          note: $("followupNote").value.trim()
        });
      }

      closeModal();
      await reload();
      notify(id ? "Lead updated successfully." : "Lead added successfully.");
    } catch (error) {
      notify(api.errorMessage(error));
    }
  }

  async function handleTableAction(event) {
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

      try {
        await api.del(`/leads/${encodeURIComponent(lead.id)}`);
        teamLeads = teamLeads.filter(item => item.id !== lead.id);
        render();
        notify("Lead deleted successfully.");
      } catch (error) {
        notify(api.errorMessage(error));
      }
      return;
    }

    const convertButton = event.target.closest("[data-convert]");
    if (convertButton) {
      const lead = teamLeads.find(item => item.id === convertButton.dataset.convert);
      if (!lead) return;

      if (!confirm(`Convert ${lead.business} into a merchant? The lead will be marked as Converted.`)) return;

      convertButton.disabled = true;
      try {
        const merchant = (await api.post("/merchants", { leadId: lead.id })).data;
        if (lead.status !== "Closed Won") {
          try {
            await api.patch(`/leads/${encodeURIComponent(lead.id)}`, { status: "Closed Won" });
          } catch { /* merchant is created; status can be changed later */ }
        }
        await reload();
        notify(`Merchant ${merchant.code} created from ${lead.business}.`);
      } catch (error) {
        convertButton.disabled = false;
        notify(api.errorMessage(error));
      }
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
    const query = $("searchInput").value.trim().toLowerCase();
    const status = $("statusFilter").value;
    const priority = $("priorityFilter").value;
    const agent = $("agentFilter").value;

    const filtered = teamLeads.filter(lead => {
      const haystack = [
        lead.code,
        lead.business,
        lead.contact,
        lead.phone,
        lead.email,
        lead.city,
        lead.state
      ].join(" ").toLowerCase();

      return (
        (!query || haystack.includes(query)) &&
        (!status || label(lead.status) === status) &&
        (!priority || lead.priority === priority) &&
        (!agent || lead.agentId === agent)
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
        <td>${escapeHTML(lead.agent || "Unassigned")}</td>

        <td>
          <span class="status-pill status-${slug(label(lead.status))}">
            ${escapeHTML(label(lead.status))}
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
            ${lead.merchantId
              ? `<a class="icon-btn" href="merchant-details.html?id=${encodeURIComponent(lead.merchantId)}" title="Open the merchant created from this lead">Merchant</a>`
              : api.can("merchants", "create")
                ? `<button class="icon-btn" data-convert="${escapeHTML(lead.id)}" title="Convert to Merchant">Convert</button>`
                : ""}
            ${api.can("leads", "edit") ? `<button class="icon-btn" data-edit="${escapeHTML(lead.id)}">
              Edit
            </button>` : ""}
            ${api.can("leads", "delete") ? `<button class="icon-btn" data-delete="${escapeHTML(lead.id)}">
              Delete
            </button>` : ""}
          </div>
        </td>
      </tr>
    `).join("");
  }

  async function exportCSV() {
    if (!teamLeads.length) {
      notify("No team leads available to export.");
      return;
    }
    try {
      await api.download("/leads/export", null, "pinnapay-manager-team-leads.csv");
      notify("Team leads exported.");
    } catch (error) {
      notify(api.errorMessage(error));
    }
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
    event.target.value = "";

    if (rows.length < 2) {
      notify("CSV has no lead rows.");
      return;
    }

    const headers = rows[0].map(header =>
      header.trim().toLowerCase().replace(/[\s/_-]+/g, "")
    );

    const get = (row, ...names) => {
      const index = headers.findIndex(header => names.includes(header));
      return index >= 0 ? String(row[index] || "").trim() : "";
    };

    const leads = [];
    rows.slice(1).forEach(row => {
      const business = get(row, "business", "businessname", "company");
      const phone = get(row, "phone", "phonenumber");
      if (!business || !phone) return;

      // only rows assigned to one of this manager's agents
      const agentName = get(row, "agent", "assignedagent", "assignee").toLowerCase();
      const agent = teamAgents.find(a => a.name.toLowerCase() === agentName);
      if (!agent) return;

      const statusValue = get(row, "status", "leadstatus");
      const priorityValue = get(row, "priority");

      leads.push({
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
        agentId: agent.id,
        status: TO_BACKEND[statusValue] || statusValue || "New",
        priority: ["High", "Medium", "Low"].includes(priorityValue) ? priorityValue : "Medium",
        note: get(row, "notes")
      });
    });

    if (!leads.length) {
      notify("No rows assigned to your team agents.");
      return;
    }

    try {
      const result = await api.post("/leads/import", { rows: leads, skipDuplicates: true });
      await reload();
      notify(`${result.created} team lead(s) imported.`);
    } catch (error) {
      notify(api.errorMessage(error));
    }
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
