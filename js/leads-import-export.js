/* PinnaPay Leads - CSV import and export (through the backend) */

window.PinnaPayLeadsImportExport = (() => {

  function init(state) {
    const { $ } = state;

    $("importButton")?.addEventListener("click", () => {
      $("importFile").click();
    });

    $("importFile")?.addEventListener("change", async event => {

      const file = event.target.files[0];

      if (!file) return;

      const csvText = await file.text();
      const rows = parseCSV(csvText);
      event.target.value = "";

      if (rows.length < 2) {
        state.notify("CSV has no lead rows.");
        return;
      }

      const headers = rows[0].map(header =>
        header.trim().toLowerCase().replace(/[\s/_-]+/g, "")
      );

      const get = (row, ...names) => {
        const index = headers.findIndex(header => names.includes(header));
        return index >= 0 ? (row[index] || "").trim() : "";
      };

      // Agent names in the file -> user ids
      const agentByName = {};
      (state.agents || []).forEach(a => { agentByName[a.name.toLowerCase()] = a.id; });

      const leads = [];
      rows.slice(1).forEach(row => {
        const business = get(row, "business", "businessname", "company", "companyname");
        const phone = get(row, "phone", "phonenumber", "telephone");
        if (!business || !phone) return;

        const statusValue = get(row, "status", "leadstatus");
        const priorityValue = get(row, "priority");
        const agentName = get(row, "agent", "assignedagent", "assignee").toLowerCase();

        leads.push({
          business,
          phone,
          contact: get(row, "contact", "contactname", "owner", "ownername"),
          email: get(row, "email"),
          category: get(row, "category", "businesscategory"),
          city: get(row, "city"),
          state: get(row, "state"),
          country: get(row, "country") || "USA",
          website: get(row, "website"),
          source: get(row, "source", "leadsource") || "Other",
          ...(agentByName[agentName] ? { agentId: agentByName[agentName] } : {}),
          status: state.statuses.includes(statusValue) ? statusValue : "New",
          priority: ["High", "Medium", "Low"].includes(priorityValue) ? priorityValue : "Medium",
          note: get(row, "notes")
        });
      });

      if (!leads.length) {
        state.notify("No rows with both a business name and a phone number.");
        return;
      }

      try {
        const result = await state.api.post("/leads/import", { rows: leads, skipDuplicates: true });
        await state.reload();
        state.notify(
          `${result.created} lead(s) imported. ${result.skipped.length} duplicate or invalid row(s) skipped.`
        );
      } catch (error) {
        state.notify(state.api.errorMessage(error));
      }
    });

    $("exportButton")?.addEventListener("click", async () => {
      try {
        await state.api.download("/leads/export", null, "pinnapay-leads.csv");
        state.notify("Lead CSV exported.");
      } catch (error) {
        state.notify(state.api.errorMessage(error));
      }
    });
  }

  function parseCSV(text) {

    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;

    for (let i = 0; i < text.length; i++) {

      const char = text[i];
      const next = text[i + 1];

      if (char === '"' && quoted && next === '"') {
        cell += '"';
        i++;
      }

      else if (char === '"') {
        quoted = !quoted;
      }

      else if (char === "," && !quoted) {
        row.push(cell);
        cell = "";
      }

      else if (
        (char === "\n" || char === "\r") &&
        !quoted
      ) {
        if (char === "\r" && next === "\n") i++;

        row.push(cell);

        if (row.some(value => value.trim())) {
          rows.push(row);
        }

        row = [];
        cell = "";
      }

      else {
        cell += char;
      }
    }

    row.push(cell);

    if (row.some(value => value.trim())) {
      rows.push(row);
    }

    return rows;
  }

  return { init };

})();
