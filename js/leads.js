
/* PinnaPay Leads - main controller and shared state */

document.addEventListener("DOMContentLoaded", () => {

  const STORAGE_KEY = "pinnapay_leads_v1";

  const sampleLeads = [
    {
      id: "L-1001",
      business: "Sunrise Cafe",
      contact: "Michael Brown",
      phone: "+1 415 555 0134",
      email: "michael@sunrisecafe.com",
      category: "Cafe",
      city: "San Jose",
      state: "CA",
      country: "USA",
      website: "",
      source: "Cold Calling",
      agent: "Ali Shah",
      status: "Interested",
      priority: "High",
      created: "2026-11-20",
      notes: "Interested in reviewing Clover Flex pricing."
    },
    {
      id: "L-1002",
      business: "Market Basket Mini Mart",
      contact: "Sarah Wilson",
      phone: "+1 415 555 0188",
      email: "sarah@marketbasket.com",
      category: "Mini Mart",
      city: "San Francisco",
      state: "CA",
      country: "USA",
      website: "",
      source: "Referral",
      agent: "Muzammil",
      status: "Follow-up",
      priority: "Medium",
      created: "2026-11-19",
      notes: "Call back Thursday afternoon."
    },
    {
      id: "L-1003",
      business: "Oak & Stone Restaurant",
      contact: "David Miller",
      phone: "+1 408 555 0112",
      email: "david@oakstone.com",
      category: "Restaurant",
      city: "Fremont",
      state: "CA",
      country: "USA",
      website: "",
      source: "Online Form",
      agent: "Saad Ahmed",
      status: "Contacted",
      priority: "High",
      created: "2026-11-18",
      notes: "Currently using another POS provider."
    },
    {
      id: "L-1004",
      business: "Corner Stop",
      contact: "Jessica Lee",
      phone: "+1 916 555 0199",
      email: "jessica@cornerstop.com",
      category: "Convenience Store",
      city: "Sacramento",
      state: "CA",
      country: "USA",
      website: "",
      source: "Trade Show",
      agent: "",
      status: "New",
      priority: "Low",
      created: "2026-11-17",
      notes: ""
    }
  ];

  const $ = id => document.getElementById(id);

  function loadLeads() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : sampleLeads;
    } catch {
      return sampleLeads;
    }
  }

  const state = {

    $,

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

    leads: loadLeads(),

    save() {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(this.leads)
      );
    },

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
      return String(value).replace(/[&<>"']/g, ch => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[ch]));
    },

    slug(value = "") {
      return value.toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    },

    log(lead, text) {
      lead.activity = lead.activity || [];
      lead.activity.unshift({
        text,
        at: new Date().toISOString()
      });
    },

    render() {
      if (window.PinnaPayLeadsTable?.render) {
        window.PinnaPayLeadsTable.render(this);
      }
    }

  };

  window.PinnaPayLeads = state;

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

  $("logoutButton")?.addEventListener("click", () => {

    localStorage.removeItem("pinnapay_demo_session");

    window.location.href = "../login.html";

  });

  /* Initial Table Render */

  if ($("leadsTableBody")) {
    state.render();
  }

  if ($("detailBusiness") && window.PinnaPayLeadDetails) {
    window.PinnaPayLeadDetails.init(state);
  }

  /* OPEN EDIT MODAL FROM LEAD DETAILS */

  const urlParams = new URLSearchParams(
    window.location.search
  );

  const editId = urlParams.get("edit");

  if (editId && $("leadsTableBody")) {

    const leadToEdit = state.leads.find(
      lead => lead.id === editId
    );

    if (leadToEdit) {

      window.PinnaPayLeadsForm.openModal(leadToEdit);

    } else {

      state.notify("Lead not found. It may have been deleted.");

    }

    /* Remove edit parameter after handling */

    urlParams.delete("edit");

    const remainingQuery = urlParams.toString();

    const cleanURL =
      window.location.pathname +
      (remainingQuery ? `?${remainingQuery}` : "") +
      window.location.hash;

    window.history.replaceState({}, "", cleanURL);

  }

});
