
window.PinnaPayLeadsForm = (() => {

  let state, $;

  const modal = () => $("leadModal");

  const put = (id, value) => {
    const element = $(id);
    if (element) element.value = value ?? "";
  };

  function reset() {
    const form = $("leadForm");
    if (form) form.reset();

    put("leadId", "");
    put("country", "USA");

    const title = $("modalTitle");
    if (title) title.textContent = "Add New Lead";
  }

  function openModal(lead = null) {

    reset();

    if (lead) {

      put("leadId", lead.id);

      for (const [id, value] of Object.entries({
        businessName: lead.business,
        contactName: lead.contact,
        phone: lead.phone,
        email: lead.email,
        category: lead.category,
        city: lead.city,
        state: lead.state,
        country: lead.country || "USA",
        website: lead.website,
        source: lead.source,
        assignedAgent: lead.agent,
        leadStatus: lead.status,
        priority: lead.priority,
        offeredDevice: lead.offeredDevice,
        offeredQuantity: lead.offeredQuantity,
        offeredLease: lead.offeredLease,
        offeredRate: lead.offeredRate,
        offeredTransactionFee: lead.offeredTransactionFee,
        offeredSurcharge: lead.offeredSurcharge,

        currentTransactionFee: lead.currentTransactionFee,
        monthlyVolume: lead.monthlyVolume,
        currentProvider: lead.currentProvider,

        offeredPromotion: lead.offeredPromotion,
        offeredDetails: lead.offeredDetails,
        remarks: lead.remarks
      })) {
        put(id, value);
      }

      put(
        "notes",
        Array.isArray(lead.notes)
          ? lead.notes.map(n => typeof n === "string" ? n : n.text || "").join("\n")
          : lead.notes || ""
      );

      const title = $("modalTitle");
      if (title) title.textContent = "Edit Lead";
    }

    if (modal()) modal().hidden = false;
  }

  function closeModal() {
    if (modal()) modal().hidden = true;
    reset();
  }

  function init(api) {

    state = api;
    $ = api.$;

    const form = $("leadForm");
    if (!form) return;

    $("addLeadButton")?.addEventListener(
      "click",
      () => openModal()
    );

    $("emptyAddButton")?.addEventListener(
      "click",
      () => openModal()
    );

    $("closeModal")?.addEventListener(
      "click",
      closeModal
    );

    $("cancelModal")?.addEventListener(
      "click",
      closeModal
    );

    modal()?.addEventListener("click", event => {
      if (event.target === modal()) closeModal();
    });

    form.addEventListener("submit", event => {

      event.preventDefault();

      const id = $("leadId").value;

      const old = state.leads.find(
        lead => lead.id === id
      );

      const business = $("businessName").value.trim();
      const phone = $("phone").value.trim();

      const duplicate = state.leads.find(lead =>
        lead.id !== id &&
        (
          String(lead.phone || "").replace(/\D/g, "") === phone.replace(/\D/g, "") ||
          String(lead.business || "").toLowerCase() === business.toLowerCase()
        )
      );

      if (
        duplicate &&
        !confirm(`Possible duplicate: ${duplicate.business}. Save anyway?`)
      ) {
        return;
      }

      const lead = {
        ...(old || {}),

        id: id || "LD-" + Date.now().toString().slice(-6),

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
        agent: $("assignedAgent").value,
        status: $("leadStatus").value,
        priority: $("priority").value,

        created: old?.created || new Date().toISOString(),
        updated: new Date().toISOString(),

        notes: old?.notes || [],
        followups: old?.followups || [],
        activity: old?.activity || [],

        offeredDevice: $("offeredDevice").value,
        offeredQuantity: $("offeredQuantity").value
          ? Number($("offeredQuantity").value)
          : "",
        offeredLease: $("offeredLease").value
          ? Number($("offeredLease").value)
          : "",
        offeredRate: $("offeredRate").value
          ? Number($("offeredRate").value)
          : "",
        offeredTransactionFee: $("offeredTransactionFee").value
        ? Number($("offeredTransactionFee").value)
        : "",

        offeredSurcharge: $("offeredSurcharge").value.trim(),

        currentTransactionFee: $("currentTransactionFee").value.trim(),
        monthlyVolume: $("monthlyVolume").value.trim(),
        currentProvider: $("currentProvider").value.trim(),

        offeredPromotion: $("offeredPromotion").value.trim(),
        offeredDetails: $("offeredDetails").value.trim(),
        remarks: $("remarks").value.trim()
      };

      const note = $("notes").value.trim();

      if (note) {
        lead.notes.unshift({
          text: note,
          at: new Date().toISOString()
        });
      }

      state.log(
        lead,
        old ? "Lead updated" : "Lead created"
      );

      if (old) {
        state.leads = state.leads.map(
          item => item.id === id ? lead : item
        );
      } else {
        state.leads.unshift(lead);
      }

      state.save();
      closeModal();
      state.render();
      state.notify(old ? "Lead updated" : "Lead created");

    });

  }

  return {
    init,
    openModal,
    closeModal
  };

})();
