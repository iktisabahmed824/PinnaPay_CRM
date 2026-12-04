/* =========================================
   PINNAPAY REPORTS
========================================= */

const REPORT_STORAGE = {
    leads: "pinnapay_leads_v1",
    merchants: "pinnapay_merchants_v1",
    applications: "pinnapay_applications_v1"
};

let reportData = {
    leads: [],
    merchants: [],
    applications: []
};


/* =========================================
   STORAGE HELPERS
========================================= */

function getStorageData(key) {

    try {

        const raw = localStorage.getItem(key);

        if (!raw) return [];

        const parsed = JSON.parse(raw);

        if (Array.isArray(parsed)) return parsed;

        if (parsed && Array.isArray(parsed.data)) {
            return parsed.data;
        }

        if (parsed && Array.isArray(parsed.records)) {
            return parsed.records;
        }

        if (parsed && Array.isArray(parsed.items)) {
            return parsed.items;
        }

        return [];

    } catch (error) {

        console.warn("Unable to read storage:", key);

        return [];
    }
}

function loadReportsData() {

    reportData.leads = getStorageData(REPORT_STORAGE.leads);
    reportData.merchants = getStorageData(REPORT_STORAGE.merchants);
    reportData.applications = getStorageData(REPORT_STORAGE.applications);
}


/* =========================================
   DATE HELPERS
========================================= */

function getRecordDate(record) {

    const possibleFields = [
        "createdAt",
        "created_at",
        "dateCreated",
        "date",
        "timestamp",
        "submittedAt",
        "applicationDate",
        "registeredAt"
    ];

    for (const field of possibleFields) {

        if (record[field]) {

            const parsed = new Date(record[field]);

            if (!isNaN(parsed.getTime())) {
                return parsed;
            }
        }
    }

    return null;
}

function isWithinSelectedPeriod(record) {

    const period = document.getElementById("reportPeriod").value;

    if (period === "all") return true;

    const recordDate = getRecordDate(record);

    // Records without date are included rather than discarded.
    if (!recordDate) return true;

    const now = new Date();

    if (period === "today") {

        return recordDate.toDateString() === now.toDateString();
    }

    const days = Number(period);

    if (!days) return true;

    const startDate = new Date();

    startDate.setDate(now.getDate() - days);

    startDate.setHours(0, 0, 0, 0);

    return recordDate >= startDate;
}

function getFilteredData() {

    return {
        leads: reportData.leads.filter(isWithinSelectedPeriod),
        merchants: reportData.merchants.filter(isWithinSelectedPeriod),
        applications: reportData.applications.filter(isWithinSelectedPeriod)
    };
}


/* =========================================
   GENERAL HELPERS
========================================= */

function getField(record, fields) {

    for (const field of fields) {

        if (record[field] !== undefined &&
            record[field] !== null &&
            record[field] !== "") {

            return record[field];
        }
    }

    return "";
}

function normalizeStatus(value) {

    return String(value || "Unknown")
        .trim()
        .replace(/[_-]/g, " ")
        .replace(/\s+/g, " ")
        .toLowerCase()
        .replace(/\b\w/g, letter => letter.toUpperCase());
}

function getLeadStatus(lead) {

    return normalizeStatus(
        getField(lead, [
            "status",
            "leadStatus",
            "lead_status",
            "stage"
        ])
    );
}

function getApplicationStatus(application) {

    return normalizeStatus(
        getField(application, [
            "status",
            "applicationStatus",
            "application_status",
            "stage"
        ])
    );
}

function getMerchantStatus(merchant) {

    return normalizeStatus(
        getField(merchant, [
            "status",
            "merchantStatus",
            "merchant_status"
        ])
    );
}

function getAgentName(record) {

    return getField(record, [
        "assignedTo",
        "assigned_to",
        "agent",
        "agentName",
        "agent_name",
        "owner",
        "ownerName",
        "salesRep",
        "sales_rep",
        "createdBy",
        "created_by"
    ]);
}

function getRecordName(record) {

    return getField(record, [
        "name",
        "fullName",
        "full_name",
        "username",
        "agentName",
        "agent_name",
        "email"
    ]);
}

function getInitials(name) {

    return String(name || "U")
        .split(" ")
        .filter(Boolean)
        .map(part => part.charAt(0))
        .join("")
        .substring(0, 2)
        .toUpperCase();
}

function escapeHTML(value) {

    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


/* =========================================
   LEAD CONVERSION
========================================= */

function isConvertedLead(lead) {

    const status = getLeadStatus(lead).toLowerCase();

    const convertedStatuses = [
        "converted",
        "closed won",
        "won",
        "merchant",
        "approved",
        "completed"
    ];

    return convertedStatuses.some(
        item => status.includes(item)
    );
}


/* =========================================
   STATUS REPORT RENDERING
========================================= */

const statusColors = [
    "#FE5A01",
    "#FFB900",
    "#2EB8A6",
    "#5B8DEF",
    "#43B581",
    "#9164D8",
    "#EC6B9A",
    "#7B8493"
];

function renderStatusReport(containerId, records, getStatus) {

    const container = document.getElementById(containerId);

    if (!records.length) {

        container.innerHTML = `
            <div class="report-empty">
                No records available.
            </div>
        `;

        return;
    }

    const counts = {};

    records.forEach(record => {

        const status = getStatus(record);

        counts[status] = (counts[status] || 0) + 1;
    });

    const entries = Object.entries(counts)
        .sort((a, b) => b[1] - a[1]);

    const maxValue = Math.max(
        ...entries.map(entry => entry[1]),
        1
    );

    container.innerHTML = entries.map((entry, index) => {

        const status = entry[0];
        const count = entry[1];

        const color = statusColors[
            index % statusColors.length
        ];

        const percentage = (count / records.length) * 100;

        const width = (count / maxValue) * 100;

        return `
            <div class="report-status-row">

                <div class="report-status-top">

                    <div class="report-status-name">

                        <span class="report-status-dot"
                              style="background:${color}">
                        </span>

                        ${escapeHTML(status)}

                    </div>

                    <span class="report-status-count">
                        ${count}
                        <span style="color:#8993a2;font-weight:400">
                            (${percentage.toFixed(1)}%)
                        </span>
                    </span>

                </div>

                <div class="report-status-track">

                    <div class="report-status-fill"
                         style="width:${width}%;background:${color}">
                    </div>

                </div>

            </div>
        `;

    }).join("");
}


/* =========================================
   AGENT REPORT
========================================= */

function renderAgentReport(leads) {

    const container = document.getElementById("agentReportTable");

    const agents = {};

    leads.forEach(lead => {

        const agentName = getAgentName(lead);

        if (!agentName) return;

        if (!agents[agentName]) {

            agents[agentName] = {
                total: 0,
                converted: 0
            };
        }

        agents[agentName].total++;

        if (isConvertedLead(lead)) {
            agents[agentName].converted++;
        }
    });

    const entries = Object.entries(agents)
        .sort((a, b) => b[1].converted - a[1].converted);

    if (!entries.length) {

        container.innerHTML = `
            <tr>
                <td colspan="5" class="report-empty">
                    No agent-assigned leads found.
                </td>
            </tr>
        `;

        return;
    }

    container.innerHTML = entries.map(entry => {

        const name = entry[0];
        const stats = entry[1];

        const rate = stats.total
            ? (stats.converted / stats.total) * 100
            : 0;

        const barWidth = Math.min(rate, 100);

        return `
            <tr>

                <td>
                    <div class="report-agent-cell">

                        <div class="report-agent-avatar">
                            ${getInitials(name)}
                        </div>

                        <span class="report-agent-name">
                            ${escapeHTML(name)}
                        </span>

                    </div>
                </td>

                <td>${stats.total}</td>

                <td>${stats.converted}</td>

                <td>
                    <span class="report-rate">
                        ${rate.toFixed(1)}%
                    </span>
                </td>

                <td>
                    <div class="report-progress">
                        <div class="report-progress-fill"
                             style="width:${barWidth}%">
                        </div>
                    </div>
                </td>

            </tr>
        `;

    }).join("");
}


/* =========================================
   MERCHANT REPORT
========================================= */

function renderMerchantReport(merchants) {

    const active = merchants.filter(merchant => {

        const status = getMerchantStatus(merchant).toLowerCase();

        return (
            status.includes("active") ||
            status.includes("approved") ||
            status.includes("live")
        );
    });

    const other = merchants.length - active.length;

    document.getElementById("merchantReportTotal").textContent =
        merchants.length;

    document.getElementById("merchantReportActive").textContent =
        active.length;

    document.getElementById("merchantReportOther").textContent =
        other;
}


/* =========================================
   KPI RENDER
========================================= */

function renderKPIs(data) {

    const leads = data.leads.length;
    const merchants = data.merchants.length;
    const applications = data.applications.length;

    const converted = data.leads.filter(isConvertedLead).length;

    const conversion = leads
        ? (converted / leads) * 100
        : 0;

    document.getElementById("totalLeads").textContent =
        leads.toLocaleString();

    document.getElementById("totalMerchants").textContent =
        merchants.toLocaleString();

    document.getElementById("totalApplications").textContent =
        applications.toLocaleString();

    document.getElementById("conversionRate").textContent =
        conversion.toFixed(1) + "%";

    document.getElementById("summaryLeads").textContent =
        leads.toLocaleString();

    document.getElementById("summaryApplications").textContent =
        applications.toLocaleString();

    document.getElementById("summaryMerchants").textContent =
        merchants.toLocaleString();

    document.getElementById("summaryConversion").textContent =
        conversion.toFixed(1) + "%";
}


/* =========================================
   RENDER ALL
========================================= */

function renderReports() {

    loadReportsData();

    const data = getFilteredData();

    renderKPIs(data);

    renderStatusReport(
        "leadStatusReport",
        data.leads,
        getLeadStatus
    );

    renderStatusReport(
        "applicationStatusReport",
        data.applications,
        getApplicationStatus
    );

    renderAgentReport(data.leads);

    renderMerchantReport(data.merchants);
}


/* =========================================
   CSV EXPORT
========================================= */

function downloadCSV(filename, rows) {

    const csvContent = rows.map(row => {

        return row.map(value => {

            const text = String(value ?? "");

            return '"' + text.replace(/"/g, '""') + '"';

        }).join(",");

    }).join("\n");

    const blob = new Blob(
        ["\uFEFF" + csvContent],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);

    link.click();

    link.remove();

    URL.revokeObjectURL(url);
}

function exportReportCSV() {

    const data = getFilteredData();

    const rows = [
        ["PINNAPAY CRM REPORT"],
        ["Generated", new Date().toLocaleString()],
        [],
        ["OVERVIEW"],
        ["Metric", "Value"],
        ["Total Leads", data.leads.length],
        ["Total Merchants", data.merchants.length],
        ["Total Applications", data.applications.length],
        [
            "Conversion Rate",
            data.leads.length
                ? (
                    data.leads.filter(isConvertedLead).length /
                    data.leads.length *
                    100
                ).toFixed(1) + "%"
                : "0%"
        ],
        [],
        ["LEAD STATUS"],
        ["Status", "Count"]
    ];

    const leadStatuses = {};

    data.leads.forEach(lead => {

        const status = getLeadStatus(lead);

        leadStatuses[status] = (leadStatuses[status] || 0) + 1;
    });

    Object.entries(leadStatuses).forEach(entry => {

        rows.push([entry[0], entry[1]]);
    });

    rows.push([]);
    rows.push(["APPLICATION STATUS"]);
    rows.push(["Status", "Count"]);

    const appStatuses = {};

    data.applications.forEach(application => {

        const status = getApplicationStatus(application);

        appStatuses[status] = (appStatuses[status] || 0) + 1;
    });

    Object.entries(appStatuses).forEach(entry => {

        rows.push([entry[0], entry[1]]);
    });

    rows.push([]);
    rows.push(["AGENT PERFORMANCE"]);
    rows.push(["Agent", "Leads", "Converted", "Conversion Rate"]);

    const agents = {};

    data.leads.forEach(lead => {

        const name = getAgentName(lead);

        if (!name) return;

        if (!agents[name]) {

            agents[name] = {
                total: 0,
                converted: 0
            };
        }

        agents[name].total++;

        if (isConvertedLead(lead)) {
            agents[name].converted++;
        }
    });

    Object.entries(agents).forEach(entry => {

        const name = entry[0];
        const stats = entry[1];

        const rate = stats.total
            ? (stats.converted / stats.total * 100).toFixed(1) + "%"
            : "0%";

        rows.push([
            name,
            stats.total,
            stats.converted,
            rate
        ]);
    });

    downloadCSV(
        "PinnaPay_Report_" + new Date().toISOString().slice(0, 10) + ".csv",
        rows
    );
}


/* =========================================
   EVENTS
========================================= */

document.getElementById("reportPeriod")
    .addEventListener("change", renderReports);

document.getElementById("exportReports")
    .addEventListener("click", exportReportCSV);


/* =========================================
   INITIALIZATION
========================================= */

renderReports();