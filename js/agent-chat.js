/* AGENT CHAT — agent copy of js/manager-chat.js (pages/agent/chat.html).
   The backend returns only the agent's own records. Edit this file for agent-only changes. */
/* =========================================
   PINNAPAY CHAT (data from the backend)
   - "group_main": company group
   - "personal_<id>_<id>": direct messages
   - admins can also read (not post in) other people's chats
   New messages are fetched every few seconds.
========================================= */

const chatApi = window.PinnaPayAPI;
const POLL_MS = 5000;

/* =========================================
   CURRENT USER
========================================= */

const session = chatApi.getSession() || {};

const currentUser = {
    id: session.id,
    name: session.name || "Me",
    role: session.roleName || "User"
};

const isAdmin = String(session.role || "").toLowerCase() === "admin";

let chatUsers = [];          // [{ id, name, role }]
let conversations = { group: null, direct: [], monitored: [] };
let messages = {};           // chatId -> [{ id, senderId, senderName, text, timestamp }]

let activeChatId = "group_main";
let activeChatType = "group";

// (not every chat page has this element)
const chatCurrentUserName = document.getElementById("chatCurrentUserName");
if (chatCurrentUserName) chatCurrentUserName.textContent = currentUser.name;


/* =========================================
   CHAT ID SYSTEM
========================================= */

function getPersonalChatId(user1, user2) {

    const ids = [user1, user2].sort();

    return "personal_" + ids[0] + "_" + ids[1];
}

function getUserById(id) {

    if (id === currentUser.id) return currentUser;

    return chatUsers.find(user => user.id === id) || {
        id: id,
        name: "Former user",
        role: "User"
    };
}

function getChatParticipants(chatId) {

    if (!chatId.startsWith("personal_")) return [];

    return chatId.replace("personal_", "").split("_");
}


/* =========================================
   DATA
========================================= */

async function loadConversations() {
    try {
        conversations = await chatApi.get("/chat/conversations");
    } catch (error) {
        console.warn(chatApi.errorMessage(error));
    }
}

async function loadMessages(chatId) {
    try {
        const res = await chatApi.get(`/chat/${encodeURIComponent(chatId)}/messages`, { limit: 200 });
        messages[chatId] = res.data;
    } catch (error) {
        console.warn(chatApi.errorMessage(error));
    }
}

function getChatMessages(chatId) {

    return messages[chatId] || [];
}

function getConversation(chatId) {
    if (chatId === "group_main") return conversations.group;
    return conversations.direct.find(c => c.chatId === chatId) ||
        conversations.monitored.find(c => c.chatId === chatId) || null;
}

function unreadFor(chatId) {
    const conv = getConversation(chatId);
    return conv && conv.unread ? conv.unread : 0;
}


/* =========================================
   HELPERS
========================================= */

function getInitials(name) {

    return String(name)
        .split(" ")
        .filter(Boolean)
        .map(word => word[0])
        .join("")
        .substring(0, 2)
        .toUpperCase();
}

function getTime(timestamp) {

    return new Date(timestamp).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function getDateLabel(timestamp) {

    return new Date(timestamp).toLocaleDateString([], {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function getLatestMessage(chatId) {

    const loaded = getChatMessages(chatId);
    if (loaded.length) return loaded[loaded.length - 1];

    const conv = getConversation(chatId);
    return conv ? conv.lastMessage : null;
}

function getLastMessageText(chatId) {

    const lastMessage = getLatestMessage(chatId);

    if (!lastMessage) return "Start a conversation";

    const prefix =
        lastMessage.senderId === currentUser.id
            ? "You: "
            : (lastMessage.senderName || getUserById(lastMessage.senderId).name) + ": ";

    return prefix + lastMessage.text;
}

function getLastMessageTime(chatId) {

    const lastMessage = getLatestMessage(chatId);

    return lastMessage
        ? getTime(lastMessage.timestamp)
        : "";
}

function escapeHTML(text) {

    return String(text ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


/* =========================================
   PERSONAL CHAT LIST

   Everyone: a chat with every other active user
   ADMIN: also other people's chats (monitoring)
========================================= */

function getAvailablePersonalChats() {

    const own = conversations.direct.map(conv => ({
        chatId: conv.chatId,
        user1: currentUser,
        user2: { id: conv.userId, name: conv.name, role: conv.role }
    }));

    if (!isAdmin) return own;

    const monitored = conversations.monitored.map(conv => ({
        chatId: conv.chatId,
        user1: conv.users[0],
        user2: conv.users[1],
        monitored: true
    }));

    return [...own, ...monitored];
}


/* =========================================
   RENDER PERSONAL LIST
========================================= */

function renderPersonalChats(searchTerm = "") {

    const container = document.getElementById("personalChatList");

    const chats = getAvailablePersonalChats();

    const filteredChats = chats.filter(chat => {

        const name1 = chat.user1.name.toLowerCase();
        const name2 = chat.user2.name.toLowerCase();

        return (
            name1.includes(searchTerm.toLowerCase()) ||
            name2.includes(searchTerm.toLowerCase())
        );
    });

    if (!filteredChats.length) {

        container.innerHTML = `
            <div class="chat-no-results">
                No conversations found
            </div>
        `;

        return;
    }

    container.innerHTML = filteredChats.map(chat => {

        const chatId = chat.chatId;

        const unread = chat.monitored ? 0 : unreadFor(chatId);

        const activeClass =
            activeChatId === chatId ? "active" : "";

        const latest = getLatestMessage(chatId);

        const chatTitle = chat.monitored
            ? chat.user1.name + " ↔ " + chat.user2.name
            : chat.user2.name;

        const avatarText = chat.monitored
            ? getInitials(chat.user1.name + " " + chat.user2.name)
            : getInitials(chat.user2.name);

        return `
            <div class="chat-list-item ${activeClass}"
                 data-chat-id="${escapeHTML(chatId)}"
                 data-chat-type="personal">

                <div class="chat-avatar">
                    ${escapeHTML(avatarText)}
                </div>

                <div class="chat-list-info">

                    <div class="chat-list-top">

                        <h4>${escapeHTML(chatTitle)}</h4>

                        <span class="chat-time">
                            ${getLastMessageTime(chatId)}
                        </span>

                    </div>

                    <p>
                        ${escapeHTML(
                            latest
                                ? getLastMessageText(chatId)
                                : "No messages yet"
                        )}
                    </p>

                </div>

                ${
                    unread
                        ? `<span class="unread-badge">${unread}</span>`
                        : `<span class="unread-badge"></span>`
                }

            </div>
        `;

    }).join("");

    attachChatListEvents();
}


/* =========================================
   GROUP LIST
========================================= */

function renderGroupList() {

    const item = document.querySelector(".group-chat-item");

    item.classList.toggle(
        "active",
        activeChatId === "group_main"
    );

    document.getElementById("groupLastMessage").textContent =
        getLastMessageText("group_main");

    document.getElementById("groupLastTime").textContent =
        getLastMessageTime("group_main");

    const unread = activeChatId === "group_main" ? 0 : unreadFor("group_main");

    document.getElementById("groupUnread").textContent =
        unread || "";
}


/* =========================================
   CHAT LIST EVENTS
========================================= */

function attachChatListEvents() {

    document.querySelectorAll(".chat-list-item").forEach(item => {

        item.onclick = function() {

            openChat(
                this.dataset.chatId,
                this.dataset.chatType
            );
        };
    });
}


/* =========================================
   OPEN CHAT
========================================= */

async function openChat(chatId, chatType) {

    activeChatId = chatId;
    activeChatType = chatType;

    const conv = getConversation(chatId);
    if (conv) conv.unread = 0;

    renderGroupList();

    renderPersonalChats(
        document.getElementById("chatSearch").value
    );

    renderChatHeader();
    renderMessages();
    updateMonitoringBadge();

    await loadMessages(chatId); // also marks it read on the server
    if (activeChatId === chatId) renderMessages();
}


/* =========================================
   CHAT HEADER
========================================= */

function renderChatHeader() {

    const avatar = document.getElementById("activeChatAvatar");
    const name = document.getElementById("activeChatName");
    const status = document.getElementById("activeChatStatus");

    if (activeChatType === "group") {

        avatar.textContent = "G";
        avatar.classList.add("group-avatar");

        name.textContent = "Team Group";
        status.textContent = "Group conversation";

        return;
    }

    avatar.classList.remove("group-avatar");

    const participants = getChatParticipants(activeChatId);

    const user1 = getUserById(participants[0]);
    const user2 = getUserById(participants[1]);

    if (!participants.includes(currentUser.id)) {

        avatar.textContent = getInitials(
            user1.name + " " + user2.name
        );

        name.textContent =
            user1.name + " ↔ " + user2.name;

        status.textContent =
            "Personal conversation • Admin monitoring";

    } else {

        const otherUser = participants.find(
            id => id !== currentUser.id
        );

        const user = getUserById(otherUser);

        avatar.textContent = getInitials(user.name);

        name.textContent = user.name;

        status.textContent = user.role;
    }
}


/* =========================================
   ADMIN MONITORING BADGE
========================================= */

function isMonitoring() {
    return activeChatType === "personal" &&
        !getChatParticipants(activeChatId).includes(currentUser.id);
}

function updateMonitoringBadge() {

    const badge = document.getElementById("monitoringBadge");

    badge.style.display = isAdmin && isMonitoring() ? "inline-block" : "none";

    // Monitoring is read-only.
    const input = document.getElementById("chatMessageInput");
    if (input) {
        input.disabled = isMonitoring();
        input.placeholder = isMonitoring()
            ? "Read-only: you are monitoring this conversation"
            : (input.dataset.placeholder || input.placeholder);
    }
}


/* =========================================
   RENDER MESSAGES
========================================= */

function renderMessages() {

    const container = document.getElementById("chatMessages");

    const chatMessages = getChatMessages(activeChatId);

    if (!chatMessages.length) {

        container.innerHTML = `
            <div class="chat-empty">
                <h3>No messages yet</h3>
                <p>Send a message to start the conversation.</p>
            </div>
        `;

        return;
    }

    let previousDate = "";

    container.innerHTML = chatMessages.map(message => {

        const mine = message.senderId === currentUser.id;

        const senderName = message.senderName || getUserById(message.senderId).name;

        const messageDate = getDateLabel(message.timestamp);

        let divider = "";

        if (messageDate !== previousDate) {

            divider = `
                <div class="chat-date-divider">
                    <span>${messageDate}</span>
                </div>
            `;

            previousDate = messageDate;
        }

        return `
            ${divider}

            <div class="chat-message ${mine ? "mine" : ""}">

                <div class="chat-message-avatar">
                    ${escapeHTML(getInitials(senderName))}
                </div>

                <div class="message-content">

                    <span class="message-sender">
                        ${mine ? "You" : escapeHTML(senderName)}
                    </span>

                    <div class="message-bubble">
                        ${escapeHTML(message.text)}
                    </div>

                    <span class="message-time">
                        ${getTime(message.timestamp)}
                    </span>

                </div>

            </div>
        `;

    }).join("");

    container.scrollTop = container.scrollHeight;
}


/* =========================================
   SEND MESSAGE
========================================= */

document.getElementById("chatMessageForm")
    .addEventListener("submit", async function(e) {

        e.preventDefault();

        const input = document.getElementById("chatMessageInput");

        const text = input.value.trim();

        if (!text || isMonitoring()) return;

        input.value = "";

        try {
            const res = await chatApi.post(`/chat/${encodeURIComponent(activeChatId)}/messages`, { text });

            messages[activeChatId] = [...getChatMessages(activeChatId), res.data];

            renderMessages();
            renderGroupList();

            renderPersonalChats(
                document.getElementById("chatSearch").value
            );
        } catch (error) {
            input.value = text;
            alert(chatApi.errorMessage(error));
        }
    });


/* =========================================
   SEARCH
========================================= */

document.getElementById("chatSearch")
    .addEventListener("input", function() {

        renderPersonalChats(this.value.trim());
        renderGroupList();
    });


/* =========================================
   POLLING
========================================= */

async function poll() {
    if (document.hidden) return;
    await loadConversations();
    await loadMessages(activeChatId);
    renderGroupList();
    renderPersonalChats(document.getElementById("chatSearch").value.trim());
    renderMessages();
}


/* =========================================
   INITIALIZATION
========================================= */

async function initializeChat() {

    const input = document.getElementById("chatMessageInput");
    if (input) input.dataset.placeholder = input.placeholder;

    document.getElementById("logoutButton")
        ?.addEventListener("click", () => chatApi.logout());

    try {
        chatUsers = await chatApi.lookupUsers();
    } catch {
        chatUsers = [];
    }
    await loadConversations();
    await loadMessages(activeChatId);

    renderGroupList();
    renderPersonalChats();
    renderChatHeader();
    renderMessages();
    updateMonitoringBadge();

    attachChatListEvents();

    setInterval(poll, POLL_MS);
}

initializeChat();
