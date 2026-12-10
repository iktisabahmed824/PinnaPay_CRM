/* AGENT LEAD-DETAILS — agent copy of js/manager-lead-details.js (pages/agent/lead-details.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */
/* MANAGER LEAD-DETAILS — pages/manager/lead-details.html.
   Same layout as the merchant details page: profile card + tabs.
   The backend only returns leads the user may see. */
(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  // Manager/agent pages label two statuses differently from the backend.
  const TO_PAGE = { "Closed Won": "Converted", "Closed Lost": "Lost" };
  const STAGES = ["New", "Contacted", "Interested", "Negotiation", "Application Submitted", "Closed Won"];

  let session = null;
  let lead = null;

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    })[char]);
  }

  const has = value => value !== null && value !== undefined && value !== "";
  const money = value => (has(value) ? "$" + Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 }) : "");
  const percent = value => (has(value) ? Number(value) + "%" : "");
  const when = value => {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
  };
  const slug = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const isAdmin = () => String(session?.role || "").toLowerCase() === "admin";
  const statusLabel = status => (isAdmin() ? status : TO_PAGE[status] || status) || "New";

  function notify(message) {
    const toast = $("merchantToast");
    if (!toast) return alert(message);
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function field(label, value, wide = false) {
    return `
      <div class="merchant-detail-field${wide ? " lead-field-wide" : ""}">
        <small>${esc(label)}</small>
        <strong>${esc(has(value) ? value : "—")}</strong>
      </div>`;
  }

  function message(title, text) {
    $("leadDetailContent").innerHTML = `
      <div class="lead-access-message">
        <h2>${esc(title)}</h2>
        <p>${esc(text)}</p>
        <a href="leads.html">← Back to Leads</a>
      </div>`;
  }

  function nextFollowup() {
    return (lead.followups || [])
      .filter(f => !f.done)
      .sort((a, b) => new Date(a.at) - new Date(b.at))[0];
  }

  function actionsHTML() {
    const buttons = [`<a href="leads.html" class="back-merchant-btn">← Back</a>`];
    if (api.can("leads", "edit")) {
      buttons.push(`<a href="leads.html?edit=${encodeURIComponent(lead.id)}" class="back-merchant-btn">✎ Edit Lead</a>`);
    }
    if (lead.merchantId) {
      buttons.push(`<a href="merchant-details.html?id=${encodeURIComponent(lead.merchantId)}" class="edit-merchant-btn">▤ View Merchant</a>`);
    } else if (api.can("merchants", "create")) {
      buttons.push(`<button type="button" class="edit-merchant-btn" id="convertLeadButton">⇄ Convert to Merchant</button>`);
    }
    return buttons.join("");
  }

  function progressHTML() {
    if (lead.status === "Closed Lost") {
      return `<p class="lead-lost-note">This lead was marked as ${esc(statusLabel("Closed Lost"))}.</p>`;
    }
    const index = Math.max(0, STAGES.indexOf(lead.status));
    return `<div class="lead-progress">${STAGES.map((stage, i) => `
      <div class="lead-progress-step ${i < index ? "done" : i === index ? "current" : ""}">
        <span>${i < index ? "✓" : i + 1}</span>
        <small>${esc(statusLabel(stage))}</small>
      </div>`).join("")}</div>`;
  }

  function render() {
    const status = statusLabel(lead.status);
    const priority = lead.priority || "Medium";
    const next = nextFollowup();
    const canEdit = api.can("leads", "edit");
    const place = [lead.city, lead.state].filter(Boolean).join(", ");

    document.title = `${lead.business || "Lead Details"} | PinnaPay CRM`;

    $("leadDetailContent").innerHTML = `
      <div class="merchant-detail-heading">
        <div>
          <div class="eyebrow">LEAD PROFILE</div>
          <h1>Lead Details</h1>
          <p>Lead ID: #${esc(lead.code || lead.id)}</p>
        </div>
        <div class="merchant-detail-actions">${actionsHTML()}</div>
      </div>

      <div class="merchant-profile-card">
        <div class="merchant-profile-avatar">${esc((lead.business || "?").charAt(0).toUpperCase())}</div>
        <div class="merchant-profile-info">
          <h2>${esc(lead.business || "Unnamed Business")}</h2>
          <p>${esc(lead.category || "Business")} · ${esc(place || "Location not added")}</p>
          <div class="lead-pill-row">
            <span class="lead-pill lead-status-${slug(lead.status)}">${esc(status)}</span>
            <span class="lead-pill lead-priority-${slug(priority)}">${esc(priority)} Priority</span>
          </div>
        </div>
        <div class="lead-profile-contact">
          <span>☎ <b>${esc(lead.phone || "—")}</b></span>
          <span>✉ <b>${esc(lead.email || "—")}</b></span>
          <span>♙ <b>${esc(lead.agent || "Unassigned")}</b></span>
        </div>
      </div>

      <div class="merchant-detail-tabs">
        <button class="merchant-detail-tab active" data-tab="overview">Overview</button>
        <button class="merchant-detail-tab" data-tab="offer">Offered Deal</button>
        <button class="merchant-detail-tab" data-tab="followups">Follow-Ups</button>
        <button class="merchant-detail-tab" data-tab="notes">Notes</button>
        <button class="merchant-detail-tab" data-tab="activity">Activity</button>
      </div>

      <div class="merchant-tab-panel active" id="tab-overview">
        <div class="merchant-detail-grid">
          <section class="merchant-detail-card">
            <h2>Business &amp; Contact Information</h2>
            <div class="merchant-detail-fields">
              ${field("Business Name", lead.business)}
              ${field("Owner / Contact", lead.contact)}
              ${field("Phone Number", lead.phone)}
              ${field("Email Address", lead.email)}
              ${field("Business Category", lead.category)}
              ${field("Website", lead.website)}
              ${field("City", lead.city)}
              ${field("State", lead.state)}
              ${field("Country", lead.country)}
            </div>
          </section>

          <section class="merchant-detail-card">
            <h2>Lead Management</h2>
            <div class="merchant-detail-fields">
              ${field("Assigned Agent", lead.agent || "Unassigned")}
              ${field("Lead Source", lead.source)}
              ${field("Status", status)}
              ${field("Priority", priority)}
              ${field("Next Follow-Up", next ? when(next.at) : "Not scheduled")}
              ${field("Converted Merchant", lead.merchantId ? "Yes" : "Not yet")}
              ${field("Created At", when(lead.created))}
              ${field("Last Updated", when(lead.updated))}
            </div>
          </section>
        </div>

        <section class="merchant-detail-card lead-progress-card">
          <h2>Lead Progress</h2>
          ${progressHTML()}
        </section>
      </div>

      <div class="merchant-tab-panel" id="tab-offer">
        <div class="merchant-detail-grid">
          <section class="merchant-detail-card">
            <h2>Offered Deal / POS Offer</h2>
            <div class="merchant-detail-fields">
              ${field("POS Device", lead.offeredDevice)}
              ${field("Device Quantity", lead.offeredQuantity)}
              ${field("Monthly Lease", money(lead.offeredLease))}
              ${field("Credit Card Rate", percent(lead.offeredRate))}
              ${field("Debit Card Rate", percent(lead.offeredTransactionFee))}
              ${field("Surcharge / Other Fee", lead.offeredSurcharge)}
              ${field("Free Trial / Promotion", lead.offeredPromotion)}
              ${field("Offer Details", lead.offeredDetails, true)}
            </div>
          </section>

          <section class="merchant-detail-card">
            <h2>Current Processing</h2>
            <div class="merchant-detail-fields">
              ${field("Current POS Provider", lead.currentProvider)}
              ${field("Current Transaction Fee", money(lead.currentTransactionFee))}
              ${field("Monthly Processing Volume", money(lead.monthlyVolume))}
            </div>
            <div class="lead-remarks">
              <small>Agent Remarks</small>
              <p>${esc(lead.remarks || "No remarks recorded.")}</p>
            </div>
          </section>
        </div>
      </div>

      <div class="merchant-tab-panel" id="tab-followups">
        <section class="merchant-detail-card">
          <h2>Follow-Up Schedule</h2>
          ${canEdit ? `
          <form id="leadFollowupForm" class="lead-inline-form">
            <div class="merchant-form-field">
              <label>Date &amp; Time</label>
              <input type="datetime-local" id="leadFollowupAt" required>
            </div>
            <div class="merchant-form-field">
              <label>Note</label>
              <input id="leadFollowupNote" maxlength="1000" placeholder="Call to discuss pricing">
            </div>
            <button class="merchant-save-btn" type="submit">Save Follow-Up</button>
          </form>` : ""}
          <div id="leadFollowupsList"></div>
        </section>
      </div>

      <div class="merchant-tab-panel" id="tab-notes">
        <section class="merchant-detail-card">
          <h2>Notes &amp; Conversation History</h2>
          ${canEdit ? `
          <form id="leadNoteForm">
            <div class="merchant-form-field">
              <textarea id="leadNoteInput" maxlength="4000" placeholder="Add a note about this lead..." required></textarea>
            </div>
            <button class="merchant-save-btn" type="submit">Add Note</button>
          </form>` : ""}
          <div id="leadNotesList"></div>
        </section>
      </div>

      <div class="merchant-tab-panel" id="tab-activity">
        <section class="merchant-detail-card">
          <h2>Activity History</h2>
          <div id="leadActivityList"></div>
        </section>
      </div>
    `;

    renderLists();
  }

  function renderLists() {
    const empty = text => `<p class="merchant-detail-empty">${esc(text)}</p>`;

    $("leadFollowupsList").innerHTML = (lead.followups || []).length
      ? lead.followups.slice()
          .sort((a, b) => new Date(a.at) - new Date(b.at))
          .map(f => `
            <div class="detail-note lead-followup ${f.done ? "is-done" : ""}">
              <div>
                <b>${esc(when(f.at))}</b>
                <span class="lead-followup-state">${f.done ? "Completed" : "Pending"}</span>
                <p>${esc(f.note || "No note")}</p>
                <small>${f.by ? "Added by " + esc(f.by) : ""}</small>
              </div>
              ${!f.done && api.can("leads", "edit")
                ? `<button type="button" class="back-merchant-btn lead-small-btn" data-complete="${esc(f.id)}">✓ Mark complete</button>`
                : ""}
            </div>`).join("")
      : empty("No follow-ups scheduled.");

    $("leadNotesList").innerHTML = (lead.notes || []).length
      ? lead.notes.map(note => `
          <div class="detail-note">
            <p>${esc(note.text || "")}</p>
            <small>${esc(when(note.at))}${note.by ? " · " + esc(note.by) : ""}</small>
          </div>`).join("")
      : empty("No notes added yet.");

    $("leadActivityList").innerHTML = (lead.activity || []).length
      ? lead.activity.map(item => `
          <div class="detail-note">
            <p>${esc(item.text || "")}</p>
            <small>${esc(when(item.at))}${item.by ? " · " + esc(item.by) : ""}</small>
          </div>`).join("")
      : empty("No activity recorded yet.");
  }

  async function reload(tab) {
    lead = (await api.get(`/leads/${encodeURIComponent(lead.id)}`)).data;
    render();
    if (tab) showTab(tab);
  }

  function showTab(name) {
    document.querySelectorAll(".merchant-detail-tab").forEach(tab =>
      tab.classList.toggle("active", tab.dataset.tab === name));
    document.querySelectorAll(".merchant-tab-panel").forEach(panel =>
      panel.classList.toggle("active", panel.id === "tab-" + name));
  }

  async function convert(button) {
    if (!confirm(`Convert ${lead.business} into a merchant? The lead will be marked as ${statusLabel("Closed Won")}.`)) return;
    button.disabled = true;
    try {
      const merchant = (await api.post("/merchants", { leadId: lead.id })).data;
      if (lead.status !== "Closed Won") {
        try {
          await api.patch(`/leads/${encodeURIComponent(lead.id)}`, { status: "Closed Won" });
        } catch { /* merchant is created; status can be changed later */ }
      }
      await reload();
      notify(`Merchant ${merchant.code} created from this lead.`);
    } catch (error) {
      button.disabled = false;
      notify(api.errorMessage(error));
    }
  }

  function bindEvents() {
    const content = $("leadDetailContent");

    content.addEventListener("click", async event => {
      const tab = event.target.closest(".merchant-detail-tab");
      if (tab) return showTab(tab.dataset.tab);

      const convertButton = event.target.closest("#convertLeadButton");
      if (convertButton) return convert(convertButton);

      const complete = event.target.closest("[data-complete]");
      if (complete) {
        complete.disabled = true;
        try {
          await api.patch(`/leads/${encodeURIComponent(lead.id)}/followups/${encodeURIComponent(complete.dataset.complete)}`, { done: true });
          await reload("followups");
          notify("Follow-up completed.");
        } catch (error) {
          complete.disabled = false;
          notify(api.errorMessage(error));
        }
      }
    });

    content.addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.target;
      try {
        if (form.id === "leadNoteForm") {
          const text = $("leadNoteInput").value.trim();
          if (!text) return;
          await api.post(`/leads/${encodeURIComponent(lead.id)}/notes`, { text });
          await reload("notes");
          notify("Note added.");
        } else if (form.id === "leadFollowupForm") {
          const at = $("leadFollowupAt").value;
          if (!at) return;
          await api.post(`/leads/${encodeURIComponent(lead.id)}/followups`, {
            at: new Date(at).toISOString(),
            note: $("leadFollowupNote").value.trim()
          });
          await reload("followups");
          notify("Follow-up scheduled.");
        }
      } catch (error) {
        notify(api.errorMessage(error));
      }
    });
  }

  function fillProfile() {
    const name = session.name || session.fullName || "";
    const initial = (name || session.role || "?").charAt(0).toUpperCase();
    if ($("sidebarUserName") && name) $("sidebarUserName").textContent = name;
    if ($("topProfileName") && name) $("topProfileName").textContent = name;
    if ($("sidebarAvatar")) $("sidebarAvatar").textContent = initial;
    if ($("topProfileAvatar")) $("topProfileAvatar").textContent = initial;
  }

  async function init() {
    session = api.getSession();
    if (!session) return; // api.js redirects to login
    fillProfile();
    bindEvents();

    if (!api.can("leads", "view")) {
      message("Access denied", "You do not have permission to view leads.");
      return;
    }

    const id = new URLSearchParams(location.search).get("id");
    try {
      lead = (await api.get(`/leads/${encodeURIComponent(id || "")}`)).data;
    } catch (error) {
      message("Lead not found", error.status === 404 || !id
        ? "This lead does not exist or is not available to you."
        : api.errorMessage(error));
      return;
    }
    render();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
