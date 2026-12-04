
/* PinnaPay Leads - add / edit form (leads.html modal and add-lead.html page) */

window.PinnaPayLeadsForm = (() => {

  let state, $;

  const modal = () => $("leadModal");

  const put = (id, value) => {
    const element = $(id);
    if (element) element.value = value ?? "";
  };

  // Read a field that may not exist on every page.
  const val = id => {
    const element = $(id);
    return element ? String(element.value || "").trim() : undefined;
  };

  function reset() {
    const form = $("leadForm");
    if (form) form.reset();

    put("leadId", "");
    put("country", "USA");

    const title = $("modalTitle");
    if (title) title.textContent = "Add New Lead";
  }

  function ensureOption(selectId, value) {
    const select = $(selectId);
    if (!select || !value) return;
    if (![...select.options].some(o => o.value === value || o.textContent === value)) {
      select.insertAdjacentHTML("beforeend", `<option>${state.escapeHTML(value)}</option>`);
    }
  }

  function openModal(lead = null) {

    reset();

    if (lead) {

      put("leadId", lead.id);
      ensureOption("offeredDevice", lead.offeredDevice);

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
        assignedAgent: lead.agentId || "",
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

      // Notes are a history now: anything typed here is added as a new note.
      put("notes", "");

      const title = $("modalTitle");
      if (title) title.textContent = "Edit Lead";
    }

    if (modal()) modal().hidden = false;
  }

  function closeModal() {
    if (modal()) modal().hidden = true;
    reset();
  }

  // Device list from the POS catalog (keeps "Select device" and "Other").
  async function fillDevices() {
    const select = $("offeredDevice");
    if (!select) return;
    try {
      const res = await state.api.get("/devices", { status: "Active" });
      const current = select.value;
      select.innerHTML =
        `<option value="">Select device</option>` +
        res.data.map(d => `<option>${state.escapeHTML(d.name)}</option>`).join("") +
        `<option>Other</option>`;
      select.value = current;
    } catch {
      // keep the options written in the page
    }
  }

  function payloadFromForm() {
    const device = val("offeredDevice");
    const details = val("offeredDetails");

    const body = {
      business: val("businessName"),
      contact: val("contactName"),
      phone: val("phone"),
      email: val("email"),
      category: val("category"),
      city: val("city"),
      state: val("state"),
      country: val("country"),
      website: val("website"),
      source: val("source"),
      agentId: val("assignedAgent"),
      status: val("leadStatus"),
      priority: val("priority"),
      offeredDevice: device === "Other" ? "" : device,
      offeredQuantity: val("offeredQuantity"),
      offeredLease: val("offeredLease"),
      offeredRate: val("offeredRate"),
      offeredTransactionFee: val("offeredTransactionFee"),
      offeredSurcharge: val("offeredSurcharge"),
      currentTransactionFee: val("currentTransactionFee"),
      monthlyVolume: val("monthlyVolume"),
      currentProvider: val("currentProvider"),
      offeredPromotion: val("offeredPromotion"),
      offeredDetails: device === "Other" && !/other device/i.test(details || "")
        ? ["Other device", details].filter(Boolean).join(" — ")
        : details,
      remarks: val("remarks")
    };

    // Fields missing on this page are left out (undefined).
    Object.keys(body).forEach(key => body[key] === undefined && delete body[key]);
    return body;
  }

  // POST/PATCH, asking before saving a possible duplicate.
  async function send(method, path, body) {
    try {
      return await state.api.request(method, path, { body });
    } catch (error) {
      if (error.code === "POSSIBLE_DUPLICATE") {
        const dup = error.details && error.details.duplicate;
        if (confirm(`Possible duplicate: ${dup ? dup.business : "existing lead"}. Save anyway?`)) {
          return state.api.request(method, path, { body: { ...body, allowDuplicate: true } });
        }
        return null;
      }
      throw error;
    }
  }

  function init(api) {

    state = api;
    $ = api.$;

    const form = $("leadForm");
    if (!form) return;

    fillDevices();

    $("addLeadButton")?.addEventListener("click", () => openModal());
    $("emptyAddButton")?.addEventListener("click", () => openModal());
    $("closeModal")?.addEventListener("click", closeModal);
    $("cancelModal")?.addEventListener("click", closeModal);

    modal()?.addEventListener("click", event => {
      if (event.target === modal()) closeModal();
    });

    let saving = false;

    form.addEventListener("submit", async event => {

      event.preventDefault();
      if (saving) return;

      const id = val("leadId");
      const body = payloadFromForm();
      const note = val("notes");

      saving = true;
      try {
        let saved;
        if (id) {
          saved = await send("PATCH", `/leads/${encodeURIComponent(id)}`, body);
          if (saved && note) await state.api.post(`/leads/${encodeURIComponent(id)}/notes`, { text: note });
        } else {
          saved = await send("POST", "/leads", { ...body, note: note || undefined });
        }
        if (!saved) return; // duplicate warning cancelled

        const lead = saved.data;

        // add-lead.html: optional follow-up, then open the new lead
        if (!$("leadsTableBody")) {
          const wantsFollowup = $("createFollowup") ? $("createFollowup").checked : false;
          const at = val("followupAt");
          if (!id && wantsFollowup && at) {
            await state.api.post(`/leads/${encodeURIComponent(lead.id)}/followups`, {
              at: new Date(at).toISOString(),
              note: val("followupNote")
            });
          }
          location.href = `lead-details.html?id=${encodeURIComponent(lead.id)}`;
          return;
        }

        closeModal();
        await state.reload();
        state.notify(id ? "Lead updated" : "Lead created");
      } catch (error) {
        state.notify(state.api.errorMessage(error));
      } finally {
        saving = false;
      }

    });

  }

  return {
    init,
    openModal,
    closeModal
  };

})();
