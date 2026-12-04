
/* PinnaPay Leads - main controller and shared state (data from the backend) */

document.addEventListener("DOMContentLoaded", () => {

  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  // Backend lead -> the shape the leads pages already use
  function toLead(row) {
    return {
      ...row,
      created: row.created ? String(row.created).slice(0, 10) : "",
      updated: row.updated || "",
      agent: row.agent || ""
    };
  }

  const state = {

    $,
    api,

    statuses: [
      "New",
      "Assigned",
      "Contacted",
      "Interested",
      "Follow-up",
      "Negotiation",
      "Application Submitted",
      "Closed Won",
      "Closed Lost",
      "Not Interested"
    ],

    leads: [],
    agents: [],

    toLead,

    // Loads every lead the signed-in user may see.
    async load() {
      const all = [];
      let page = 1;
      for (;;) {
        const res = await api.get("/leads", { page, pageSize: 200 });
        all.push(...res.data.map(toLead));
        if (all.length >= res.total || res.data.length === 0) break;
        page += 1;
      }
      this.leads = all;
      return all;
    },

    async reload() {
      try {
        await this.load();
      } catch (error) {
        this.notify(api.errorMessage(error));
      }
      this.render();
    },

    // Kept for older callers: the backend saves immediately.
    save() {},

    notify(message) {
      const toast = $("toast");

      if (!toast) return;

      toast.textContent = message;
      toast.classList.add("show");

      clearTimeout(this.notifyTimer);

      this.notifyTimer = setTimeout(() => {
        toast.classList.remove("show");
      }, 2500);
    },

    escapeHTML(value = "") {
      return String(value ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[ch]));
    },

    slug(value = "") {
      return String(value || "").toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    },

    // The backend writes the activity log itself.
    log() {},

    render() {
      if (window.PinnaPayLeadsTable?.render && $("leadsTableBody")) {
        window.PinnaPayLeadsTable.render(this);
      }
    }

  };

  window.PinnaPayLeads = state;

  /* Agent dropdowns: real managers/agents, value = user id */

  async function fillAgentSelects() {
    try {
      const users = await api.lookupUsers();
      state.agents = users.filter(u => u.role === "Agent" || u.role === "Manager");
    } catch {
      state.agents = [];
    }
    const options = state.agents
      .map(u => `<option value="${state.escapeHTML(u.id)}">${state.escapeHTML(u.name)}</option>`)
      .join("");

    const assigned = $("assignedAgent");
    if (assigned) {
      const first = assigned.querySelector("option");
      const label = first && first.value === "" ? first.textContent : "Unassigned";
      assigned.innerHTML = `<option value="">${state.escapeHTML(label)}</option>${options}`;
    }

    const filter = $("agentFilter");
    if (filter) {
      filter.innerHTML = `<option value="">All agents</option>${options}<option value="unassigned">Unassigned</option>`;
    }
  }

  /* Initialize existing modules */

  if (window.PinnaPayLeadsForm) {
    window.PinnaPayLeadsForm.init(state);
  }

  if ($("leadsTableBody")) {
    if (window.PinnaPayLeadsTable) {
      window.PinnaPayLeadsTable.init(state);
    }

    if (window.PinnaPayLeadsImportExport) {
      window.PinnaPayLeadsImportExport.init(state);
    }
  }

  /* Coming Soon Navigation */

  document.querySelectorAll("[data-soon]").forEach(link => {

    link.addEventListener("click", event => {
      event.preventDefault();

      state.notify(
        `${link.dataset.soon} module is coming next.`
      );
    });

  });

  /* Logout */

  $("logoutButton")?.addEventListener("click", () => api.logout());

  /* Load data */

  const agentsReady = fillAgentSelects();

  if ($("leadsTableBody")) {
    state.render();
    Promise.all([state.load(), agentsReady])
      .then(() => {
        state.render();
        openEditFromUrl();
      })
      .catch(error => state.notify(api.errorMessage(error)));
  }

  if ($("detailBusiness") && window.PinnaPayLeadDetails) {
    agentsReady.then(() => window.PinnaPayLeadDetails.init(state));
  }

  /* OPEN EDIT MODAL FROM LEAD DETAILS (leads.html?edit=<id>) */

  function openEditFromUrl() {
    const urlParams = new URLSearchParams(window.location.search);
    const editId = urlParams.get("edit");
    if (!editId) return;

    const leadToEdit = state.leads.find(lead => lead.id === editId);

    if (leadToEdit) {
      window.PinnaPayLeadsForm.openModal(leadToEdit);
    } else {
      state.notify("Lead not found. It may have been deleted.");
    }

    urlParams.delete("edit");
    const remainingQuery = urlParams.toString();
    const cleanURL =
      window.location.pathname +
      (remainingQuery ? `?${remainingQuery}` : "") +
      window.location.hash;
    window.history.replaceState({}, "", cleanURL);
  }

});
