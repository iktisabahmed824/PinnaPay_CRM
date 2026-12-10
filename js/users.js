
/* ==========================================
   PINNAPAY CRM - USER MANAGEMENT
   WITH MANAGER TEAM ASSIGNMENT
   (data and permissions from the backend)
========================================== */

const api = window.PinnaPayAPI;

const MODULES = [
    { key: "dashboard", name: "Dashboard", icon: "▦" },
    { key: "leads", name: "Leads", icon: "♧" },
    { key: "merchants", name: "Merchants", icon: "▣" },
    { key: "devices", name: "POS Devices", icon: "▤" },
    { key: "applications", name: "Applications", icon: "▧" },
    { key: "attendance", name: "Attendance", icon: "◷" },
    { key: "dialpad", name: "Dialpad Reports", icon: "▤" },
    { key: "targets", name: "Targets & Performance", icon: "◎" },
    { key: "announcements", name: "Announcements", icon: "♢" },
    { key: "chat", name: "Team Chat", icon: "◉" },
    { key: "reports", name: "Reports", icon: "▥" },
    { key: "users", name: "User Management", icon: "♙" },
    { key: "settings", name: "Settings", icon: "⚙" },
    { key: "password", name: "Change Own Password", icon: "⚿" }
];

const ACTIONS = ["view", "create", "edit", "delete", "export"];

// Modules where only some actions exist (shown as a single checkbox).
const ONLY_ACTIONS = { password: ["edit"] };

// Filled from GET /api/users/role-defaults
let ROLE_DEFAULTS = {};
let ADMIN_ONLY = {};

/* ==========================================
   HELPERS
========================================== */

function emptyPermissions(value = false) {
    const permissions = {};
    MODULES.forEach(module => {
        permissions[module.key] = {};
        ACTIONS.forEach(action => { permissions[module.key][action] = value; });
    });
    return permissions;
}

function clonePermissions(permissions) {
    return JSON.parse(JSON.stringify(permissions));
}

function getRolePermissions(role) {
    if (role === "Admin") return emptyPermissions(true);
    return ROLE_DEFAULTS[role] ? clonePermissions(ROLE_DEFAULTS[role]) : emptyPermissions(false);
}

function isLocked(role, moduleKey, action) {
    return role !== "Admin" && ADMIN_ONLY?.[moduleKey]?.[action] === true;
}

function initials(name) {
    return String(name || "")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part[0])
        .join("")
        .toUpperCase();
}

function formatDate(date) {
    if (!date) return "—";

    return new Date(date).toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric"
    });
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[char]));
}

/* ==========================================
   DATA
========================================== */

let users = [];

async function loadUsers() {
    try {
        const res = await api.get("/users");
        users = res.data.map(user => ({
            ...user,
            assignedAgents: Array.isArray(user.assignedAgents) ? user.assignedAgents : []
        }));
    } catch (error) {
        showToast(api.errorMessage(error));
    }
}

async function loadRoleDefaults() {
    try {
        const res = await api.get("/users/role-defaults");
        ROLE_DEFAULTS = res.data;
        ADMIN_ONLY = res.adminOnly;
    } catch (error) {
        showToast(api.errorMessage(error));
    }
}

async function reloadUsers() {
    await loadUsers();
    renderUsers();
}

/* ==========================================
   DOM
========================================== */

const usersTableBody = document.getElementById("usersTableBody");
const userModalOverlay = document.getElementById("userModalOverlay");
const userForm = document.getElementById("userForm");
const userSearch = document.getElementById("userSearch");
const roleFilter = document.getElementById("roleFilter");
const statusFilter = document.getElementById("statusFilter");
const permissionsGrid = document.getElementById("permissionsGrid");
const usersEmpty = document.getElementById("usersEmpty");
const toastElement = document.getElementById("usersToast");

/* ==========================================
   MANAGER TEAM ASSIGNMENT UI
========================================== */

const teamAssignmentSection = document.createElement("section");

teamAssignmentSection.id = "teamAssignmentSection";

teamAssignmentSection.style.cssText = `
    display:none;
    margin-top:24px;
    padding:20px;
    background:#fffaf6;
    border:1px solid #f3dfd1;
    border-radius:12px;
`;

if (permissionsGrid && permissionsGrid.parentElement) {
    permissionsGrid.parentElement.insertAdjacentElement(
        "afterend",
        teamAssignmentSection
    );
}

function renderAgentAssignment(selectedAgents = []) {
    const role = document.getElementById("userRole").value;

    if (role !== "Manager") {
        teamAssignmentSection.style.display = "none";
        teamAssignmentSection.innerHTML = "";
        return;
    }

    const activeAgents = users.filter(user =>
        user.role === "Agent" &&
        user.status === "Active"
    );

    const selectedIds = selectedAgents.map(String);

    teamAssignmentSection.style.display = "block";

    teamAssignmentSection.innerHTML = `
        <div style="
            display:flex;
            justify-content:space-between;
            align-items:center;
            gap:12px;
            flex-wrap:wrap;
            margin-bottom:16px;
        ">
            <div>
                <h3 style="
                    margin:0 0 5px;
                    font-size:16px;
                    color:#14213D;
                ">Assign Team Agents</h3>

                <p style="
                    margin:0;
                    color:#87909e;
                    font-size:12px;
                ">Select agents this manager will supervise.</p>
            </div>

            <span style="
                background:#fff0e6;
                color:#FE5A01;
                padding:7px 11px;
                border-radius:20px;
                font-size:11px;
                font-weight:700;
            ">${activeAgents.length} Active Agents</span>
        </div>

        <div style="
            display:grid;
            grid-template-columns:repeat(auto-fit,minmax(220px,1fr));
            gap:10px;
        ">
            ${
                activeAgents.length
                ? activeAgents.map(agent => `
                    <label style="
                        display:flex;
                        align-items:center;
                        gap:11px;
                        padding:12px;
                        background:#fff;
                        border:1px solid #e9ebef;
                        border-radius:9px;
                        cursor:pointer;
                    ">
                        <input
                            type="checkbox"
                            name="assignedAgents"
                            value="${escapeHTML(agent.id)}"
                            ${selectedIds.includes(String(agent.id)) ? "checked" : ""}
                            style="accent-color:#FE5A01;width:16px;height:16px;"
                        >

                        <span style="
                            width:35px;
                            height:35px;
                            min-width:35px;
                            display:grid;
                            place-items:center;
                            border-radius:50%;
                            background:#fff0e6;
                            color:#FE5A01;
                            font-size:12px;
                            font-weight:700;
                        ">${escapeHTML(initials(agent.name))}</span>

                        <span style="
                            display:flex;
                            flex-direction:column;
                            gap:4px;
                            min-width:0;
                        ">
                            <strong style="
                                font-size:12px;
                                color:#14213D;
                            ">${escapeHTML(agent.name)}</strong>

                            <small style="
                                font-size:10px;
                                color:#8992a0;
                                overflow-wrap:anywhere;
                            ">${escapeHTML(agent.email)}</small>
                        </span>
                    </label>
                `).join("")
                : `
                    <div style="
                        grid-column:1/-1;
                        padding:18px;
                        text-align:center;
                        background:#fff;
                        border-radius:8px;
                        color:#8992a0;
                        font-size:13px;
                    ">
                        No active Agents found. Create or activate an Agent first.
                    </div>
                `
            }
        </div>
    `;
}

function getSelectedAgents() {
    return Array.from(
        teamAssignmentSection.querySelectorAll(
            'input[name="assignedAgents"]:checked'
        )
    ).map(input => input.value);
}

/* ==========================================
   STATS
========================================== */

function updateStats() {
    document.getElementById("totalUsers").textContent = users.length;

    document.getElementById("activeUsers").textContent =
        users.filter(user => user.status === "Active").length;

    document.getElementById("managerUsers").textContent =
        users.filter(user => user.role === "Manager").length;

    document.getElementById("agentUsers").textContent =
        users.filter(user => user.role === "Agent").length;
}

/* ==========================================
   USER TABLE
========================================== */

function renderUsers() {
    const search = userSearch.value.toLowerCase().trim();
    const selectedRole = roleFilter.value;
    const selectedStatus = statusFilter.value;

    const filteredUsers = users.filter(user => {
        const matchesSearch =
            user.name.toLowerCase().includes(search) ||
            user.email.toLowerCase().includes(search);

        const matchesRole =
            selectedRole === "all" || user.role === selectedRole;

        const matchesStatus =
            selectedStatus === "all" || user.status === selectedStatus;

        return matchesSearch && matchesRole && matchesStatus;
    });

    usersTableBody.innerHTML = "";

    filteredUsers.forEach(user => {
        const permissionCount = user.modulesCount ?? 0;

        const row = document.createElement("tr");

        row.innerHTML = `
            <td>
                <div class="user-identity">
                    <div class="user-avatar">
                        ${escapeHTML(initials(user.name))}
                    </div>

                    <div>
                        <div class="user-name">
                            ${escapeHTML(user.name)}
                        </div>

                        <div class="user-email">
                            ${escapeHTML(user.email)}
                        </div>
                    </div>
                </div>
            </td>

            <td>
                <span class="role-badge ${escapeHTML(user.role.toLowerCase())}">
                    ${escapeHTML(user.role)}
                </span>
            </td>

            <td>
                <span class="status-badge ${escapeHTML(user.status.toLowerCase())}">
                    ${escapeHTML(user.status)}
                </span>
            </td>

            <td>
                <span class="permission-badge">
                    ${permissionCount} Modules
                </span>
            </td>

            <td>${formatDate(user.createdAt)}</td>

            <td>
                <div class="user-action-buttons">
                    <button
                        class="user-action-btn"
                        title="Edit user"
                        data-action="edit"
                        data-id="${escapeHTML(user.id)}">
                        ✎
                    </button>

                    <button
                        class="user-action-btn delete"
                        title="Delete user"
                        data-action="delete"
                        data-id="${escapeHTML(user.id)}">
                        ×
                    </button>
                </div>
            </td>
        `;

        usersTableBody.appendChild(row);
    });

    usersEmpty.classList.toggle("show", filteredUsers.length === 0);

    updateStats();
}

/* ==========================================
   PERMISSION GRID
========================================== */

function renderPermissions(permissions) {
    const role = document.getElementById("userRole").value;
    permissionsGrid.innerHTML = "";

    MODULES.forEach(module => {
        const row = document.createElement("div");

        row.className = "permission-row";

        let checkboxes = "";

        ACTIONS.forEach(action => {
            if (ONLY_ACTIONS[module.key] && !ONLY_ACTIONS[module.key].includes(action)) {
                checkboxes += `<div class="permission-cell"></div>`;
                return;
            }
            const locked = isLocked(role, module.key, action);
            const checked = role === "Admin" || (!locked && permissions[module.key]?.[action] === true);

            checkboxes += `
                <div class="permission-cell">
                    <input
                        type="checkbox"
                        data-module="${module.key}"
                        data-action="${action}"
                        ${checked ? "checked" : ""}
                        ${locked || role === "Admin" ? "disabled" : ""}
                        ${locked ? 'title="Admin only — cannot be given to managers or agents"' : ""}
                    >
                </div>
            `;
        });

        row.innerHTML = `
            <div class="permission-module">
                <div class="permission-module-icon">
                    ${module.icon}
                </div>

                <span>${escapeHTML(module.name)}</span>
            </div>

            ${checkboxes}
        `;

        permissionsGrid.appendChild(row);
    });
}

/* ==========================================
   READ PERMISSIONS FROM GRID
========================================== */

function readPermissionsFromGrid() {
    const permissions = {};

    MODULES.forEach(module => {
        permissions[module.key] = {};

        ACTIONS.forEach(action => {
            const checkbox = permissionsGrid.querySelector(
                `input[data-module="${module.key}"][data-action="${action}"]`
            );

            permissions[module.key][action] =
                checkbox ? checkbox.checked && !checkbox.disabled : false;
        });
    });

    return permissions;
}

/* ==========================================
   MODAL
========================================== */

function setPasswordField(editing) {
    const label = document.getElementById("userPasswordLabel");
    const input = document.getElementById("userPassword");
    if (!input) return;
    input.value = "";
    if (label) label.textContent = editing ? "Reset Password (optional)" : "Temporary Password";
    input.placeholder = editing
        ? "Leave blank to keep the current password"
        : "At least 10 characters with letters and numbers — leave blank to auto-generate";
}

async function openModal(user = null) {
    userForm.reset();

    document.getElementById("userId").value = "";
    setPasswordField(!!user);

    if (user) {
        document.getElementById("modalTitle").textContent = "Edit User";

        document.getElementById("userId").value = user.id;
        document.getElementById("userName").value = user.name;
        document.getElementById("userEmail").value = user.email;
        document.getElementById("userRole").value = user.role;
        document.getElementById("userStatus").value = user.status;

        let permissions = getRolePermissions(user.role);
        try {
            permissions = (await api.get(`/users/${encodeURIComponent(user.id)}/permissions`)).data.permissions;
        } catch (error) {
            showToast(api.errorMessage(error));
        }

        renderPermissions(clonePermissions(permissions));
        renderAgentAssignment(user.assignedAgents || []);

    } else {
        document.getElementById("modalTitle").textContent = "Add New User";

        document.getElementById("userStatus").value = "Active";

        const role = document.getElementById("userRole").value;

        renderPermissions(getRolePermissions(role));

        renderAgentAssignment([]);
    }

    userModalOverlay.classList.add("show");
}

function closeModal() {
    userModalOverlay.classList.remove("show");
}

function showToast(message) {
    if (!toastElement) return;
    toastElement.textContent = message;
    toastElement.classList.add("show");

    clearTimeout(showToast.timer);

    showToast.timer = setTimeout(() => {
        toastElement.classList.remove("show");
    }, 3500);
}

/* ==========================================
   ROLE CHANGE
========================================== */

document.getElementById("userRole").addEventListener("change", function () {
    const role = this.value;

    renderPermissions(getRolePermissions(role));

    renderAgentAssignment([]);

    if (role === "Admin") {
        showToast("Admin role defaults to full permissions.");
    }
});

/* ==========================================
   RESET PERMISSIONS
========================================== */

document.getElementById("resetPermissions").addEventListener("click", () => {
    const role = document.getElementById("userRole").value;

    renderPermissions(getRolePermissions(role));

    showToast("Permissions reset to role defaults. Save to apply.");
});

/* ==========================================
   ADD USER
========================================== */

document.getElementById("addUserBtn").addEventListener("click", () => {
    openModal();
});

/* ==========================================
   EDIT / DELETE
========================================== */

usersTableBody.addEventListener("click", async function(event) {
    const button = event.target.closest("[data-action]");

    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    const user = users.find(item => item.id === id);

    if (!user) return;

    if (action === "edit") {
        openModal(user);
    }

    if (action === "delete") {
        const confirmed = confirm(
            `Are you sure you want to delete ${user.name}?`
        );

        if (!confirmed) return;

        try {
            await api.del(`/users/${encodeURIComponent(id)}`);
            await reloadUsers();
            showToast("User deleted successfully.");
        } catch (error) {
            showToast(api.errorMessage(error));
        }
    }
});

/* ==========================================
   SAVE USER
========================================== */

let saving = false;

userForm.addEventListener("submit", async function(event) {
    event.preventDefault();
    if (saving) return;

    const id = document.getElementById("userId").value;
    const name = document.getElementById("userName").value.trim();
    const email = document.getElementById("userEmail").value.trim();
    const role = document.getElementById("userRole").value;
    const status = document.getElementById("userStatus").value;

    if (!name || !email) {
        showToast("Please fill all required fields.");
        return;
    }

    const duplicateEmail = users.some(user =>
        user.email.toLowerCase() === email.toLowerCase() &&
        user.id !== id
    );

    if (duplicateEmail) {
        showToast("This email already exists.");
        return;
    }

    const assignedAgents = role === "Manager"
        ? getSelectedAgents()
        : [];

    if (role === "Manager" && assignedAgents.length === 0) {
        const confirmed = confirm(
            "No agents are assigned to this Manager. Save anyway?"
        );

        if (!confirmed) return;
    }

    const passwordInput = document.getElementById("userPassword");
    const password = passwordInput ? passwordInput.value.trim() : "";
    if (password && (password.length < 10 || !/[a-z]/i.test(password) || !/\d/.test(password))) {
        showToast("Password must be at least 10 characters with letters and numbers.");
        passwordInput.focus();
        return;
    }

    const body = { name, email, role, status };
    if (role !== "Admin") body.permissions = readPermissionsFromGrid();
    if (role === "Manager") body.assignedAgents = assignedAgents;

    // Shows the login details clearly; the user sets their own password on first sign-in.
    const showLogin = (title, tempPassword) => window.prompt(
        `${title}\n\nEmail: ${email}\nTemporary password: ${tempPassword}\n\n` +
        `${name} signs in with these and will be asked to choose a new password. Copy the password below:`,
        tempPassword
    );

    saving = true;
    try {
        if (id) {
            await api.patch(`/users/${encodeURIComponent(id)}`, body);
            closeModal();
            if (password) {
                const res = await api.post(`/users/${encodeURIComponent(id)}/reset-password`, { password });
                showLogin("Password reset.", res.tempPassword);
            }
            showToast("User updated successfully.");
        } else {
            if (password) body.password = password;
            const res = await api.post("/users", body);
            closeModal();
            showLogin("User created.", res.tempPassword);
            showToast("User created successfully.");
        }
        await reloadUsers();
    } catch (error) {
        showToast(api.errorMessage(error));
    } finally {
        saving = false;
    }
});

/* ==========================================
   CLOSE MODAL
========================================== */

document.getElementById("closeUserModal").addEventListener("click", closeModal);

document.getElementById("cancelUserModal").addEventListener("click", closeModal);

userModalOverlay.addEventListener("click", function(event) {
    if (event.target === userModalOverlay) {
        closeModal();
    }
});

/* ==========================================
   FILTERS
========================================== */

userSearch.addEventListener("input", renderUsers);
roleFilter.addEventListener("change", renderUsers);
statusFilter.addEventListener("change", renderUsers);

/* ==========================================
   GLOBAL SEARCH
========================================== */

const globalSearch = document.getElementById("globalSearch");

if (globalSearch) {
    globalSearch.addEventListener("input", function() {
        userSearch.value = this.value;
        renderUsers();
    });
}

/* ==========================================
   LOGOUT
========================================== */

const usersLogout = document.getElementById("logoutButton");
if (usersLogout) usersLogout.addEventListener("click", () => api.logout());

/* ==========================================
   INITIAL LOAD
========================================== */

renderUsers();
Promise.all([loadRoleDefaults(), loadUsers()]).then(renderUsers);
