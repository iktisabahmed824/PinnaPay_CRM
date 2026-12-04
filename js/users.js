
/* ==========================================
   PINNAPAY CRM - USER MANAGEMENT
   WITH MANAGER TEAM ASSIGNMENT
========================================== */

const STORAGE_KEY = "pinnapay_users_v1";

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
    { key: "settings", name: "Settings", icon: "⚙" }
];

const ACTIONS = ["view", "create", "edit", "delete", "export"];

const ROLE_DEFAULTS = {
    Agent: {
        dashboard: ["view"],
        leads: ["view", "create", "edit"],
        merchants: ["view", "create", "edit"],
        devices: ["view"],
        applications: ["view", "create", "edit"],
        attendance: ["view"],
        dialpad: ["view"],
        targets: ["view"],
        announcements: ["view"],
        chat: ["view", "create"],
        reports: [],
        users: [],
        settings: []
    },

    Manager: {
        dashboard: ["view"],
        leads: ["view", "create", "edit"],
        merchants: ["view", "create", "edit"],
        devices: ["view", "create", "edit"],
        applications: ["view", "create", "edit"],
        attendance: ["view", "edit", "export"],
        dialpad: ["view", "export"],
        targets: ["view", "create", "edit", "export"],
        announcements: ["view", "create"],
        chat: ["view", "create"],
        reports: ["view", "export"],
        users: [],
        settings: []
    },

    Admin: {
        dashboard: ["view", "create", "edit", "delete", "export"],
        leads: ["view", "create", "edit", "delete", "export"],
        merchants: ["view", "create", "edit", "delete", "export"],
        devices: ["view", "create", "edit", "delete", "export"],
        applications: ["view", "create", "edit", "delete", "export"],
        attendance: ["view", "create", "edit", "delete", "export"],
        dialpad: ["view", "create", "edit", "delete", "export"],
        targets: ["view", "create", "edit", "delete", "export"],
        announcements: ["view", "create", "edit", "delete", "export"],
        chat: ["view", "create", "edit", "delete", "export"],
        reports: ["view", "create", "edit", "delete", "export"],
        users: ["view", "create", "edit", "delete", "export"],
        settings: ["view", "create", "edit", "delete", "export"]
    }
};

/* ==========================================
   HELPERS
========================================== */

function createPermissions(role) {
    const defaults = ROLE_DEFAULTS[role] || ROLE_DEFAULTS.Agent;
    const permissions = {};

    MODULES.forEach(module => {
        permissions[module.key] = {};

        ACTIONS.forEach(action => {
            permissions[module.key][action] =
                defaults[module.key]?.includes(action) || false;
        });
    });

    return permissions;
}

function clonePermissions(permissions) {
    return JSON.parse(JSON.stringify(permissions));
}

function getRolePermissions(role) {
    return createPermissions(role);
}

function getAllPermissions() {
    return createPermissions("Admin");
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
   INITIAL USERS
========================================== */

function seedUsers() {
    const now = new Date().toISOString();

    return [
        {
            id: "demo-admin-1",
            name: "Administrator",
            email: "admin@pinnapay.com",
            role: "Admin",
            status: "Active",
            createdAt: now,
            permissions: getAllPermissions()
        },

        {
            id: "demo-manager-1",
            name: "Demo Manager",
            email: "manager@pinnapay.com",
            role: "Manager",
            status: "Active",
            createdAt: now,
            assignedAgents: [],
            permissions: getRolePermissions("Manager")
        },

        {
            id: "demo-agent-1",
            name: "Demo Agent",
            email: "agent@pinnapay.com",
            role: "Agent",
            status: "Active",
            createdAt: now,
            permissions: getRolePermissions("Agent")
        }
    ];
}

function loadUsers() {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);

        if (!stored) {
            const newUsers = seedUsers();
            localStorage.setItem(STORAGE_KEY, JSON.stringify(newUsers));
            return newUsers;
        }

        const parsed = JSON.parse(stored);

        if (!Array.isArray(parsed)) {
            throw new Error("Invalid users data");
        }

        return parsed.map(user => ({
            ...user,
            assignedAgents: Array.isArray(user.assignedAgents)
                ? user.assignedAgents
                : []
        }));

    } catch (error) {
        console.error("Users loading error:", error);
        return seedUsers();
    }
}

let users = loadUsers();

function saveUsers() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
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
        const permissionCount = MODULES.filter(module =>
            user.permissions?.[module.key]?.view
        ).length;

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
    permissionsGrid.innerHTML = "";

    MODULES.forEach(module => {
        const row = document.createElement("div");

        row.className = "permission-row";

        let checkboxes = "";

        ACTIONS.forEach(action => {
            const checked =
                permissions[module.key]?.[action] === true;

            checkboxes += `
                <div class="permission-cell">
                    <input
                        type="checkbox"
                        data-module="${module.key}"
                        data-action="${action}"
                        ${checked ? "checked" : ""}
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
                checkbox ? checkbox.checked : false;
        });
    });

    return permissions;
}

/* ==========================================
   MODAL
========================================== */

function openModal(user = null) {
    userForm.reset();

    document.getElementById("userId").value = "";

    if (user) {
        document.getElementById("modalTitle").textContent = "Edit User";

        document.getElementById("userId").value = user.id;
        document.getElementById("userName").value = user.name;
        document.getElementById("userEmail").value = user.email;
        document.getElementById("userRole").value = user.role;
        document.getElementById("userStatus").value = user.status;

        renderPermissions(
            clonePermissions(
                user.permissions || getRolePermissions(user.role)
            )
        );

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
    toastElement.textContent = message;
    toastElement.classList.add("show");

    clearTimeout(showToast.timer);

    showToast.timer = setTimeout(() => {
        toastElement.classList.remove("show");
    }, 2500);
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

    showToast("Permissions reset to role defaults.");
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

usersTableBody.addEventListener("click", function(event) {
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

        users = users.filter(item => item.id !== id);

        // Remove deleted Agent from all Manager assignments.
        users.forEach(item => {
            if (Array.isArray(item.assignedAgents)) {
                item.assignedAgents = item.assignedAgents.filter(
                    agentId => String(agentId) !== String(id)
                );
            }
        });

        saveUsers();
        renderUsers();

        showToast("User deleted successfully.");
    }
});

/* ==========================================
   SAVE USER
========================================== */

userForm.addEventListener("submit", function(event) {
    event.preventDefault();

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

    const permissions = readPermissionsFromGrid();

    const assignedAgents = role === "Manager"
        ? getSelectedAgents()
        : [];

    if (role === "Manager" && assignedAgents.length === 0) {
        const confirmed = confirm(
            "No agents are assigned to this Manager. Save anyway?"
        );

        if (!confirmed) return;
    }

    if (role === "Admin") {
        const allPermissions = getAllPermissions();

        MODULES.forEach(module => {
            ACTIONS.forEach(action => {
                permissions[module.key][action] =
                    allPermissions[module.key][action];
            });
        });
    }

    if (id) {
        const existingUser = users.find(user => user.id === id);

        if (!existingUser) return;

        existingUser.name = name;
        existingUser.email = email;
        existingUser.role = role;
        existingUser.status = status;
        existingUser.permissions = permissions;
        existingUser.assignedAgents = assignedAgents;

        showToast("User updated successfully.");

    } else {
        const newUser = {
            id: "user-" + Date.now(),
            name,
            email,
            role,
            status,
            createdAt: new Date().toISOString(),
            permissions,
            assignedAgents
        };

        users.push(newUser);

        showToast("User created successfully.");
    }

    saveUsers();
    renderUsers();
    closeModal();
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
   INITIAL LOAD
========================================== */

renderUsers();
