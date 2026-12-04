// PINNAPAY CRM - ROLE-AWARE FRONTEND DEMO LOGIN
// Keeps the existing Admin dashboard route unchanged.
// Manager accounts are matched against pinnapay_users_v1.

document.addEventListener("DOMContentLoaded", function () {
    const form = document.getElementById("loginForm");
    const errorBox = document.getElementById("formError");
    const usernameInput = document.getElementById("username");
    const passwordInput = document.getElementById("password");
    const toggleButton = document.getElementById("togglePassword");
    const USERS_KEY = "pinnapay_users_v1";
    const SESSION_KEY = "pinnapay_demo_session";

    function showError(message) {
        if (errorBox) errorBox.textContent = message;
    }

    function makeDemoUsers() {
        const now = new Date().toISOString();
        return [
            {
                id: "demo-admin-1",
                name: "Administrator",
                email: "admin@pinnapay.com",
                role: "Admin",
                status: "Active",
                createdAt: now
            },
            {
                id: "demo-manager-1",
                name: "Demo Manager",
                email: "manager@pinnapay.com",
                role: "Manager",
                status: "Active",
                createdAt: now
            },
            {
                id: "demo-agent-1",
                name: "Demo Agent",
                email: "agent@pinnapay.com",
                role: "Agent",
                status: "Active",
                createdAt: now
            }
        ];
    }

    function getUsers() {
        try {
            const saved = localStorage.getItem(USERS_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) return parsed;
            }

            const seeded = makeDemoUsers();
            localStorage.setItem(USERS_KEY, JSON.stringify(seeded));
            return seeded;
        } catch (error) {
            console.error("Unable to read CRM users:", error);
            return [];
        }
    }

    function destinationFor(role) {
        const normalized = String(role || "").toLowerCase();
        if (normalized === "admin") return "admin/dashboard.html";
        if (normalized === "manager") return "manager/dashboard.html";
        return "";
    }

    function startSession(user) {
        const destination = destinationFor(user.role);

        if (!destination) {
            showError("Agent Dashboard is not available yet. Please use an Admin or Manager account.");
            return;
        }

        const session = {
            role: String(user.role).toLowerCase(),
            roleName: user.role,
            userId: user.id || "",
            id: user.id || "",
            username: user.email || user.name || "",
            email: user.email || "",
            name: user.name || user.role,
            permissions: user.permissions || null,
            demo: true
        };

        try {
            localStorage.setItem(SESSION_KEY, JSON.stringify(session));
            window.location.href = destination;
        } catch (error) {
            showError("Browser storage error. Please use Live Server.");
        }
    }

    function findUser(identifier, requiredRole) {
        const value = String(identifier || "").trim().toLowerCase();
        const users = getUsers();

        return users.find(user => {
            const matchesIdentity =
                String(user.email || "").trim().toLowerCase() === value ||
                String(user.name || "").trim().toLowerCase() === value ||
                String(user.username || "").trim().toLowerCase() === value;

            const matchesRole = !requiredRole ||
                String(user.role || "").toLowerCase() === requiredRole.toLowerCase();

            const active = String(user.status || "Active").toLowerCase() === "active";
            return matchesIdentity && matchesRole && active;
        });
    }

    // Standard sign-in: identify the account using its saved email/name.
    if (form) {
        form.addEventListener("submit", function (event) {
            event.preventDefault();

            const username = usernameInput ? usernameInput.value.trim() : "";
            const password = passwordInput ? passwordInput.value : "";

            showError("");

            if (!username || !password) {
                showError("Please enter username and password.");
                return;
            }

            const user = findUser(username);

            if (!user) {
                showError("No active account found. Enter the email address or full name saved in User Management.");
                return;
            }

            startSession(user);
        });
    }

    // Demo role buttons.
    document.querySelectorAll(".demo-role").forEach(function (button) {
        button.addEventListener("click", function () {
            const requestedRole = String(button.dataset.role || "").toLowerCase();
            showError("");

            if (requestedRole === "agent") {
                showError("Agent Dashboard is not available yet.");
                return;
            }

            const roleName = requestedRole === "admin" ? "Admin" : "Manager";
            const users = getUsers();

            let user = users.find(item =>
                String(item.role || "").toLowerCase() === requestedRole &&
                String(item.status || "Active").toLowerCase() === "active"
            );

            // Keep the demo buttons usable even if the demo user was removed.
            if (!user) {
                user = makeDemoUsers().find(item =>
                    String(item.role).toLowerCase() === requestedRole
                );
                if (user) {
                    users.push(user);
                    localStorage.setItem(USERS_KEY, JSON.stringify(users));
                }
            }

            if (user) startSession(user);
            else showError(roleName + " demo account is unavailable.");
        });
    });

    // Show / hide password.
    if (toggleButton && passwordInput) {
        toggleButton.addEventListener("click", function () {
            if (passwordInput.type === "password") {
                passwordInput.type = "text";
                toggleButton.textContent = "Hide";
            } else {
                passwordInput.type = "password";
                toggleButton.textContent = "Show";
            }
        });
    }

    // Forgot password remains a backend-dependent feature.
    const forgotLink = document.getElementById("forgotLink");
    if (forgotLink) {
        forgotLink.addEventListener("click", function (event) {
            event.preventDefault();
            showError("Password reset will be available after backend integration.");
        });
    }
});
