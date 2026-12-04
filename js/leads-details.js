
window.PinnaPayLeadDetails = (() => {

  function init(api) {

    const $ = api.$;
    const id = new URLSearchParams(location.search).get("id");

    const lead = api.leads.find(
      item => item.id === id
    );

    if (!lead) {
      api.notify("Lead not found");
      location.href = "leads.html";
      return;
    }

    const set = (id, value) => {
      const element = $(id);
      if (element) element.textContent = value ?? "—";
    };

    const slug = value =>
      String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");

    const date = value =>
      value ? new Date(value).toLocaleString() : "—";

    set("leadReference", "Lead ID: " + lead.id);
    set("detailBusiness", lead.business);
    set("detailPhone", lead.phone);
    set("detailEmail", lead.email);
    set("detailLocation", [lead.city, lead.state, lead.country].filter(Boolean).join(", "));
    set("detailCategory", lead.category);
    set("detailSource", lead.source);
    set("detailAgent", lead.agent || "Unassigned");
    set("detailCreated", date(lead.created));
    set("detailUpdated", date(lead.updated));
    set("detailWebsite", lead.website);

    const money = value =>
      value !== "" && value != null
        ? "$" + Number(value).toFixed(2)
        : "—";

    const rate = value =>
      value !== "" && value != null
        ? Number(value).toFixed(2) + "%"
        : "—";

    set("detailOfferedDevice", lead.offeredDevice || "—");
    set("detailOfferedQuantity", lead.offeredQuantity || "—");
    set("detailOfferedLease", money(lead.offeredLease));
    set("detailOfferedRate", rate(lead.offeredRate));
    set("detailOfferedTransactionFee", money(lead.offeredTransactionFee));
    set("detailOfferedSurcharge", lead.offeredSurcharge || "—");

    set("currentTransactionFee", lead.currentTransactionFee || "—");
    set("monthlyVolume", lead.monthlyVolume || "—");
    set("currentProvider", lead.currentProvider || "—");

    set("detailOfferedPromotion", lead.offeredPromotion || "—");
    set("detailOfferedDetails", lead.offeredDetails || "—");
    set("detailRemarks", lead.remarks || "No remarks recorded.");

    const st = $("detailStatus");
    const pr = $("detailPriority");

    if (st) {
      st.textContent = lead.status || "New";
      st.className = "status-pill status-" + slug(lead.status);
    }

    if (pr) {
      pr.textContent = (lead.priority || "Medium") + " Priority";
      pr.className = "priority-pill priority-" + slug(lead.priority);
    }

    const edit = $("editLeadLink");

    if (edit) {
      edit.href = "leads.html?edit=" + encodeURIComponent(lead.id);
    }

    lead.notes = Array.isArray(lead.notes)
      ? lead.notes
      : lead.notes
        ? [{ text: String(lead.notes), at: lead.created }]
        : [];

    lead.followups = lead.followups || [];
    lead.activity = lead.activity || [];

    const next = lead.followups
      .filter(f => !f.done)
      .sort((a, b) => new Date(a.at) - new Date(b.at))[0];

    set(
      "nextFollowup",
      next
        ? date(next.at) + " — " + (next.note || "")
        : "No follow-up scheduled."
    );

    const stages = [
      "New",
      "Contacted",
      "Interested",
      "Negotiation",
      "Application Submitted",
      "Closed Won"
    ];

    const idx = Math.max(0, stages.indexOf(lead.status));
    const track = $("progressTrack");

    if (track) {
      track.innerHTML = stages.map((stage, i) =>
        `<div class="progress-step ${
          i < idx ? "done" : i === idx ? "current" : ""
        }">${api.escapeHTML(stage)}</div>`
      ).join("");
    }

    const renderNotes = () => {
      $("notesList").innerHTML = lead.notes.map(note =>
        `<div class="history-item">
          ${api.escapeHTML(note.text || "")}
          <small>${date(note.at)}</small>
        </div>`
      ).join("") || "<p class='muted'>No notes added yet.</p>";
    };

    const renderFollowups = () => {
      $("followupsList").innerHTML = lead.followups
        .slice()
        .sort((a, b) => new Date(a.at) - new Date(b.at))
        .map((followup, i) =>
          `<div class="history-item">
            <b>${api.escapeHTML(date(followup.at))} · ${
              followup.done ? "Completed" : "Pending"
            }</b>
            <p>${api.escapeHTML(followup.note || "No note")}</p>
            ${
              !followup.done
                ? `<button class="text-button" data-complete="${i}">Mark complete</button>`
                : ""
            }
          </div>`
        ).join("") || "<p class='muted'>No follow-ups scheduled.</p>";
    };

    const renderActivity = () => {
      $("activityList").innerHTML = lead.activity.map(activity =>
        `<div class="history-item">
          <b>${api.escapeHTML(activity.text || "")}</b>
          <small>${date(activity.at)}</small>
        </div>`
      ).join("") || "<p class='muted'>No activity yet.</p>";
    };

    renderNotes();
    renderFollowups();
    renderActivity();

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

    $("noteForm")?.addEventListener("submit", event => {

      event.preventDefault();

      const text = $("newNote").value.trim();
      if (!text) return;

      lead.notes.unshift({
        text,
        at: new Date().toISOString()
      });

      api.log(lead, "Note added");
      api.save();

      $("newNote").value = "";

      renderNotes();
      renderActivity();
      api.notify("Note added");

    });

    const showFollowup = () => {
      $("followupForm").hidden = false;
    };

    $("addFollowupButton")?.addEventListener("click", showFollowup);
    $("addFollowupButton2")?.addEventListener("click", showFollowup);

    $("followupForm")?.addEventListener("submit", event => {

      event.preventDefault();

      const at = $("detailFollowupAt").value;
      if (!at) return;

      lead.followups.push({
        at,
        note: $("detailFollowupNote").value.trim(),
        done: false
      });

      api.log(lead, "Follow-up scheduled");
      api.save();

      renderFollowups();
      renderActivity();

      const nextFollowup = lead.followups
        .filter(f => !f.done)
        .sort((a, b) => new Date(a.at) - new Date(b.at))[0];

      set(
        "nextFollowup",
        date(nextFollowup.at) + " — " + (nextFollowup.note || "")
      );

      event.target.reset();
      event.target.hidden = true;

      api.notify("Follow-up scheduled");

    });

    $("followupsList")?.addEventListener("click", event => {

      const button = event.target.closest("[data-complete]");
      if (!button) return;

      const index = Number(button.dataset.complete);

      const sorted = lead.followups
        .slice()
        .sort((a, b) => new Date(a.at) - new Date(b.at));

      if (sorted[index]) sorted[index].done = true;

      api.log(lead, "Follow-up marked complete");
      api.save();

      renderFollowups();
      renderActivity();

      api.notify("Follow-up completed");

    });

    $("convertButton")?.addEventListener("click", () => {

      if (lead.convertedToMerchant) {
        api.notify("This lead is already converted.");
        return;
      }

      if (!confirm(
        `Convert ${lead.business} into a merchant record? This demo will mark the lead as Closed Won.`
      )) return;

      lead.status = "Closed Won";
      lead.convertedToMerchant = true;

      api.log(lead, "Converted to Merchant (demo placeholder)");
      api.save();

      if (st) {
        st.textContent = lead.status;
        st.className = "status-pill status-closed-won";
      }

      api.notify("Lead marked as converted. Merchant module integration is pending.");
      renderActivity();

    });

    $("moreButton")?.addEventListener("click", () =>
      api.notify("More actions will be added in a later iteration.")
    );

    $("logoutButton")?.addEventListener("click", () => {
      localStorage.removeItem("pinnapay_demo_session");
      location.href = "../login.html";
    });

  }

  return { init };

})();
