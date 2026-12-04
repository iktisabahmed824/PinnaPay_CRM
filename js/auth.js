// PINNAPAY CRM - LOGIN
// Signs in against the backend (js/api.js). The demo buttons sign in with
// the demo accounts created by `SEED_DEMO=true` in backend/.env.

document.addEventListener("DOMContentLoaded", function () {
    const api = window.PinnaPayAPI;
    const form = document.getElementById("loginForm");
    const errorBox = document.getElementById("formError");
    const usernameInput = document.getElementById("username");
    const passwordInput = document.getElementById("password");
    const toggleButton = document.getElementById("togglePassword");
    const submitButton = form ? form.querySelector("button[type='submit']") : null;

    const DEMO_ACCOUNTS = {
        admin: { email: "admin@pinnapay.com", password: "Admin@12345" },
        manager: { email: "manager@pinnapay.com", password: "Manager@12345" },
        agent: { email: "ali@pinnapay.com", password: "Agent@12345" }
    };

    function showError(message) {
        if (errorBox) errorBox.textContent = message;
    }

    function setBusy(busy) {
        if (submitButton) submitButton.disabled = busy;
        document.querySelectorAll(".demo-role").forEach(b => { b.disabled = busy; });
    }

    async function signIn(email, password) {
        showError("");
        setBusy(true);
        try {
            const session = await api.login(email, password);

            if (session.mustChangePassword) {
                location.href = "change-password.html";
                return;
            }

            const destination = api.homeFor(session.role);
            if (!destination) {
                // Agent dashboard pages have not been built in the frontend yet.
                await api.logout();
                showError("Agent Dashboard is not available yet. Please use an Admin or Manager account.");
                return;
            }
            location.href = destination;
        } catch (error) {
            showError(api.errorMessage(error));
        } finally {
            setBusy(false);
        }
    }

    // Standard sign-in with email + password
    if (form) {
        form.addEventListener("submit", function (event) {
            event.preventDefault();

            const username = usernameInput ? usernameInput.value.trim() : "";
            const password = passwordInput ? passwordInput.value : "";

            if (!username || !password) {
                showError("Please enter username and password.");
                return;
            }
            if (!username.includes("@")) {
                showError("Please sign in with the email address saved in User Management.");
                return;
            }
            signIn(username, password);
        });
    }

    // Demo role buttons
    document.querySelectorAll(".demo-role").forEach(function (button) {
        button.addEventListener("click", function () {
            const role = String(button.dataset.role || "").toLowerCase();
            if (role === "agent") {
                showError("Agent Dashboard is not available yet.");
                return;
            }
            const account = DEMO_ACCOUNTS[role];
            if (account) signIn(account.email, account.password);
        });
    });

    // Show / hide password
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

    const forgotLink = document.getElementById("forgotLink");
    if (forgotLink) {
        forgotLink.addEventListener("click", function (event) {
            event.preventDefault();
            showError("Forgot your password? Ask an admin to reset it from User Management.");
        });
    }
});
