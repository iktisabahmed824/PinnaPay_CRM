
/* PINNAPAY CRM - MERCHANTS MODULE */

(() => {
  "use strict";

  const STORAGE_KEY = "pinnapay_merchants_v1";
  const $ = id => document.getElementById(id);

  const statuses = ["Active", "Pending", "Inactive", "Suspended", "Closed"];

  const sampleMerchants = [
    {
      id: "m001",
      business: "Sunrise Cafe",
      owner: "Michael Brown",
      phone: "+1 415 555 0134",
      email: "michael@sunrisecafe.com",
      category: "Cafe",
      provider: "Square",
      processor: "First Data",
      rate: "2.6%",
      volume: "25000",
      ticket: "35",
      agent: "Ali Shah",
      status: "Active",
      address: "San Jose, CA, USA",
      created: "2026-11-20"
    },
    {
      id: "m002",
      business: "Market Basket Mini Mart",
      owner: "Sarah Wilson",
      phone: "+1 415 555 0188",
      email: "sarah@marketbasket.com",
      category: "Mini Mart",
      provider: "Clover",
      processor: "Fiserv",
      rate: "2.5%",
      volume: "42000",
      ticket: "22",
      agent: "Muzammil",
      status: "Pending",
      address: "San Francisco, CA, USA",
      created: "2026-11-19"
    },
    {
      id: "m003",
      business: "Oak & Stone Restaurant",
      owner: "David Miller",
      phone: "+1 408 555 0112",
      email: "david@oakstone.com",
      category: "Restaurant",
      provider: "Toast",
      processor: "Toast",
      rate: "2.9%",
      volume: "58000",
      ticket: "65",
      agent: "Saad Ahmed",
      status: "Active",
      address: "San Jose, CA, USA",
      created: "2026-11-18"
    },
    {
      id: "m004",
      business: "Corner Stop",
      owner: "Jessica Lee",
      phone: "+1 916 555 0199",
      email: "jessica@cornerstop.com",
      category: "Convenience Store",
      provider: "Ingenico",
      processor: "Worldpay",
      rate: "2.7%",
      volume: "18000",
      ticket: "18",
      agent: "Unassigned",
      status: "Inactive",
      address: "Sacramento, CA, USA",
      created: "2026-11-17"
    }
  ];

  let merchants = loadMerchants();
  let toastTimer;
  let editingMerchantId = null;

  
    function loadMerchants() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);

        if (saved !== null) {
            return JSON.parse(saved);
        }

    // Save sample merchants on first visit
        localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(sampleMerchants)
    );

    return sampleMerchants;
    } 
        catch (error) {
        console.error("Merchant loading error:", error);
        return sampleMerchants;
  }
}
  function saveMerchants() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merchants));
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

  function notify(message) {
    const toast = $("merchantToast");
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 2600);
  }

  function statusClass(status) {
    return "status-" + status.toLowerCase().replace(/\s+/g, "-");
  }

  function render() {
    const query = $("merchantSearch").value.trim().toLowerCase();
    const status = $("merchantStatusFilter").value;
    const category = $("merchantCategoryFilter").value;

    const filtered = merchants.filter(merchant => {
      const searchable = [
        merchant.business,
        merchant.owner,
        merchant.phone,
        merchant.email,
        merchant.agent,
        merchant.provider
      ].join(" ").toLowerCase();

      return (
        (!query || searchable.includes(query)) &&
        (!status || merchant.status === status) &&
        (!category || merchant.category === category)
      );
    });

    $("totalMerchants").textContent = merchants.length;

    $("activeMerchants").textContent =
      merchants.filter(m => m.status === "Active").length;

    $("pendingMerchants").textContent =
      merchants.filter(m => m.status === "Pending").length;

    $("inactiveMerchants").textContent =
      merchants.filter(m =>
        ["Inactive", "Suspended", "Closed"].includes(m.status)
      ).length;

    $("merchantResultCount").textContent =
      `${filtered.length} records`;

    $("merchantFooterCount").textContent =
      `Showing ${filtered.length} of ${merchants.length} merchants`;

    $("merchantEmptyState").hidden = filtered.length !== 0;

    $("merchantsTableBody").innerHTML = filtered.map(merchant => `
      <tr>
        <td>
          <div class="merchant-business">
            <div class="merchant-avatar">
              ${escapeHTML((merchant.business || "?").charAt(0).toUpperCase())}
            </div>
            <div>
              <strong>
                <a class="merchant-detail-link"
                href="merchant-details.html?id=${encodeURIComponent(merchant.id)}">
                ${escapeHTML(merchant.business)}
                </a>
              </strong>>
              <small>${escapeHTML(merchant.address || "Address not added")}</small>
            </div>
          </div>
        </td>
        <td>${escapeHTML(merchant.owner)}</td>
        <td>${escapeHTML(merchant.phone)}</td>
        <td>${escapeHTML(merchant.category)}</td>
        <td>${escapeHTML(merchant.provider || "Not specified")}</td>
        <td>${escapeHTML(merchant.agent || "Unassigned")}</td>
        <td>
          <span class="merchant-status ${statusClass(merchant.status)}">
            ${escapeHTML(merchant.status)}
          </span>
        </td>
        <td>
          <div class="merchant-actions">
            <button class="merchant-action-btn" data-edit="${escapeHTML(merchant.id)}">Edit</button>
            <button class="merchant-action-btn delete" data-delete="${escapeHTML(merchant.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join("");
  }

  // OPEN ADD / EDIT MODAL
  function openModal(merchant = null) {
    const overlay = $("merchantModalOverlay");
    const form = $("merchantForm");

    form.reset();

    editingMerchantId = merchant ? merchant.id : null;

    $("merchantModalTitle").textContent =
      merchant ? "Edit Merchant" : "Add New Merchant";

    $("merchantSaveButton").textContent =
      merchant ? "Save Changes" : "Add Merchant";

    if (merchant) {
      $("merchantBusiness").value = merchant.business || "";
      $("merchantOwner").value = merchant.owner || "";
      $("merchantPhone").value = merchant.phone || "";
      $("merchantEmail").value = merchant.email || "";
      $("merchantCategory").value = merchant.category || "";
      $("merchantProvider").value = merchant.provider || "";
      $("merchantProcessor").value = merchant.processor || "";
      $("merchantRate").value = merchant.rate || "";
      $("merchantVolume").value = merchant.volume || "";
      $("merchantTicket").value = merchant.ticket || "";
      $("merchantAgent").value = merchant.agent || "";
      $("merchantStatus").value = merchant.status || "Pending";
      $("merchantAddress").value = merchant.address || "";
    }

    overlay.hidden = false;
  }

  // CLOSE MODAL
  function closeMerchantModal() {
    $("merchantModalOverlay").hidden = true;
    $("merchantForm").reset();
    editingMerchantId = null;
  }

  // SAVE ADD / EDIT FORM
  function saveMerchant(event) {
    event.preventDefault();

    const formData = new FormData($("merchantForm"));
    const data = Object.fromEntries(formData.entries());

    const duplicate = merchants.find(m =>
      m.phone.trim().toLowerCase() === data.phone.trim().toLowerCase() &&
      m.id !== editingMerchantId
    );

    if (duplicate) {
      notify("A merchant with this phone number already exists.");
      return;
    }

    if (editingMerchantId) {
      merchants = merchants.map(m =>
        m.id === editingMerchantId
          ? { ...m, ...data, updated: new Date().toISOString() }
          : m
      );

      notify("Merchant updated successfully.");
    } else {
      merchants.unshift({
        id: "m" + Date.now(),
        ...data,
        created: new Date().toISOString().slice(0, 10)
      });

      notify("Merchant added successfully.");
    }

    saveMerchants();
    render();
    closeMerchantModal();
  }

  // TABLE EDIT / DELETE ACTIONS
  function handleTableActions(event) {
    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");

    if (editButton) {
      const merchant = merchants.find(
        m => m.id === editButton.dataset.edit
      );

      if (merchant) openModal(merchant);
    }

    if (deleteButton) {
      const merchant = merchants.find(
        m => m.id === deleteButton.dataset.delete
      );

      if (
        merchant &&
        confirm(`Delete ${merchant.business}? This cannot be undone in this demo.`)
      ) {
        merchants = merchants.filter(m => m.id !== merchant.id);

        saveMerchants();
        render();
        notify("Merchant deleted.");
      }
    }
  }

  // INITIALIZE PAGE EVENTS
  function init() {

    // Add Merchant button
    $("addMerchantButton").addEventListener("click", () => {
      openModal();
    });

    // Table actions
    $("merchantsTableBody").addEventListener("click", handleTableActions);

    // Search and filters
    $("merchantSearch").addEventListener("input", render);
    $("merchantStatusFilter").addEventListener("change", render);
    $("merchantCategoryFilter").addEventListener("change", render);

    // Clear filters
    $("clearMerchantFilters").addEventListener("click", () => {
      $("merchantSearch").value = "";
      $("merchantStatusFilter").value = "";
      $("merchantCategoryFilter").value = "";

      render();
    });

    // CROSS BUTTON - NOW REGISTERED ON PAGE LOAD
    $("closeMerchantModal").addEventListener("click", closeMerchantModal);

    // CANCEL BUTTON - NOW REGISTERED ON PAGE LOAD
    $("cancelMerchantModal").addEventListener("click", closeMerchantModal);

    // Close by clicking outside modal
    $("merchantModalOverlay").addEventListener("click", event => {
      if (event.target === $("merchantModalOverlay")) {
        closeMerchantModal();
      }
    });

    // Close modal with Escape key
    document.addEventListener("keydown", event => {
      if (
        event.key === "Escape" &&
        !$("merchantModalOverlay").hidden
      ) {
        closeMerchantModal();
      }
    });

    // Form submit
    $("merchantForm").addEventListener("submit", saveMerchant);

    // Logout
    const logoutButton = $("logoutButton");

    if (logoutButton) {
      logoutButton.addEventListener("click", () => {
        localStorage.removeItem("pinnapay_demo_session");
        window.location.href = "../login.html";
      });
    }

    render();
    const editId = new URLSearchParams(window.location.search).get("edit");

if (editId) {
  const merchantToEdit = merchants.find(m => m.id === editId);

  if (merchantToEdit) {
    openModal(merchantToEdit);
  }
}
  }

  document.addEventListener("DOMContentLoaded", init);

})();
