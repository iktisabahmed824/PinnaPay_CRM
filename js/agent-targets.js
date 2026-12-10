/* AGENT TARGETS — agent copy of js/manager-targets.js (pages/agent/targets.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */

/* PINNAPAY TARGETS & PERFORMANCE (data from the backend) */

const targetsApi = window.PinnaPayAPI;

// Same record shape as before: employeeName, employeeId, month, leadsTarget...
let targetsData = [];
let targetEmployees = [];

async function loadTargetsData() {
    try {
        targetsData = (await targetsApi.get("/targets")).data;
    } catch (error) {
        showTargetToast(targetsApi.errorMessage(error));
    }
}

// Employee name box keeps its look; suggestions + auto-filled Employee ID.
async function setupTargetEmployees() {
    try {
        targetEmployees = await targetsApi.lookupUsers();
    } catch {
        targetEmployees = [];
    }
    const input = document.getElementById("targetEmployeeName");
    if (!input) return;
    let list = document.getElementById("targetEmployeeList");
    if (!list) {
        list = document.createElement("datalist");
        list.id = "targetEmployeeList";
        document.body.appendChild(list);
    }
    list.innerHTML = targetEmployees
        .filter(u => u.role !== "Admin")
        .map(u => `<option value="${escapeHTML(u.name)}"></option>`)
        .join("");
    input.setAttribute("list", "targetEmployeeList");
    input.setAttribute("autocomplete", "off");
    input.addEventListener("change", () => {
        const match = targetEmployees.find(u => u.name.toLowerCase() === input.value.trim().toLowerCase());
        const idInput = document.getElementById("targetEmployeeId");
        if (match && match.employeeCode && idInput && !idInput.value) idInput.value = match.employeeCode;
    });
}

let editingTargetId = null;

const targetMonthFilter = document.getElementById("targetMonthFilter");
const targetMetricFilter = document.getElementById("targetMetricFilter");
const targetSearch = document.getElementById("targetSearch");

const targetsTableBody = document.getElementById("targetsTableBody");
const targetsEmpty = document.getElementById("targetsEmpty");
const leaderboardList = document.getElementById("leaderboardList");
const leaderboardEmpty = document.getElementById("leaderboardEmpty");

const targetModalOverlay = document.getElementById("targetModalOverlay");
const targetForm = document.getElementById("targetForm");
const targetModalTitle = document.getElementById("targetModalTitle");

const targetEmployeeName = document.getElementById("targetEmployeeName");
const targetEmployeeId = document.getElementById("targetEmployeeId");
const targetFormMonth = document.getElementById("targetFormMonth");

const targetLeads = document.getElementById("targetLeads");
const achievedLeads = document.getElementById("achievedLeads");

const targetMerchants = document.getElementById("targetMerchants");
const achievedMerchants = document.getElementById("achievedMerchants");

const targetDeals = document.getElementById("targetDeals");
const achievedDeals = document.getElementById("achievedDeals");

const targetSalesValue = document.getElementById("targetSalesValue");
const achievedSalesValue = document.getElementById("achievedSalesValue");

const targetRemarks = document.getElementById("targetRemarks");

const targetToast = document.getElementById("targetToast");

const metricConfig = {
    leads: {
        label: "Leads",
        targetKey: "leadsTarget",
        achievedKey: "leadsAchieved",
        decimals: false
    },

    merchants: {
        label: "Merchants",
        targetKey: "merchantsTarget",
        achievedKey: "merchantsAchieved",
        decimals: false
    },

    deals: {
        label: "Deals Closed",
        targetKey: "dealsTarget",
        achievedKey: "dealsAchieved",
        decimals: false
    },

    salesValue: {
        label: "Sales Value",
        targetKey: "salesValueTarget",
        achievedKey: "salesValueAchieved",
        decimals: true
    }
};

/* UTILITIES */

function getLocalMonth() {
    const now = new Date();

    return [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0")
    ].join("-");
}

// Kept for older callers: the backend saves immediately.
function saveTargetsData() {}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => {
        const map = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return map[char];
    });
}

function formatNumber(value, decimals = false) {
    const number = Number(value || 0);

    return number.toLocaleString("en-US", {
        minimumFractionDigits: decimals && number % 1 !== 0 ? 2 : 0,
        maximumFractionDigits: decimals ? 2 : 0
    });
}

function getMetricValues(record, metric) {
    const config = metricConfig[metric];

    return {
        target: Number(record[config.targetKey] || 0),
        achieved: Number(record[config.achievedKey] || 0)
    };
}

function getAchievementPercentage(target, achieved) {
    if (target <= 0) return 0;

    return (achieved / target) * 100;
}

function getStatus(percentage, target) {
    if (target <= 0) {
        return {
            label: "No Target",
            className: "no-target"
        };
    }

    if (percentage >= 100) {
        return {
            label: "Completed",
            className: "completed"
        };
    }

    if (percentage >= 75) {
        return {
            label: "On Track",
            className: "on-track"
        };
    }

    return {
        label: "Behind",
        className: "behind"
    };
}

function getFilteredTargets() {
    const month = targetMonthFilter.value;
    const search = targetSearch.value.trim().toLowerCase();

    return targetsData.filter(record => {
        const matchesMonth = !month || record.month === month;

        const matchesSearch =
            !search ||
            record.employeeName.toLowerCase().includes(search) ||
            (record.employeeId || "").toLowerCase().includes(search);

        return matchesMonth && matchesSearch;
    });
}

/* TOAST */

let targetToastTimeout;

function showTargetToast(message) {
    targetToast.textContent = message;
    targetToast.classList.add("show");

    clearTimeout(targetToastTimeout);

    targetToastTimeout = setTimeout(() => {
        targetToast.classList.remove("show");
    }, 3000);
}

/* MODAL */

function openTargetModal(record = null) {
    editingTargetId = record ? record.id : null;

    targetForm.reset();

    targetModalTitle.textContent = record
        ? "Edit Monthly Target"
        : "Assign Monthly Target";

    targetFormMonth.value = record
        ? record.month
        : targetMonthFilter.value || getLocalMonth();

    if (record) {
        targetEmployeeName.value = record.employeeName || "";
        targetEmployeeId.value = record.employeeId || "";

        targetLeads.value = record.leadsTarget || 0;
        achievedLeads.value = record.leadsAchieved || 0;

        targetMerchants.value = record.merchantsTarget || 0;
        achievedMerchants.value = record.merchantsAchieved || 0;

        targetDeals.value = record.dealsTarget || 0;
        achievedDeals.value = record.dealsAchieved || 0;

        targetSalesValue.value = record.salesValueTarget || 0;
        achievedSalesValue.value = record.salesValueAchieved || 0;

        targetRemarks.value = record.remarks || "";
    } else {
        targetLeads.value = 0;
        achievedLeads.value = 0;

        targetMerchants.value = 0;
        achievedMerchants.value = 0;

        targetDeals.value = 0;
        achievedDeals.value = 0;

        targetSalesValue.value = 0;
        achievedSalesValue.value = 0;
    }

    targetModalOverlay.removeAttribute("hidden");
    targetModalOverlay.classList.remove("hidden");
}

function closeTargetModal() {
    targetModalOverlay.classList.add("hidden");
    targetModalOverlay.setAttribute("hidden", "");

    editingTargetId = null;
}

document.getElementById("addTargetButton")
    .addEventListener("click", () => openTargetModal());

document.getElementById("emptyAddTargetButton")
    .addEventListener("click", () => openTargetModal());

document.getElementById("closeTargetModal")
    .addEventListener("click", closeTargetModal);

document.getElementById("cancelTargetForm")
    .addEventListener("click", closeTargetModal);

targetModalOverlay.addEventListener("click", event => {
    if (event.target === targetModalOverlay) {
        closeTargetModal();
    }
});

/* FORM SUBMISSION */

targetForm.addEventListener("submit", async event => {
    event.preventDefault();

    const employeeName = targetEmployeeName.value.trim();
    const employeeId = targetEmployeeId.value.trim();
    const month = targetFormMonth.value;

    if (!employeeName || !month) {
        showTargetToast("Please fill all required fields.");
        return;
    }

    const duplicate = targetsData.find(record => {
        if (record.id === editingTargetId) return false;

        const sameMonth = record.month === month;

        const sameEmployeeId =
            employeeId &&
            record.employeeId &&
            record.employeeId.toLowerCase() === employeeId.toLowerCase();

        const sameName =
            record.employeeName.toLowerCase() === employeeName.toLowerCase();

        return sameMonth && (sameEmployeeId || sameName);
    });

    if (duplicate) {
        showTargetToast(
            "This employee already has a target for this month."
        );
        return;
    }

    // Employee ID (code) wins; otherwise match the typed name to a user.
    let who = null;
    if (employeeId) {
        who = { employeeId };
    } else {
        const match = targetEmployees.find(u => u.name.toLowerCase() === employeeName.toLowerCase());
        if (match) who = { userId: match.id };
    }
    if (!who) {
        showTargetToast(`No employee named "${employeeName}". Pick one from the suggestions or enter the Employee ID.`);
        return;
    }

    const record = {
        ...who,
        month,

        leadsTarget: Number(targetLeads.value || 0),
        leadsAchieved: Number(achievedLeads.value || 0),

        merchantsTarget: Number(targetMerchants.value || 0),
        merchantsAchieved: Number(achievedMerchants.value || 0),

        dealsTarget: Number(targetDeals.value || 0),
        dealsAchieved: Number(achievedDeals.value || 0),

        salesValueTarget: Number(targetSalesValue.value || 0),
        salesValueAchieved: Number(achievedSalesValue.value || 0),

        remarks: targetRemarks.value.trim()
    };

    try {
        if (editingTargetId) {
            await targetsApi.patch(`/targets/${encodeURIComponent(editingTargetId)}`, record);
            showTargetToast("Target updated successfully.");
        } else {
            await targetsApi.post("/targets", record);
            showTargetToast("Target assigned successfully.");
        }
        closeTargetModal();
        await loadTargetsData();
        renderTargets();
    } catch (error) {
        showTargetToast(targetsApi.errorMessage(error));
    }
});

/* TABLE ACTIONS */

function editTarget(id) {
    const record = targetsData.find(item => item.id === id);

    if (record) {
        openTargetModal(record);
    }
}

async function deleteTarget(id) {
    const record = targetsData.find(item => item.id === id);

    if (!record) return;

    const confirmed = confirm(
        `Delete target for ${record.employeeName}?`
    );

    if (!confirmed) return;

    try {
        await targetsApi.del(`/targets/${encodeURIComponent(id)}`);
        targetsData = targetsData.filter(item => item.id !== id);
        renderTargets();
        showTargetToast("Target deleted successfully.");
    } catch (error) {
        showTargetToast(targetsApi.errorMessage(error));
    }
}

/* TABLE RENDERING */

function renderTargetsTable(records) {
    const metric = targetMetricFilter.value;
    const config = metricConfig[metric];

    targetsTableBody.innerHTML = "";

    if (!records.length) {
        targetsEmpty.classList.remove("hidden");
        return;
    }

    targetsEmpty.classList.add("hidden");

    const sortedRecords = [...records].sort((a, b) =>
        a.employeeName.localeCompare(b.employeeName)
    );

    sortedRecords.forEach(record => {
        const values = getMetricValues(record, metric);

        const percentage = getAchievementPercentage(
            values.target,
            values.achieved
        );

        const status = getStatus(percentage, values.target);

        const progressWidth = Math.min(percentage, 100);

        const salesTarget = Number(record.salesValueTarget || 0);
        const salesAchieved = Number(record.salesValueAchieved || 0);

        const row = document.createElement("tr");

        row.innerHTML = `
            <td>
                <div class="target-employee-cell">
                    <strong>${escapeHTML(record.employeeName)}</strong>
                    <small>${escapeHTML(record.employeeId || "No ID")}</small>
                </div>
            </td>

            <td>${escapeHTML(record.month)}</td>

            <td>
                ${formatNumber(record.leadsAchieved)}
                /
                ${formatNumber(record.leadsTarget)}
            </td>

            <td>
                ${formatNumber(record.merchantsAchieved)}
                /
                ${formatNumber(record.merchantsTarget)}
            </td>

            <td>
                ${formatNumber(record.dealsAchieved)}
                /
                ${formatNumber(record.dealsTarget)}
            </td>

            <td>
                $${formatNumber(salesAchieved, true)}
                /
                $${formatNumber(salesTarget, true)}
            </td>

            <td>
                <div class="target-employee-cell">
                    <strong>${formatNumber(values.achieved, config.decimals)}</strong>
                    <small>Target: ${formatNumber(values.target, config.decimals)}</small>
                </div>
            </td>

            <td>
                <div class="target-achievement-cell">
                    <strong>${percentage.toFixed(1)}%</strong>
                    <div class="target-mini-progress">
                        <div style="width:${progressWidth}%"></div>
                    </div>
                </div>
            </td>

            <td>
                <span class="target-status-badge ${status.className}">
                    ${status.label}
                </span>
            </td>

            <td>
                <div class="target-action-buttons">
                    ${targetsApi.can("targets", "edit") ? `<button class="target-action-btn"
                        title="Edit"
                        onclick="editTarget('${record.id}')">✎</button>` : ""}

                    ${targetsApi.can("targets", "delete") ? `<button class="target-action-btn delete"
                        title="Delete"
                        onclick="deleteTarget('${record.id}')">×</button>` : ""}
                </div>
            </td>
        `;

        targetsTableBody.appendChild(row);
    });
}

/* LEADERBOARD */

function renderLeaderboard(records) {
    const metric = targetMetricFilter.value;
    const config = metricConfig[metric];

    leaderboardList.innerHTML = "";

    const rankedRecords = records
        .map(record => {
            const values = getMetricValues(record, metric);

            return {
                ...record,
                metricTarget: values.target,
                metricAchieved: values.achieved,
                percentage: getAchievementPercentage(
                    values.target,
                    values.achieved
                )
            };
        })
        .filter(record => record.metricTarget > 0)
        .sort((a, b) => {
            if (b.percentage !== a.percentage) {
                return b.percentage - a.percentage;
            }

            return b.metricAchieved - a.metricAchieved;
        });

    if (!rankedRecords.length) {
        leaderboardEmpty.classList.remove("hidden");
        return;
    }

    leaderboardEmpty.classList.add("hidden");

    rankedRecords.forEach((record, index) => {
        const width = Math.min(record.percentage, 100);

        const item = document.createElement("div");

        item.className = "leaderboard-item";

        item.innerHTML = `
            <div class="leaderboard-rank">
                ${index + 1}
            </div>

            <div class="leaderboard-employee">
                ${escapeHTML(record.employeeName)}
                <small>${escapeHTML(record.employeeId || "No ID")}</small>
            </div>

            <div class="leaderboard-progress">
                <div class="leaderboard-progress-top">
                    <span>
                        ${formatNumber(record.metricAchieved, config.decimals)}
                        /
                        ${formatNumber(record.metricTarget, config.decimals)}
                    </span>
                    <span>${config.label}</span>
                </div>

                <div class="leaderboard-progress-bar">
                    <div style="width:${width}%"></div>
                </div>
            </div>

            <div class="leaderboard-percent">
                ${record.percentage.toFixed(1)}%
            </div>
        `;

        leaderboardList.appendChild(item);
    });
}

/* SUMMARY */

function renderSummary(records) {
    const metric = targetMetricFilter.value;
    const config = metricConfig[metric];

    const totalTarget = records.reduce((sum, record) => {
        return sum + Number(record[config.targetKey] || 0);
    }, 0);

    const totalAchieved = records.reduce((sum, record) => {
        return sum + Number(record[config.achievedKey] || 0);
    }, 0);

    const remaining = Math.max(totalTarget - totalAchieved, 0);

    const percentage = totalTarget > 0
        ? (totalAchieved / totalTarget) * 100
        : 0;

    document.getElementById("totalTargetValue").textContent =
        formatNumber(totalTarget, config.decimals);

    document.getElementById("totalAchievedValue").textContent =
        formatNumber(totalAchieved, config.decimals);

    document.getElementById("totalRemainingValue").textContent =
        formatNumber(remaining, config.decimals);

    document.getElementById("totalAchievementPercent").textContent =
        percentage.toFixed(1) + "%";

    document.getElementById("totalTargetLabel").textContent =
        config.label + " target";

    document.getElementById("teamProgressFill").style.width =
        Math.min(percentage, 100) + "%";
}

/* MAIN RENDER */

function renderTargets() {
    const filteredRecords = getFilteredTargets();

    renderSummary(filteredRecords);
    renderLeaderboard(filteredRecords);
    renderTargetsTable(filteredRecords);

    document.getElementById("targetRecordCount").textContent =
        filteredRecords.length + " records";

    document.getElementById("targetsTableFooter").textContent =
        `Showing ${filteredRecords.length} records`;
}

/* FILTERS */

targetMonthFilter.addEventListener("change", renderTargets);
targetMetricFilter.addEventListener("change", renderTargets);
targetSearch.addEventListener("input", renderTargets);

document.getElementById("clearTargetFilters")
    .addEventListener("click", () => {
        targetMonthFilter.value = getLocalMonth();
        targetMetricFilter.value = "merchants";
        targetSearch.value = "";

        renderTargets();
    });

/* INITIALIZATION */

targetMonthFilter.value = getLocalMonth();
targetFormMonth.value = getLocalMonth();

document.getElementById("logoutButton")
    ?.addEventListener("click", () => targetsApi.logout());

renderTargets();
setupTargetEmployees();
loadTargetsData().then(renderTargets);
