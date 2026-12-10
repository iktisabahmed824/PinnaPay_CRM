/* AGENT ATTENDANCE — agent copy of js/manager-attendance.js (pages/agent/attendance.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */
/* ==========================================
   PINNAPAY CRM - ATTENDANCE MODULE
   (manual entries saved in the backend; ZKTeco sync comes later)
========================================== */

const attendanceApi = window.PinnaPayAPI;

let attendanceRecords = [];
let attendanceStats = null;
let attendanceEmployees = [];

let editingAttendanceId = null;

// local "today" (not UTC), so the cards match the office day
const attendanceToday = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
})();

/* ==========================================
   ELEMENTS
========================================== */

const attendanceTableBody = document.getElementById("attendanceTableBody");
const attendanceSearch = document.getElementById("attendanceSearch");
const attendanceDateFilter = document.getElementById("attendanceDateFilter");
const attendanceStatusFilter = document.getElementById("attendanceStatusFilter");

const attendanceModalOverlay = document.getElementById("attendanceModalOverlay");
const attendanceForm = document.getElementById("attendanceForm");

const attendanceModalTitle = document.getElementById("attendanceModalTitle");

const attendanceEmployee = document.getElementById("attendanceEmployee");
const attendanceEmployeeId = document.getElementById("attendanceEmployeeId");
const attendanceFormDate = document.getElementById("attendanceFormDate");
const attendanceCheckIn = document.getElementById("attendanceCheckIn");
const attendanceCheckOut = document.getElementById("attendanceCheckOut");
const attendanceFormStatus = document.getElementById("attendanceFormStatus");
const attendanceRemarks = document.getElementById("attendanceRemarks");

const attendanceToast = document.getElementById("attendanceToast");

/* ==========================================
   DATA
========================================== */

async function loadAttendance() {
    const all = [];
    let page = 1;
    let stats = null;
    for (;;) {
        const res = await attendanceApi.get("/attendance", { page, pageSize: 500, statsDate: attendanceToday });
        all.push(...res.data);
        stats = res.stats;
        if (all.length >= res.total || res.data.length === 0) break;
        page += 1;
    }
    attendanceRecords = all;
    attendanceStats = stats;
}

async function reloadAttendance(message) {
    try {
        await loadAttendance();
        if (message) showAttendanceToast(message);
    } catch (error) {
        showAttendanceToast(attendanceApi.errorMessage(error));
    }
    renderAttendance();
}

// Employee name box keeps its look; suggestions + auto-filled Employee ID.
async function setupEmployeeSuggestions() {
    try {
        attendanceEmployees = await attendanceApi.lookupUsers();
    } catch {
        attendanceEmployees = [];
    }
    if (!attendanceEmployee) return;

    let list = document.getElementById("attendanceEmployeeList");
    if (!list) {
        list = document.createElement("datalist");
        list.id = "attendanceEmployeeList";
        document.body.appendChild(list);
    }
    list.innerHTML = attendanceEmployees
        .map(u => `<option value="${attendanceEscape(u.name)}"></option>`)
        .join("");
    attendanceEmployee.setAttribute("list", "attendanceEmployeeList");
    attendanceEmployee.setAttribute("autocomplete", "off");

    attendanceEmployee.addEventListener("change", () => {
        const match = attendanceEmployees.find(
            u => u.name.toLowerCase() === attendanceEmployee.value.trim().toLowerCase()
        );
        if (match && match.employeeCode && attendanceEmployeeId && !attendanceEmployeeId.value) {
            attendanceEmployeeId.value = match.employeeCode;
        }
    });
}

/* ==========================================
   HELPERS
========================================== */

function attendanceEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[char]));
}

function calculateWorkingHours(checkIn, checkOut) {
    if (!checkIn || !checkOut) return "-";

    const start = checkIn.split(":").map(Number);
    const end = checkOut.split(":").map(Number);

    let minutes =
        (end[0] * 60 + end[1]) -
        (start[0] * 60 + start[1]);

    if (minutes < 0) minutes += 24 * 60;

    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    return `${hours}h ${remainingMinutes}m`;
}

function formatAttendanceDate(date) {
    if (!date) return "-";

    const parts = date.split("-");

    if (parts.length !== 3) return date;

    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function showAttendanceToast(message) {
    if (!attendanceToast) return;

    attendanceToast.textContent = message;
    attendanceToast.classList.add("show");

    clearTimeout(showAttendanceToast.timer);
    showAttendanceToast.timer = setTimeout(() => {
        attendanceToast.classList.remove("show");
    }, 2800);
}

/* ==========================================
   RENDER TABLE
========================================== */

function renderAttendance() {
    if (!attendanceTableBody) return;

    const searchValue = attendanceSearch?.value
        .trim()
        .toLowerCase() || "";

    const selectedDate = attendanceDateFilter?.value || "";
    const selectedStatus = attendanceStatusFilter?.value || "";

    let filteredRecords = attendanceRecords.filter(record => {

        const employeeMatch =
            (record.employee || "").toLowerCase().includes(searchValue) ||
            (record.employeeId || "").toLowerCase().includes(searchValue);

        const dateMatch =
            !selectedDate || record.date === selectedDate;

        const statusMatch =
            !selectedStatus || record.status === selectedStatus;

        const selectedPerson = typeof selectedAttendancePerson === "function" ? selectedAttendancePerson() : "";
        const personMatch = !selectedPerson || record.userId === selectedPerson;

        return employeeMatch && dateMatch && statusMatch && personMatch;
    });

    filteredRecords.sort((a, b) => b.date.localeCompare(a.date));

    const emptyState = document.getElementById("attendanceEmptyState");

    if (filteredRecords.length === 0) {

        attendanceTableBody.innerHTML = "";

        if (emptyState) {
            emptyState.style.display = "block";
        }

    } else {

        if (emptyState) {
            emptyState.style.display = "none";
        }

        attendanceTableBody.innerHTML = filteredRecords.map(record => {

            let statusClass = "status-present";

            if (record.status === "Late") statusClass = "status-late";
            if (record.status === "Absent") statusClass = "status-absent";
            if (record.status === "Leave") statusClass = "status-leave";

            return `
                <tr>
                    <td>
                        <div class="attendance-employee-cell">
                            <strong>${attendanceEscape(record.employee)}</strong>
                            <small>${attendanceEscape(record.employeeId || "")}</small>
                        </div>
                    </td>

                    <td>${formatAttendanceDate(record.date)}</td>

                    <td>${attendanceEscape(record.checkIn || "-")}</td>

                    <td>${attendanceEscape(record.checkOut || "-")}</td>

                    <td>
                        ${calculateWorkingHours(record.checkIn, record.checkOut)}
                    </td>

                    <td>
                        <span class="attendance-status ${statusClass}">
                            ${attendanceEscape(record.status)}
                        </span>
                    </td>

                    <td>${attendanceEscape(record.remarks || "-")}</td>

                    <td>
                        <div class="attendance-actions">
                            ${attendanceApi.can("attendance", "edit") ? `<button
                                class="attendance-edit-btn"
                                onclick="editAttendance('${attendanceEscape(record.id)}')">
                                Edit
                            </button>` : ""}

                            ${attendanceApi.can("attendance", "delete") ? `<button
                                class="attendance-delete-btn"
                                onclick="deleteAttendance('${attendanceEscape(record.id)}')">
                                Delete
                            </button>` : ""}
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    }

    updateAttendanceStats();
    updateAttendanceRecordCount(filteredRecords.length);
}

/* ==========================================
   STATS (today, from the backend)
========================================== */

function updateAttendanceStats() {
    const stats = attendanceStats || { totalEmployees: 0, present: 0, late: 0, absent: 0 };

    const totalEmployeesElement = document.getElementById("attendanceTotalEmployees");
    const presentElement = document.getElementById("attendancePresent");
    const lateElement = document.getElementById("attendanceLate");
    const absentElement = document.getElementById("attendanceAbsent");

    if (totalEmployeesElement) totalEmployeesElement.textContent = stats.totalEmployees;
    if (presentElement) presentElement.textContent = stats.present;
    if (lateElement) lateElement.textContent = stats.late;
    if (absentElement) absentElement.textContent = stats.absent;
}

/* ==========================================
   RECORD COUNT
========================================== */

function updateAttendanceRecordCount(count) {

    const recordCount =
        document.getElementById("attendanceRecordCount");

    const tableFooter =
        document.getElementById("attendanceTableFooter");

    if (recordCount) {
        recordCount.textContent = `${count} Records`;
    }

    if (tableFooter) {
        tableFooter.textContent = `${count} attendance records`;
    }
}

/* ==========================================
   MODAL
========================================== */

function showAttendanceModal() {
    attendanceModalOverlay?.removeAttribute("hidden");
    attendanceModalOverlay?.classList.add("active");
}

function openAttendanceModal() {
    editingAttendanceId = null;
    attendanceForm?.reset();

    if (attendanceModalTitle) {
        attendanceModalTitle.textContent = "Add Attendance";
    }

    if (attendanceFormDate) {
        attendanceFormDate.value = attendanceToday;
    }

    showAttendanceModal();
}

function closeAttendanceModalFunction() {
    attendanceModalOverlay?.classList.remove("active");
    attendanceModalOverlay?.setAttribute("hidden", "");

    editingAttendanceId = null;
}

/* ==========================================
   ADD / UPDATE
========================================== */

// Employee ID (code) wins; otherwise match the typed name to a user.
function resolveEmployee(name, code) {
    if (code) return { employeeId: code };
    const match = attendanceEmployees.find(u => u.name.toLowerCase() === name.toLowerCase());
    return match ? { userId: match.id } : null;
}

attendanceForm?.addEventListener("submit", async function (event) {

    event.preventDefault();

    const employee = attendanceEmployee.value.trim();
    const employeeId = attendanceEmployeeId.value.trim();
    const date = attendanceFormDate.value;
    const checkIn = attendanceCheckIn.value;
    const checkOut = attendanceCheckOut.value;
    const status = attendanceFormStatus.value;
    const remarks = attendanceRemarks.value.trim();

    if (!employee || !date || !status) {
        showAttendanceToast("Please complete required fields.");
        return;
    }

    const who = resolveEmployee(employee, employeeId);
    if (!who) {
        showAttendanceToast(`No employee named "${employee}". Pick one from the suggestions or enter the Employee ID.`);
        return;
    }

    const body = { ...who, date, checkIn, checkOut, status, remarks };

    try {
        if (editingAttendanceId) {
            await attendanceApi.patch(`/attendance/${encodeURIComponent(editingAttendanceId)}`, body);
            closeAttendanceModalFunction();
            await reloadAttendance("Attendance updated successfully.");
        } else {
            await attendanceApi.post("/attendance", body);
            closeAttendanceModalFunction();
            await reloadAttendance("Attendance added successfully.");
        }
    } catch (error) {
        showAttendanceToast(attendanceApi.errorMessage(error));
    }
});

/* ==========================================
   EDIT
========================================== */

window.editAttendance = function (id) {

    const record = attendanceRecords.find(
        record => record.id === id
    );

    if (!record) return;

    editingAttendanceId = id;

    attendanceEmployee.value = record.employee || "";
    attendanceEmployeeId.value = record.employeeId || "";
    attendanceFormDate.value = record.date || "";
    attendanceCheckIn.value = record.checkIn || "";
    attendanceCheckOut.value = record.checkOut || "";
    attendanceFormStatus.value = record.status || "Present";
    attendanceRemarks.value = record.remarks || "";

    if (attendanceModalTitle) {
        attendanceModalTitle.textContent = "Edit Attendance";
    }

    showAttendanceModal();
};

/* ==========================================
   DELETE
========================================== */

window.deleteAttendance = async function (id) {

    const confirmed = confirm(
        "Are you sure you want to delete this attendance record?"
    );

    if (!confirmed) return;

    try {
        await attendanceApi.del(`/attendance/${encodeURIComponent(id)}`);
        await reloadAttendance("Attendance deleted.");
    } catch (error) {
        showAttendanceToast(attendanceApi.errorMessage(error));
    }
};

/* ==========================================
   FILTERS
========================================== */

attendanceSearch?.addEventListener("input", renderAttendance);

attendanceDateFilter?.addEventListener("change", renderAttendance);

attendanceStatusFilter?.addEventListener("change", renderAttendance);

document.getElementById("clearAttendanceFilters")
    ?.addEventListener("click", function () {

        if (attendanceSearch) attendanceSearch.value = "";
        if (attendanceDateFilter) attendanceDateFilter.value = "";
        if (attendanceStatusFilter) attendanceStatusFilter.value = "";

        renderAttendance();
    });

/* ==========================================
   BUTTONS
========================================== */

document.getElementById("addAttendanceButton")
    ?.addEventListener("click", openAttendanceModal);

document.getElementById("closeAttendanceModal")
    ?.addEventListener("click", closeAttendanceModalFunction);

document.getElementById("cancelAttendanceForm")
    ?.addEventListener("click", closeAttendanceModalFunction);

document.getElementById("refreshAttendance")
    ?.addEventListener("click", () => reloadAttendance("Attendance refreshed."));

attendanceModalOverlay?.addEventListener("click", function (event) {

    if (event.target === attendanceModalOverlay) {
        closeAttendanceModalFunction();
    }
});

document.getElementById("logoutButton")
    ?.addEventListener("click", () => attendanceApi.logout());

/* ==========================================
   INITIALIZATION
========================================== */

// Without access the page shows "Access denied"; don't load anything.
if (attendanceApi.can("attendance", "view")) {
    renderAttendance();
    setupEmployeeSuggestions();
    reloadAttendance();
}


/* ==========================================
   PERSON FILTER + ATTENDANCE REPORT (EXPORT)
   Admin: any one, several or all agents/managers.
   Manager / agent: the API only returns their own records.
========================================== */

const attendanceIsAdmin =
    String((attendanceApi.getSession() || {}).role || "").toLowerCase() === "admin";
let attendancePeople = []; // [{ id, name, role }]

async function setupAttendancePeople() {
    if (!attendanceIsAdmin) return;
    try {
        const users = await attendanceApi.lookupUsers();
        attendancePeople = users
            .filter(u => u.role === "Agent" || u.role === "Manager")
            .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
    } catch {
        attendancePeople = [];
    }

    const filter = document.getElementById("attendancePersonFilter");
    if (filter) {
        const group = (label, role) => {
            const people = attendancePeople.filter(p => p.role === role);
            return people.length
                ? `<optgroup label="${label}">${people.map(p =>
                    `<option value="${attendanceEscape(p.id)}">${attendanceEscape(p.name)}</option>`).join("")}</optgroup>`
                : "";
        };
        filter.innerHTML = '<option value="">All Agents &amp; Managers</option>' +
            group("Managers", "Manager") + group("Agents", "Agent");
        filter.hidden = false;
        filter.closest(".attendance-toolbar")?.classList.add("has-person-filter");
        filter.addEventListener("change", renderAttendance);
    }

    renderReportPeople();
}

function selectedAttendancePerson() {
    const filter = document.getElementById("attendancePersonFilter");
    return filter && !filter.hidden ? filter.value : "";
}

function renderReportPeople() {
    const list = document.getElementById("attendanceReportList");
    if (!list) return;
    const term = (document.getElementById("attendanceReportSearch")?.value || "").trim().toLowerCase();
    const checked = new Set([...list.querySelectorAll("input:checked")].map(i => i.value));
    list.innerHTML = attendancePeople
        .filter(p => !term || p.name.toLowerCase().includes(term))
        .map(p => `
            <label class="attendance-report-check">
                <input type="checkbox" value="${attendanceEscape(p.id)}" ${checked.has(p.id) ? "checked" : ""}>
                ${attendanceEscape(p.name)} <small>${attendanceEscape(p.role)}</small>
            </label>`)
        .join("") || '<p class="attendance-report-hint">No one found.</p>';
}

function openAttendanceReport() {
    const overlay = document.getElementById("attendanceReportOverlay");
    if (!overlay) return;
    document.getElementById("attendanceReportPeopleGroup").hidden = !attendanceIsAdmin;
    document.getElementById("attendanceReportHint").textContent = attendanceIsAdmin
        ? "Excel file with each day's check-in, check-out, working hours and status."
        : "Excel file of your own attendance: check-in, check-out, working hours and status.";
    const person = selectedAttendancePerson();
    if (attendanceIsAdmin && person) {
        document.getElementById("attendanceReportAll").checked = false;
        renderReportPeople();
        document.querySelectorAll("#attendanceReportList input").forEach(i => { i.checked = i.value === person; });
    }
    overlay.removeAttribute("hidden");
    overlay.classList.add("active");
}

function closeAttendanceReport() {
    const overlay = document.getElementById("attendanceReportOverlay");
    overlay?.classList.remove("active");
    overlay?.setAttribute("hidden", "");
}

async function downloadAttendanceReport(event) {
    event.preventDefault();
    const query = {};
    const from = document.getElementById("attendanceReportFrom").value;
    const to = document.getElementById("attendanceReportTo").value;
    if (from) query.from = from;
    if (to) query.to = to;
    if (from && to && from > to) {
        showAttendanceToast("'From' date must be before 'To' date.");
        return;
    }
    if (attendanceIsAdmin && !document.getElementById("attendanceReportAll").checked) {
        const ids = [...document.querySelectorAll("#attendanceReportList input:checked")].map(i => i.value);
        if (!ids.length) {
            showAttendanceToast("Select at least one person, or tick 'All Agents & Managers'.");
            return;
        }
        query.userIds = ids.join(",");
    }
    try {
        await attendanceApi.download("/attendance/export", query, "pinnapay-attendance.csv");
        closeAttendanceReport();
        showAttendanceToast("Attendance report downloaded.");
    } catch (error) {
        showAttendanceToast(attendanceApi.errorMessage(error));
    }
}

document.getElementById("exportAttendanceButton")?.addEventListener("click", openAttendanceReport);
document.getElementById("closeAttendanceReport")?.addEventListener("click", closeAttendanceReport);
document.getElementById("cancelAttendanceReport")?.addEventListener("click", closeAttendanceReport);
document.getElementById("attendanceReportForm")?.addEventListener("submit", downloadAttendanceReport);
document.getElementById("attendanceReportSearch")?.addEventListener("input", renderReportPeople);
document.getElementById("attendanceReportAll")?.addEventListener("change", event => {
    if (event.target.checked) document.querySelectorAll("#attendanceReportList input").forEach(i => { i.checked = false; });
});
document.getElementById("attendanceReportList")?.addEventListener("change", event => {
    if (event.target.checked) document.getElementById("attendanceReportAll").checked = false;
});
document.getElementById("attendanceReportOverlay")?.addEventListener("click", event => {
    if (event.target.id === "attendanceReportOverlay") closeAttendanceReport();
});

if (attendanceApi.can("attendance", "view")) setupAttendancePeople();
