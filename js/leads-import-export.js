/* PinnaPay Leads - CSV import and export */

window.PinnaPayLeadsImportExport = (() => {

  function init(state) {
    const { $ } = state;

    $("importButton").addEventListener("click", () => {
      $("importFile").click();
    });

    $("importFile").addEventListener("change", async event => {

      const file = event.target.files[0];

      if (!file) return;

      const csvText = await file.text();
      const rows = parseCSV(csvText);

      if (rows.length < 2) {
        state.notify("CSV has no lead rows.");
        event.target.value = "";
        return;
      }

      const headers = rows[0].map(header =>
        header.trim().toLowerCase().replace(/[\s/_-]+/g, "")
      );

      const get = (row, ...names) => {
        const index = headers.findIndex(header =>
          names.includes(header)
        );

        return index >= 0 ? (row[index] || "").trim() : "";
      };

      let added = 0;

      rows.slice(1).forEach((row, index) => {

        const business = get(
          row,
          "business",
          "businessname",
          "company",
          "companyname"
        );

        const phone = get(
          row,
          "phone",
          "phonenumber",
          "telephone"
        );

        if (!business || !phone) return;

        const phoneDigits = phone.replace(/\D/g, "");

        const duplicate = state.leads.some(lead =>
          (phoneDigits &&
            lead.phone.replace(/\D/g, "") === phoneDigits) ||
          lead.business.toLowerCase() === business.toLowerCase()
        );

        if (duplicate) return;

        const statusValue = get(row, "status", "leadstatus");
        const priorityValue = get(row, "priority");

        state.leads.push({
          id: `L-${Date.now().toString().slice(-6)}-${index}-${added}`,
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
          agent: get(row, "agent", "assignedagent", "assignee"),

          status: state.statuses.includes(statusValue)
            ? statusValue
            : "New",

          priority: ["High", "Medium", "Low"].includes(priorityValue)
            ? priorityValue
            : "Medium",

          created: new Date().toISOString().slice(0, 10),
          notes: get(row, "notes")
        });

        added++;
      });

      state.save();
      state.render();

      event.target.value = "";

      state.notify(
        `${added} lead(s) imported. Duplicates or incomplete rows were skipped.`
      );
    });

    $("exportButton").addEventListener("click", () => {

      const headers = [
        "Business Name",
        "Contact Name",
        "Phone",
        "Email",
        "Category",
        "City",
        "State",
        "Country",
        "Website",
        "Source",
        "Assigned Agent",
        "Status",
        "Priority",
        "Created",
        "Notes"
      ];

      const keys = [
        "business",
        "contact",
        "phone",
        "email",
        "category",
        "city",
        "state",
        "country",
        "website",
        "source",
        "agent",
        "status",
        "priority",
        "created",
        "notes"
      ];

      const csv = [
        headers,
        ...state.leads.map(lead =>
          keys.map(key => lead[key] || "")
        )
      ]
        .map(row =>
          row.map(value =>
            `"${String(value).replace(/"/g, '""')}"`
          ).join(",")
        )
        .join("\r\n");

      const blob = new Blob([csv], {
        type: "text/csv;charset=utf-8;"
      });

      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      link.download = "pinnapay-leads.csv";

      link.click();

      URL.revokeObjectURL(url);

      state.notify("Lead CSV exported.");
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