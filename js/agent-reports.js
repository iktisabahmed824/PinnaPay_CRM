/* AGENT REPORTS — agent copy of js/manager-reports.js (pages/agent/reports.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */
/* =========================================
   PINNAPAY REPORTS (figures from the backend: GET /api/reports)
========================================= */

const reportsApi = window.PinnaPayAPI;


/* =========================================
   GENERAL HELPERS
========================================= */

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

    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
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

// entries: [{ status, count, percent }] (already sorted by count)
function renderStatusReport(containerId, entries, emptyText = "No records available.") {

    const container = document.getElementById(containerId);
    if (!container) return;

    if (!entries || !entries.length) {

        container.innerHTML = `
            <div class="report-empty">
                ${escapeHTML(emptyText)}
            </div>
        `;

        return;
    }

    const maxValue = Math.max(...entries.map(entry => entry.count), 1);

    container.innerHTML = entries.map((entry, index) => {

        const color = statusColors[index % statusColors.length];

        const width = (entry.count / maxValue) * 100;

        return `
            <div class="report-status-row">

                <div class="report-status-top">

                    <div class="report-status-name">

                        <span class="report-status-dot"
                              style="background:${color}">
                        </span>

                        ${escapeHTML(entry.status)}

                    </div>

                    <span class="report-status-count">
                        ${entry.count}
                        <span style="color:#8993a2;font-weight:400">
                            (${Number(entry.percent).toFixed(1)}%)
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

function renderAgentReport(agents) {

    const container = document.getElementById("agentReportTable");

    if (!agents.length) {

        container.innerHTML = `
            <tr>
                <td colspan="5" class="report-empty">
                    No agent-assigned leads found.
                </td>
            </tr>
        `;

        return;
    }

    container.innerHTML = agents.map(agent => {

        const barWidth = Math.min(agent.rate, 100);

        return `
            <tr>

                <td>
                    <div class="report-agent-cell">

                        <div class="report-agent-avatar">
                            ${escapeHTML(getInitials(agent.name))}
                        </div>

                        <span class="report-agent-name">
                            ${escapeHTML(agent.name)}
                        </span>

                    </div>
                </td>

                <td>${agent.total}</td>

                <td>${agent.converted}</td>

                <td>
                    <span class="report-rate">
                        ${Number(agent.rate).toFixed(1)}%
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

    document.getElementById("merchantReportTotal").textContent =
        merchants.total;

    document.getElementById("merchantReportActive").textContent =
        merchants.active;

    document.getElementById("merchantReportOther").textContent =
        merchants.other;
}


/* =========================================
   KPI RENDER
========================================= */

function renderKPIs(kpis) {

    const leads = kpis.leads;
    const merchants = kpis.merchants;
    const applications = kpis.applications;
    const conversion = Number(kpis.conversionRate || 0);

    const fmt = n => (n === null || n === undefined ? "—" : Number(n).toLocaleString());

    document.getElementById("totalLeads").textContent = fmt(leads);
    document.getElementById("totalMerchants").textContent = fmt(merchants);
    document.getElementById("totalApplications").textContent = fmt(applications);
    document.getElementById("conversionRate").textContent = conversion.toFixed(1) + "%";

    document.getElementById("summaryLeads").textContent = fmt(leads);
    document.getElementById("summaryApplications").textContent = fmt(applications);
    document.getElementById("summaryMerchants").textContent = fmt(merchants);
    document.getElementById("summaryConversion").textContent = conversion.toFixed(1) + "%";
}


/* =========================================
   RENDER ALL
========================================= */

/* =========================================
   ONE PERSON'S REPORT
   Admin: any manager or agent. Manager: themself or a team agent.
========================================= */

function selectedPerson() {
    const select = document.getElementById("reportPerson");
    return select ? select.value : "";
}

function reportQuery() {
    const query = { period: selectedPeriod() };
    if (selectedPerson()) query.userId = selectedPerson();
    return query;
}

async function fillReportPeople() {
    const select = document.getElementById("reportPerson");
    if (!select) return;
    const me = reportsApi.getSession() || {};
    const role = String(me.role || "").toLowerCase();
    if (role === "agent") { select.style.display = "none"; return; }

    let users = [];
    try { users = await reportsApi.lookupUsers(); } catch { users = []; }
    const option = (u, label) => `<option value="${u.id}">${String(label || u.name).replace(/[&<>"']/g, "")}</option>`;

    if (role === "admin") {
        const managers = users.filter(u => u.role === "Manager");
        const agents = users.filter(u => u.role === "Agent");
        select.innerHTML = '<option value="">All Team (everyone)</option>' +
            (managers.length ? `<optgroup label="Managers">${managers.map(u => option(u)).join("")}</optgroup>` : "") +
            (agents.length ? `<optgroup label="Agents">${agents.map(u => option(u)).join("")}</optgroup>` : "");
    } else {
        const team = users.filter(u => (me.teamAgentIds || []).includes(u.id));
        select.innerHTML = '<option value="">My Team (everyone)</option>' +
            option({ id: me.id, name: me.name }, `Myself (${me.name || "Me"})`) +
            team.map(u => option(u)).join("");
    }
}

function selectedPeriod() {
    return document.getElementById("reportPeriod").value || "all";
}

async function renderReports() {

    let report;
    try {
        report = await reportsApi.get("/reports", reportQuery());
    } catch (error) {
        const message = reportsApi.errorMessage(error);
        if (window.showToast) window.showToast(message);
        return;
    }

    renderKPIs(report.kpis);

    renderStatusReport("leadStatusReport", report.leadStatus);

    renderStatusReport(
        "applicationStatusReport",
        report.applicationStatus || [],
        report.applicationStatus === null ? "You do not have access to applications." : "No records available."
    );

    renderAgentReport(report.agents);

    renderMerchantReport(report.merchants);
}


/* =========================================
   CSV EXPORT
========================================= */

async function exportReportCSV() {
    try {
        await reportsApi.download("/reports/export", reportQuery(), "PinnaPay_Report.csv");
    } catch (error) {
        const message = reportsApi.errorMessage(error);
        if (window.showToast) window.showToast(message);
        else alert(message);
    }
}


/* =========================================
   EVENTS
========================================= */

document.getElementById("reportPeriod")
    .addEventListener("change", renderReports);

document.getElementById("reportPerson")
    ?.addEventListener("change", renderReports);

fillReportPeople();

document.getElementById("exportReports")
    .addEventListener("click", exportReportCSV);

document.getElementById("logoutButton")
    ?.addEventListener("click", () => reportsApi.logout());


/* =========================================
   INITIALIZATION
========================================= */

// Without access the page shows "Access denied"; don't load anything.
if (reportsApi.can("reports", "view")) renderReports();
