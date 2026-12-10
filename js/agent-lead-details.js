/* AGENT LEAD-DETAILS — agent copy of js/manager-lead-details.js (pages/agent/lead-details.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */

(() => {
  "use strict";

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  // This page labels two statuses differently from the backend.
  const TO_PAGE = { "Closed Won": "Converted", "Closed Lost": "Lost" };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? esc(value)
      : date.toLocaleString();
  }

  function field(label, value) {
    return `
      <div class="detail-field">
        <small>${esc(label)}</small>
        <strong>${esc(value || "—")}</strong>
      </div>
    `;
  }

  async function init() {
    const session = api.getSession();

    if (!session) return; // api.js redirects to login
    if (!["manager", "agent"].includes(String(session.role || "").toLowerCase())) {
      location.href = "../login.html";
      return;
    }

    const leadId = new URLSearchParams(location.search).get("id");

    // The backend only returns leads of the manager and their team.
    let lead = null;
    try {
      lead = (await api.get(`/leads/${encodeURIComponent(leadId || "")}`)).data;
    } catch {
      lead = null;
    }

    const container = $("detailsContent");

    if (!lead) {
      container.innerHTML = `
        <section class="details-card">
          <h2>Lead not found</h2>
          <p>This lead does not exist or is not assigned to your team.</p>
          <a href="leads.html" class="btn-primary">Back to Leads</a>
        </section>
      `;
      return;
    }

    document.title = `${lead.business || "Lead Details"} | PinnaPay`;

    const status = TO_PAGE[lead.status] || lead.status || "New";
    const has = value => value !== null && value !== undefined && value !== "";
    const money = value => (has(value) ? `$${value}` : "");
    const percent = value => (has(value) ? `${value}%` : "");
    const followupText = item => {
      const list = Array.isArray(item.followups) ? item.followups : [];
      if (!list.length) return "No follow-up scheduled.";
      return list
        .map(f => `${formatDate(f.at)} — ${f.note || "Follow-up"}${f.done ? " (done)" : ""}`)
        .join(String.fromCharCode(10));
    };
    const priority = lead.priority || "Medium";

    container.innerHTML = `
      <section class="details-card">
        <div class="details-section-heading">
          <div>
            <span class="details-eyebrow">LEAD PROFILE</span>
            <h2>${esc(lead.business || "Unnamed Business")}</h2>
            <p>Lead ID: ${esc(lead.code || lead.id)}</p>
          </div>
          <div class="details-badges">
            <span class="status-pill">${esc(status)}</span>
            <span class="priority-pill">${esc(priority)} Priority</span>
          </div>
        </div>
      </section>

      <section class="details-card">
        <h3>Business Information</h3>
        <div class="details-grid">
          ${field("Business Name", lead.business)}
          ${field("Category", lead.category)}
          ${field("Website", lead.website)}
          ${field("Address", lead.address)}
          ${field("City", lead.city)}
          ${field("State", lead.state)}
          ${field("Country", lead.country)}
        </div>
      </section>

      <section class="details-card">
        <h3>Contact Information</h3>
        <div class="details-grid">
          ${field("Contact Name", lead.contact)}
          ${field("Phone", lead.phone)}
          ${field("Email", lead.email)}
        </div>
      </section>

      <section class="details-card">
        <h3>Lead Management</h3>
        <div class="details-grid">
          ${field("Assigned Agent", lead.agent)}
          ${field("Lead Source", lead.source)}
          ${field("Status", status)}
          ${field("Priority", priority)}
          ${field("Created Date", formatDate(lead.created))}
          ${field("Last Updated", formatDate(lead.updated))}
        </div>
      </section>

      <section class="details-card">
        <h3>Offered Deal / POS Offer</h3>
        <div class="details-grid">
          ${field("POS Device", lead.offeredDevice)}
          ${field("Device Quantity", lead.offeredQuantity)}
          ${field("Monthly Lease", money(lead.offeredLease))}
          ${field("Credit Card Rate", percent(lead.offeredRate))}
          ${field("Debit Card Rate", percent(lead.offeredTransactionFee))}
          ${field("Surcharge / Other Fee", lead.offeredSurcharge)}
          ${field("Current Transaction Fee", money(lead.currentTransactionFee))}
          ${field("Monthly Processing Volume", money(lead.monthlyVolume))}
          ${field("Current POS Provider", lead.currentProvider)}
          ${field("Free Trial / Promotion", lead.offeredPromotion)}
          ${field("Offer Details", lead.offeredDetails)}
        </div>
      </section>

      <section class="details-card">
        <h3>Agent Remarks</h3>
        <p class="details-notes">${esc(lead.remarks || "No remarks recorded.")}</p>
      </section>

      <section class="details-card">
        <h3>Follow-ups</h3>
        <p class="details-notes">${esc(followupText(lead))}</p>
      </section>

      <section class="details-card">
        <h3>Notes</h3>
        <p class="details-notes">${esc(
          Array.isArray(lead.notes) && lead.notes.length
            ? lead.notes.map(note => note.text || "").join("\n")
            : "No notes available."
        )}</p>
      </section>

      <div class="details-bottom-actions">
        <a href="leads.html" class="btn-secondary">Back to Leads</a>
      </div>
    `;

    const style = document.createElement("style");
    style.textContent = `
      #detailsContent {
        display: grid;
        gap: 18px;
        max-width: 1100px;
        margin: 25px auto;
      }

      .details-card {
        background: #fff;
        border: 1px solid #e9ecf1;
        border-radius: 13px;
        padding: 24px;
      }

      .details-section-heading {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 15px;
        flex-wrap: wrap;
      }

      .details-eyebrow {
        color: #fe5a01;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 1px;
      }

      .details-card h2 {
        color: #14213d;
        margin: 8px 0;
      }

      .details-card h3 {
        color: #14213d;
        margin: 0 0 20px;
      }

      .details-card p {
        color: #7b8494;
        font-size: 13px;
      }

      .details-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 20px;
      }

      .detail-field small {
        display: block;
        color: #8991a0;
        margin-bottom: 6px;
        font-size: 11px;
      }

      .detail-field strong {
        color: #14213d;
        font-size: 13px;
        overflow-wrap: anywhere;
      }

      .details-badges {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }

      .details-badges span {
        background: #fff3ec;
        color: #fe5a01;
        padding: 7px 11px;
        border-radius: 20px;
        font-size: 11px;
        font-weight: 700;
      }

      .details-notes {
        white-space: pre-wrap;
        line-height: 1.7;
      }

      .details-bottom-actions {
        display: flex;
        justify-content: flex-end;
      }

      .lead-detail-link {
        color: #14213d;
        text-decoration: none;
      }

      .lead-detail-link:hover {
        color: #fe5a01;
        text-decoration: underline;
      }

      @media(max-width: 600px) {
        .details-grid {
          grid-template-columns: 1fr;
        }
        .details-card {
          padding: 17px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
