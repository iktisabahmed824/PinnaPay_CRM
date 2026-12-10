/* AGENT ANNOUNCEMENTS — agent copy of js/manager-announcements.js (pages/agent/announcements.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */

/* =========================================
   PINNAPAY ANNOUNCEMENTS
========================================= */

const announcementsApi = window.PinnaPayAPI;

// { id, title, message, pinned, createdAt, updatedAt, createdBy, isRead }
let announcements = [];


/* =========================================
   DOM ELEMENTS
========================================= */

const overlay = document.getElementById("announcementOverlay");
const form = document.getElementById("announcementForm");

const titleInput = document.getElementById("announcementTitle");
const messageInput = document.getElementById("announcementMessage");
const pinInput = document.getElementById("announcementPin");
const idInput = document.getElementById("announcementId");

const openBtn = document.getElementById("openCreateModal");
const closeBtn = document.getElementById("closeModal");
const cancelBtn = document.getElementById("cancelModal");

const modalHeading = document.getElementById("modalHeading");
const publishBtn = document.getElementById("publishBtn");


/* =========================================
   DATA COMPATIBILITY
   Preserve existing announcement records
========================================= */

/* =========================================
   DATA
========================================= */

function showAnnouncementError(error) {
    const message = announcementsApi.errorMessage(error);
    if (window.showToast) window.showToast(message);
    else alert(message);
}

async function loadAnnouncements() {
    try {
        const res = await announcementsApi.get("/announcements");
        announcements = res.data;

        // Opening this page counts as reading what is shown.
        announcements
            .filter(item => !item.isRead)
            .forEach(item => {
                announcementsApi.post(`/announcements/${encodeURIComponent(item.id)}/read`).catch(() => {});
            });
    } catch (error) {
        showAnnouncementError(error);
    }
}

// Kept for older callers: the backend saves immediately.
function saveData() {}


/* =========================================
   HELPERS
========================================= */

function generateId() {
    return Date.now().toString() +
        Math.random().toString(16).slice(2);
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

function formatDate(date) {

    if (!date) return "";

    const parsed = new Date(date);

    if (isNaN(parsed.getTime())) return "";

    return parsed.toLocaleDateString("en-US", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function getDateNow() {
    return new Date().toISOString();
}


/* =========================================
   MODAL
========================================= */

function openModal() {
    overlay.classList.add("show");
}

function closeModal() {
    overlay.classList.remove("show");
    resetForm();
}

function resetForm() {

    form.reset();

    idInput.value = "";
    pinInput.checked = false;

    modalHeading.textContent = "New Announcement";
    publishBtn.textContent = "Publish Announcement";
}

openBtn.addEventListener("click", function() {
    resetForm();
    openModal();
});

closeBtn.addEventListener("click", closeModal);
cancelBtn.addEventListener("click", closeModal);

overlay.addEventListener("click", function(event) {

    if (event.target === overlay) {
        closeModal();
    }

});

document.addEventListener("keydown", function(event) {

    if (event.key === "Escape" && overlay.classList.contains("show")) {
        closeModal();
    }

});


/* =========================================
   CREATE / EDIT
========================================= */

form.addEventListener("submit", async function(event) {

    event.preventDefault();

    const title = titleInput.value.trim();
    const message = messageInput.value.trim();

    if (!title || !message) {
        alert("Please enter announcement title and message.");
        return;
    }

    const id = idInput.value;
    const data = { title, message, pinned: pinInput.checked };

    try {
        if (id) {
            await announcementsApi.patch(`/announcements/${encodeURIComponent(id)}`, data);
        } else {
            await announcementsApi.post("/announcements", data);
        }
        closeModal();
        await loadAnnouncements();
        renderAnnouncements();
    } catch (error) {
        showAnnouncementError(error);
    }

});


/* =========================================
   EDIT
========================================= */

function editAnnouncement(id) {

    const item = announcements.find(
        announcement => announcement.id === id
    );

    if (!item) return;

    idInput.value = item.id;

    titleInput.value = item.title;
    messageInput.value = item.message;
    pinInput.checked = item.pinned;

    modalHeading.textContent = "Edit Announcement";
    publishBtn.textContent = "Save Changes";

    openModal();
}


/* =========================================
   DELETE
========================================= */

async function deleteAnnouncement(id) {

    if (!confirm("Are you sure you want to delete this announcement?")) {
        return;
    }

    try {
        await announcementsApi.del(`/announcements/${encodeURIComponent(id)}`);
        announcements = announcements.filter(item => item.id !== id);
        renderAnnouncements();
    } catch (error) {
        showAnnouncementError(error);
    }
}


/* =========================================
   PIN / UNPIN
========================================= */

async function togglePin(id) {

    const item = announcements.find(a => a.id === id);
    if (!item) return;

    try {
        const res = await announcementsApi.patch(`/announcements/${encodeURIComponent(id)}`, { pinned: !item.pinned });
        announcements = announcements.map(a => (a.id === id ? res.data : a));
        renderAnnouncements();
    } catch (error) {
        showAnnouncementError(error);
    }
}


/* =========================================
   SORTING
========================================= */

function sortAnnouncements(items) {

    return [...items].sort((a, b) => {

        const dateA = new Date(a.updatedAt || a.createdAt);
        const dateB = new Date(b.updatedAt || b.createdAt);

        return dateB - dateA;

    });

}


/* =========================================
   CARD
========================================= */

function createAnnouncementCard(item) {

    const isPinned = item.pinned;
    const date = formatDate(item.createdAt);

    return `

        <article class="announcement-card ${isPinned
            ? "is-pinned"
            : ""}">

            <div class="announcement-card-header">

                <div class="announcement-card-title-wrap">

                    ${isPinned ? `
                        <div class="announcement-main-badge">
                            📌 MAIN ANNOUNCEMENT
                        </div>
                    ` : ""}

                    <h3 class="announcement-card-title">
                        ${escapeHTML(item.title)}
                    </h3>

                </div>

            </div>


            <div class="announcement-card-message">
                ${escapeHTML(item.message)}
            </div>


            <div class="announcement-card-footer">

                <div class="announcement-card-date">
                    <span>◷</span>
                    <span>${date}</span>
                </div>


                <div class="announcement-card-actions">

                    ${announcementsApi.can("announcements", "edit") ? `<button
                        class="announcement-action-btn pin"
                        onclick="togglePin('${item.id}')">

                        ${isPinned ? "📌 Unpin" : "📌 Pin"}

                    </button>


                    <button
                        class="announcement-action-btn"
                        onclick="editAnnouncement('${item.id}')">

                        Edit

                    </button>` : ""}


                    ${announcementsApi.can("announcements", "delete") ? `<button
                        class="announcement-action-btn delete"
                        onclick="deleteAnnouncement('${item.id}')">

                        Delete

                    </button>` : ""}

                </div>

            </div>

        </article>

    `;

}


/* =========================================
   EMPTY STATE
========================================= */

function createEmptyState(type) {

    if (type === "pinned") {

        return `

            <div class="announcement-empty">

                <div class="announcement-empty-icon">📌</div>

                <h3>No Main Announcements</h3>

                <p>
                    Pin an announcement to display it here.
                </p>

            </div>

        `;

    }

    return `

        <div class="announcement-empty">

            <div class="announcement-empty-icon">♢</div>

            <h3>No Updates Yet</h3>

            <p>
                Your latest announcements will appear here.
            </p>

        </div>

    `;

}


/* =========================================
   RENDER
========================================= */

function renderAnnouncements() {

    const pinnedContainer = document.getElementById(
        "pinnedAnnouncements"
    );

    const regularContainer = document.getElementById(
        "regularAnnouncements"
    );


    const pinnedItems = sortAnnouncements(
        announcements.filter(item => item.pinned)
    );


    const regularItems = sortAnnouncements(
        announcements.filter(item => !item.pinned)
    );


    /* COUNTS */

    document.getElementById("totalCount").textContent =
        announcements.length;

    document.getElementById("pinnedCount").textContent =
        pinnedItems.length;


    /* PINNED */

    if (pinnedItems.length === 0) {

        pinnedContainer.innerHTML =
            createEmptyState("pinned");

    } else {

        pinnedContainer.innerHTML = pinnedItems
            .map(createAnnouncementCard)
            .join("");

    }


    /* REGULAR */

    if (regularItems.length === 0) {

        regularContainer.innerHTML =
            createEmptyState("regular");

    } else {

        regularContainer.innerHTML = regularItems
            .map(createAnnouncementCard)
            .join("");

    }

}


/* =========================================
   INITIALIZATION
========================================= */

document.getElementById("logoutButton")
    ?.addEventListener("click", () => announcementsApi.logout());

renderAnnouncements();
loadAnnouncements().then(renderAnnouncements);
