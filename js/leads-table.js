
/* PinnaPay Leads - table, search, filters and row actions */

window.PinnaPayLeadsTable = (() => {

  function init(state) {
    const { $ } = state;
    const tableBody = $("leadsTableBody");

    tableBody.addEventListener("click", async event => {

      const editButton = event.target.closest("[data-edit]");
      const deleteButton = event.target.closest("[data-delete]");

      if (editButton) {
        const lead = state.leads.find(
          item => item.id === editButton.dataset.edit
        );

        if (lead) {
          window.PinnaPayLeadsForm.openModal(lead);
        }
      }

      if (deleteButton) {
        const lead = state.leads.find(
          item => item.id === deleteButton.dataset.delete
        );

        if (lead && confirm(
          `Delete ${lead.business}? This cannot be undone.`
        )) {
          try {
            await state.api.del(`/leads/${encodeURIComponent(lead.id)}`);
            state.leads = state.leads.filter(item => item.id !== lead.id);
            render(state);
            state.notify("Lead deleted.");
          } catch (error) {
            state.notify(state.api.errorMessage(error));
          }
        }
      }
    });

    ["searchInput", "statusFilter", "priorityFilter", "agentFilter"]
      .forEach(id => {
        $(id)?.addEventListener(
          id === "searchInput" ? "input" : "change",
          () => render(state)
        );
      });

    $("clearFilters")?.addEventListener("click", () => {
      $("searchInput").value = "";
      $("statusFilter").value = "";
      $("priorityFilter").value = "";
      $("agentFilter").value = "";

      render(state);
    });
  }

  function render(state) {
    const { $, leads, escapeHTML, slug } = state;

    const query = ($("searchInput")?.value || "").trim().toLowerCase();
    const status = $("statusFilter")?.value || "";
    const priority = $("priorityFilter")?.value || "";
    const agent = $("agentFilter")?.value || "";

    const filtered = leads.filter(lead => {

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
        (!status || lead.status === status) &&
        (!priority || lead.priority === priority) &&
        (!agent || (
          agent === "unassigned"
            ? !lead.agentId
            : lead.agentId === agent
        ))
      );
    });

    $("totalCount").textContent = leads.length;

    $("newCount").textContent = leads.filter(
      lead => lead.status === "New"
    ).length;

    $("followCount").textContent = leads.filter(
      lead => lead.status === "Follow-up"
    ).length;

    $("interestedCount").textContent = leads.filter(
      lead => ["Interested", "Negotiation"].includes(lead.status)
    ).length;

    $("resultCount").textContent = `${filtered.length} records`;

    $("footerCount").textContent =
      `Showing ${filtered.length} of ${leads.length} leads`;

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
                  ${escapeHTML(lead.business)}
                </a>
              </b>

              <small>
                ${escapeHTML(lead.contact || "No contact name")}
                ·
                ${escapeHTML(
                  [lead.city, lead.state].filter(Boolean).join(", ")
                )}
              </small>
            </div>
          </div>
        </td>

        <td>${escapeHTML(lead.phone)}</td>
        <td>${escapeHTML(lead.source)}</td>
        <td>${escapeHTML(lead.agent || "Unassigned")}</td>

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
            <button
              class="icon-btn"
              data-edit="${escapeHTML(lead.id)}"
              title="Edit lead"
            >
              Edit
            </button>

            <button
              class="icon-btn"
              data-delete="${escapeHTML(lead.id)}"
              title="Delete lead"
            >
              ×
            </button>
          </div>
        </td>
      </tr>
    `).join("");
  }

  return { init, render };

})();
