
(() => {
  "use strict";

  const LEADS_KEY = "pinnapay_leads_v1";
  const USERS_KEY = "pinnapay_users_v1";
  const SESSION_KEY = "pinnapay_demo_session";

  const $ = id => document.getElementById(id);

  function readJSON(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  }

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

  function init() {
    const session = readJSON(SESSION_KEY, null);
    const users = readJSON(USERS_KEY, []);
    const leads = readJSON(LEADS_KEY, []);

    if (!session || String(session.role || session.roleName).toLowerCase() !== "manager") {
      location.href = "../login.html";
      return;
    }

    const managerId = session.userId || session.id;
    const manager = users.find(user =>
      String(user.id) === String(managerId)
    ) || session;

    const assignedIds = (manager.assignedAgents || []).map(String);

    const assignedAgents = users.filter(user =>
      assignedIds.includes(String(user.id)) &&
      String(user.role || "").toLowerCase() === "agent"
    );

    const agentNames = assignedAgents.map(agent =>
      String(agent.name || agent.username || "").trim().toLowerCase()
    );

    const leadId = new URLSearchParams(location.search).get("id");

    const lead = leads.find(item =>
      String(item.id) === String(leadId)
    );

    const isTeamLead = lead && agentNames.includes(
      String(lead.agent || "").trim().toLowerCase()
    );

    const container = $("detailsContent");

    if (!lead || !isTeamLead) {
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

    const status = lead.status || "New";
    const priority = lead.priority || "Medium";

    container.innerHTML = `
      <section class="details-card">
        <div class="details-section-heading">
          <div>
            <span class="details-eyebrow">LEAD PROFILE</span>
            <h2>${esc(lead.business || "Unnamed Business")}</h2>
            <p>Lead ID: ${esc(lead.id)}</p>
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
        <h3>Notes</h3>
        <p class="details-notes">${esc(
          typeof lead.notes === "string"
            ? lead.notes
            : Array.isArray(lead.notes)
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
