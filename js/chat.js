/* =========================================
   PINNAPAY CHAT - ADMIN MONITORING
========================================= */

const CHAT_STORAGE_KEY = "pinnapay_chat_messages_v1";
const CHAT_UNREAD_KEY = "pinnapay_chat_unread_v1";

/* =========================================
   DEMO USERS
   Later connect with User Management
========================================= */

const chatUsers = [
    { id: "admin1", name: "Admin", role: "Admin" },
    { id: "agent1", name: "Ali", role: "Agent" },
    { id: "agent2", name: "Sara", role: "Agent" },
    { id: "agent3", name: "Usman", role: "Agent" },
    { id: "manager1", name: "Manager", role: "Manager" }
];

/* =========================================
   CURRENT SESSION
========================================= */

const session = JSON.parse(
    localStorage.getItem("pinnapay_demo_session") || "null"
);

function resolveCurrentUser() {

    if (!session) return chatUsers[0];

    const sessionName =
        session.name ||
        session.username ||
        session.fullName ||
        session.email ||
        "";

    const sessionRole = String(session.role || "").toLowerCase();

    // Identify role
    if (sessionRole === "admin") {
        return chatUsers.find(u => u.role === "Admin");
    }

    if (sessionRole === "manager") {
        return chatUsers.find(u => u.role === "Manager");
    }

    // Identify existing demo user by name
    const matchingUser = chatUsers.find(
        u => u.name.toLowerCase() === String(sessionName).toLowerCase()
    );

    if (matchingUser) return matchingUser;

    // Fallback for agent session
    return {
        id: session.id || session.userId || "agent1",
        name: sessionName || "Agent",
        role: session.role || "Agent"
    };
}

const currentUser = resolveCurrentUser();

const isAdmin = currentUser.role === "Admin";

let activeChatId = "group_main";
let activeChatType = "group";

let messages = JSON.parse(
    localStorage.getItem(CHAT_STORAGE_KEY) || "{}"
);

let unreadMessages = JSON.parse(
    localStorage.getItem(CHAT_UNREAD_KEY) || "{}"
);

document.getElementById("chatCurrentUserName").textContent =
    currentUser.name;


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
        name: id,
        role: "User"
    };
}

function getOtherUserFromChatId(chatId) {

    const ids = chatId.replace("personal_", "").split("_");

    return ids.find(id => id !== currentUser.id);
}

function getChatParticipants(chatId) {

    if (!chatId.startsWith("personal_")) return [];

    return chatId.replace("personal_", "").split("_");
}


/* =========================================
   STORAGE
========================================= */

function saveMessages() {

    localStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify(messages)
    );
}

function saveUnread() {

    localStorage.setItem(
        CHAT_UNREAD_KEY,
        JSON.stringify(unreadMessages)
    );
}

function getChatMessages(chatId) {

    return messages[chatId] || [];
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

    const list = getChatMessages(chatId);

    return list.length ? list[list.length - 1] : null;
}

function getLastMessageText(chatId) {

    const lastMessage = getLatestMessage(chatId);

    if (!lastMessage) return "Start a conversation";

    const sender = getUserById(lastMessage.senderId);

    const prefix =
        lastMessage.senderId === currentUser.id
            ? "You: "
            : sender.name + ": ";

    return prefix + lastMessage.text;
}

function getLastMessageTime(chatId) {

    const lastMessage = getLatestMessage(chatId);

    return lastMessage
        ? getTime(lastMessage.timestamp)
        : "";
}

function escapeHTML(text) {

    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


/* =========================================
   PERSONAL CHAT LIST

   ADMIN:
   All user-to-user conversations

   AGENT:
   Only personal conversations belonging
   to the current user
========================================= */

function getAvailablePersonalChats() {

    const users = chatUsers;

    if (isAdmin) {

        const result = [];

        for (let i = 0; i < users.length; i++) {

            for (let j = i + 1; j < users.length; j++) {

                const user1 = users[i];
                const user2 = users[j];

                // Skip admin-admin chat
                if (user1.role === "Admin" && user2.role === "Admin") {
                    continue;
                }

                result.push({
                    chatId: getPersonalChatId(user1.id, user2.id),
                    user1: user1,
                    user2: user2
                });
            }
        }

        return result;
    }

    return users
        .filter(user => user.id !== currentUser.id)
        .map(user => ({
            chatId: getPersonalChatId(currentUser.id, user.id),
            user1: currentUser,
            user2: user
        }));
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

        const unread = unreadMessages[chatId] || 0;

        const activeClass =
            activeChatId === chatId ? "active" : "";

        const latest = getLatestMessage(chatId);

        let chatTitle;

        if (isAdmin) {

            chatTitle =
                chat.user1.name + " ↔ " + chat.user2.name;

        } else {

            const otherUser =
                chat.user1.id === currentUser.id
                    ? chat.user2
                    : chat.user1;

            chatTitle = otherUser.name;
        }

        let avatarText;

        if (isAdmin) {

            avatarText = getInitials(
                chat.user1.name + chat.user2.name
            );

        } else {

            const otherUser =
                chat.user1.id === currentUser.id
                    ? chat.user2
                    : chat.user1;

            avatarText = getInitials(otherUser.name);
        }

        return `
            <div class="chat-list-item ${activeClass}"
                 data-chat-id="${chatId}"
                 data-chat-type="personal">

                <div class="chat-avatar">
                    ${avatarText}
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

    const unread = unreadMessages["group_main"] || 0;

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

function openChat(chatId, chatType) {

    activeChatId = chatId;
    activeChatType = chatType;

    unreadMessages[chatId] = 0;

    saveUnread();

    renderGroupList();

    renderPersonalChats(
        document.getElementById("chatSearch").value
    );

    renderChatHeader();
    renderMessages();
    updateMonitoringBadge();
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

    if (isAdmin) {

        avatar.textContent = getInitials(
            user1.name + user2.name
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

function updateMonitoringBadge() {

    const badge = document.getElementById("monitoringBadge");

    if (isAdmin && activeChatType === "personal") {

        badge.style.display = "inline-block";

    } else {

        badge.style.display = "none";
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

        const sender = getUserById(message.senderId);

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
                    ${getInitials(sender.name)}
                </div>

                <div class="message-content">

                    <span class="message-sender">
                        ${mine ? "You" : escapeHTML(sender.name)}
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
    .addEventListener("submit", function(e) {

        e.preventDefault();

        const input = document.getElementById("chatMessageInput");

        const text = input.value.trim();

        if (!text) return;

        const message = {
            id: Date.now().toString(),
            senderId: currentUser.id,
            text: text,
            timestamp: Date.now()
        };

        if (!messages[activeChatId]) {
            messages[activeChatId] = [];
        }

        messages[activeChatId].push(message);

        saveMessages();

        input.value = "";

        renderMessages();
        renderGroupList();

        renderPersonalChats(
            document.getElementById("chatSearch").value
        );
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
   INITIALIZATION
========================================= */

function initializeChat() {

    renderGroupList();
    renderPersonalChats();
    renderChatHeader();
    renderMessages();
    updateMonitoringBadge();

    attachChatListEvents();
}

initializeChat();