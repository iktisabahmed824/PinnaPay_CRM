/* ==========================================
   PINNAPAY CRM - ATTENDANCE MODULE
========================================== */

const ATTENDANCE_KEY = "pinnapay_attendance_v1";

let attendanceRecords = JSON.parse(
    localStorage.getItem(ATTENDANCE_KEY) || "[]"
);

let editingAttendanceId = null;

const attendanceToday = new Date().toISOString().split("T")[0];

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
   STORAGE
========================================== */

function saveAttendance() {
    localStorage.setItem(
        ATTENDANCE_KEY,
        JSON.stringify(attendanceRecords)
    );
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

    setTimeout(() => {
        attendanceToast.classList.remove("show");
    }, 2500);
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

        return employeeMatch && dateMatch && statusMatch;
    });

    filteredRecords.sort((a, b) => b.date.localeCompare(a.date));

    if (filteredRecords.length === 0) {

        attendanceTableBody.innerHTML = "";

        const emptyState = document.getElementById("attendanceEmptyState");

        if (emptyState) {
            emptyState.style.display = "block";
        }

    } else {

        const emptyState = document.getElementById("attendanceEmptyState");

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
                            <button
                                class="attendance-edit-btn"
                                onclick="editAttendance('${record.id}')">
                                Edit
                            </button>

                            <button
                                class="attendance-delete-btn"
                                onclick="deleteAttendance('${record.id}')">
                                Delete
                            </button>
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
   STATS
========================================== */

function updateAttendanceStats() {

    const todayRecords = attendanceRecords.filter(
        record => record.date === attendanceToday
    );

    const present = todayRecords.filter(
        record => record.status === "Present"
    ).length;

    const late = todayRecords.filter(
        record => record.status === "Late"
    ).length;

    const absent = todayRecords.filter(
        record => record.status === "Absent"
    ).length;

    const totalEmployeesElement =
        document.getElementById("attendanceTotalEmployees");

    const presentElement =
        document.getElementById("attendancePresent");

    const lateElement =
        document.getElementById("attendanceLate");

    const absentElement =
        document.getElementById("attendanceAbsent");

    if (totalEmployeesElement) {
        totalEmployeesElement.textContent =
            new Set(attendanceRecords.map(record => record.employeeId || record.employee)).size;
    }

    if (presentElement) presentElement.textContent = present;
    if (lateElement) lateElement.textContent = late;
    if (absentElement) absentElement.textContent = absent;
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

function openAttendanceModal() {
    editingAttendanceId = null;
    attendanceForm?.reset();

    if (attendanceModalTitle) {
        attendanceModalTitle.textContent = "Add Attendance";
    }

    if (attendanceFormDate) {
        attendanceFormDate.value = attendanceToday;
    }

    attendanceModalOverlay?.removeAttribute("hidden");
    attendanceModalOverlay?.classList.add("active");
}

function closeAttendanceModalFunction() {
    attendanceModalOverlay?.classList.remove("active");
    attendanceModalOverlay?.setAttribute("hidden", "");

    editingAttendanceId = null;
}

/* ==========================================
   ADD / UPDATE
========================================== */

attendanceForm?.addEventListener("submit", function (event) {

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

    const duplicate = attendanceRecords.some(record =>
        record.employeeId === employeeId &&
        record.date === date &&
        record.id !== editingAttendanceId &&
        employeeId !== ""
    );

    if (duplicate) {
        showAttendanceToast("Attendance already exists for this employee and date.");
        return;
    }

    if (editingAttendanceId) {

        const recordIndex = attendanceRecords.findIndex(
            record => record.id === editingAttendanceId
        );

        if (recordIndex !== -1) {

            attendanceRecords[recordIndex] = {
                ...attendanceRecords[recordIndex],
                employee,
                employeeId,
                date,
                checkIn,
                checkOut,
                status,
                remarks
            };
        }

        showAttendanceToast("Attendance updated successfully.");

    } else {

        const newRecord = {
            id: Date.now().toString(),
            employee,
            employeeId,
            date,
            checkIn,
            checkOut,
            status,
            remarks,
            createdAt: new Date().toISOString()
        };

        attendanceRecords.push(newRecord);

        showAttendanceToast("Attendance added successfully.");
    }

    saveAttendance();
    renderAttendance();
    closeAttendanceModalFunction();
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

    attendanceModalOverlay?.classList.add("active");
};

/* ==========================================
   DELETE
========================================== */

window.deleteAttendance = function (id) {

    const confirmed = confirm(
        "Are you sure you want to delete this attendance record?"
    );

    if (!confirmed) return;

    attendanceRecords = attendanceRecords.filter(
        record => record.id !== id
    );

    saveAttendance();
    renderAttendance();

    showAttendanceToast("Attendance deleted.");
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
    ?.addEventListener("click", function () {

        attendanceRecords = JSON.parse(
            localStorage.getItem(ATTENDANCE_KEY) || "[]"
        );

        renderAttendance();

        showAttendanceToast("Attendance refreshed.");
    });

attendanceModalOverlay?.addEventListener("click", function (event) {

    if (event.target === attendanceModalOverlay) {
        closeAttendanceModalFunction();
    }
});

/* ==========================================
   INITIALIZATION
========================================== */

renderAttendance();