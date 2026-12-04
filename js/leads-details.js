
window.PinnaPayLeadDetails = (() => {

  async function init(state) {

    const $ = state.$;
    const api = state.api;
    const id = new URLSearchParams(location.search).get("id");

    let lead;
    try {
      lead = state.toLead((await api.get(`/leads/${encodeURIComponent(id || "")}`)).data);
    } catch (error) {
      state.notify(error.status === 404 ? "Lead not found" : api.errorMessage(error));
      setTimeout(() => { location.href = "leads.html"; }, 800);
      return;
    }

    const set = (elementId, value) => {
      const element = $(elementId);
      if (element) element.textContent = value ?? "—";
    };

    const slug = value =>
      String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");

    const date = value =>
      value ? new Date(value).toLocaleString() : "—";

    const money = value =>
      value !== "" && value != null
        ? "$" + Number(value).toFixed(2)
        : "—";

    const rate = value =>
      value !== "" && value != null
        ? Number(value).toFixed(2) + "%"
        : "—";

    const st = $("detailStatus");
    const pr = $("detailPriority");

    function renderLead() {
      set("leadReference", "Lead ID: " + (lead.code || lead.id));
      set("detailBusiness", lead.business);
      set("detailPhone", lead.phone);
      set("detailEmail", lead.email);
      set("detailLocation", [lead.city, lead.state, lead.country].filter(Boolean).join(", "));
      set("detailCategory", lead.category);
      set("detailSource", lead.source);
      set("detailAgent", lead.agent || "Unassigned");
      set("detailCreated", date(lead.createdAt || lead.created));
      set("detailUpdated", date(lead.updated));
      set("detailWebsite", lead.website);

      set("detailOfferedDevice", lead.offeredDevice || "—");
      set("detailOfferedQuantity", lead.offeredQuantity || "—");
      set("detailOfferedLease", money(lead.offeredLease));
      set("detailOfferedRate", rate(lead.offeredRate));
      set("detailOfferedTransactionFee", money(lead.offeredTransactionFee));
      set("detailOfferedSurcharge", lead.offeredSurcharge || "—");

      set("currentTransactionFee", lead.currentTransactionFee || "—");
      set("monthlyVolume", lead.monthlyVolume != null ? Number(lead.monthlyVolume).toLocaleString() : "—");
      set("currentProvider", lead.currentProvider || "—");

      set("detailOfferedPromotion", lead.offeredPromotion || "—");
      set("detailOfferedDetails", lead.offeredDetails || "—");
      set("detailRemarks", lead.remarks || "No remarks recorded.");

      if (st) {
        st.textContent = lead.status || "New";
        st.className = "status-pill status-" + slug(lead.status);
      }

      if (pr) {
        pr.textContent = (lead.priority || "Medium") + " Priority";
        pr.className = "priority-pill priority-" + slug(lead.priority);
      }

      const stages = ["New", "Contacted", "Interested", "Negotiation", "Application Submitted", "Closed Won"];
      const idx = Math.max(0, stages.indexOf(lead.status));
      const track = $("progressTrack");
      if (track) {
        track.innerHTML = stages.map((stage, i) =>
          `<div class="progress-step ${
            i < idx ? "done" : i === idx ? "current" : ""
          }">${state.escapeHTML(stage)}</div>`
        ).join("");
      }
    }

    const edit = $("editLeadLink");
    if (edit) edit.href = "leads.html?edit=" + encodeURIComponent(lead.id);

    // createdAt is not in the list shape; the detail call returns "created" as a timestamp
    lead.createdAt = lead.created;

    async function refresh() {
      const fresh = (await api.get(`/leads/${encodeURIComponent(lead.id)}`)).data;
      lead = { ...state.toLead(fresh), createdAt: fresh.created };
      renderLead();
      renderNotes();
      renderFollowups();
      renderActivity();
      renderNext();
    }

    function renderNext() {
      const next = (lead.followups || [])
        .filter(f => !f.done)
        .sort((a, b) => new Date(a.at) - new Date(b.at))[0];

      set(
        "nextFollowup",
        next
          ? date(next.at) + " — " + (next.note || "")
          : "No follow-up scheduled."
      );
    }

    const renderNotes = () => {
      $("notesList").innerHTML = (lead.notes || []).map(note =>
        `<div class="history-item">
          ${state.escapeHTML(note.text || "")}
          <small>${date(note.at)}${note.by ? " · " + state.escapeHTML(note.by) : ""}</small>
        </div>`
      ).join("") || "<p class='muted'>No notes added yet.</p>";
    };

    const renderFollowups = () => {
      $("followupsList").innerHTML = (lead.followups || [])
        .slice()
        .sort((a, b) => new Date(a.at) - new Date(b.at))
        .map(followup =>
          `<div class="history-item">
            <b>${state.escapeHTML(date(followup.at))} · ${
              followup.done ? "Completed" : "Pending"
            }</b>
            <p>${state.escapeHTML(followup.note || "No note")}</p>
            ${
              !followup.done
                ? `<button class="text-button" data-complete="${state.escapeHTML(followup.id)}">Mark complete</button>`
                : ""
            }
          </div>`
        ).join("") || "<p class='muted'>No follow-ups scheduled.</p>";
    };

    const renderActivity = () => {
      $("activityList").innerHTML = (lead.activity || []).map(activity =>
        `<div class="history-item">
          <b>${state.escapeHTML(activity.text || "")}</b>
          <small>${date(activity.at)}${activity.by ? " · " + state.escapeHTML(activity.by) : ""}</small>
        </div>`
      ).join("") || "<p class='muted'>No activity yet.</p>";
    };

    renderLead();
    renderNotes();
    renderFollowups();
    renderActivity();
    renderNext();

    document.querySelectorAll("[data-tab]").forEach(button =>
      button.addEventListener("click", () => {

        document.querySelectorAll("[data-tab]").forEach(item =>
          item.classList.toggle("active", item === button)
        );

        ["overview", "notes", "followups", "activity"].forEach(key => {
          const panel = $(key + "Panel");
          if (panel) panel.hidden = key !== button.dataset.tab;
        });

      })
    );

    $("noteForm")?.addEventListener("submit", async event => {

      event.preventDefault();

      const text = $("newNote").value.trim();
      if (!text) return;

      try {
        await api.post(`/leads/${encodeURIComponent(lead.id)}/notes`, { text });
        $("newNote").value = "";
        await refresh();
        state.notify("Note added");
      } catch (error) {
        state.notify(api.errorMessage(error));
      }

    });

    const showFollowup = () => {
      $("followupForm").hidden = false;
    };

    $("addFollowupButton")?.addEventListener("click", showFollowup);
    $("addFollowupButton2")?.addEventListener("click", showFollowup);

    $("followupForm")?.addEventListener("submit", async event => {

      event.preventDefault();

      const at = $("detailFollowupAt").value;
      if (!at) return;

      try {
        await api.post(`/leads/${encodeURIComponent(lead.id)}/followups`, {
          at: new Date(at).toISOString(),
          note: $("detailFollowupNote").value.trim()
        });
        event.target.reset();
        event.target.hidden = true;
        await refresh();
        state.notify("Follow-up scheduled");
      } catch (error) {
        state.notify(api.errorMessage(error));
      }

    });

    $("followupsList")?.addEventListener("click", async event => {

      const button = event.target.closest("[data-complete]");
      if (!button) return;

      try {
        await api.patch(
          `/leads/${encodeURIComponent(lead.id)}/followups/${encodeURIComponent(button.dataset.complete)}`,
          { done: true }
        );
        await refresh();
        state.notify("Follow-up completed");
      } catch (error) {
        state.notify(api.errorMessage(error));
      }

    });

    // Convert: creates the merchant from this lead and marks it Closed Won.
    $("convertButton")?.addEventListener("click", async () => {

      if (lead.merchantId) {
        state.notify("This lead is already converted.");
        return;
      }

      if (!confirm(
        `Convert ${lead.business} into a merchant record? The lead will be marked as Closed Won.`
      )) return;

      try {
        const merchant = (await api.post("/merchants", { leadId: lead.id })).data;
        if (lead.status !== "Closed Won") {
          await api.patch(`/leads/${encodeURIComponent(lead.id)}`, { status: "Closed Won" });
        }
        await refresh();
        state.notify(`Merchant ${merchant.code} created.`);
      } catch (error) {
        state.notify(api.errorMessage(error));
      }

    });

    $("moreButton")?.addEventListener("click", () =>
      state.notify("More actions will be added in a later iteration.")
    );

  }

  return { init };

})();
