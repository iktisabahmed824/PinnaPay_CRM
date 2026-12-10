/* ==========================================
   PINNAPAY CRM - TOPBAR (profile menu + notifications)
   Loaded on every signed-in page by js/api.js. Works with the existing
   topbar markup of all three dashboards; it only adds a dropdown and a
   notification panel, it does not restyle the page.
========================================== */

(function () {
  "use strict";

  const api = window.PinnaPayAPI;
  if (!api || window.__pinnapayTopbar) return;
  window.__pinnapayTopbar = true;

  const POLL_MS = 60000;
  const ROLE_LABEL = { admin: "Administrator", manager: "Team Manager", agent: "Sales Agent" };

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[c]);

  const session = () => api.getSession() || {};
  const roleKey = () => String(session().role || "").toLowerCase();
  const pageUrl = link => api.url(`pages/${roleKey() || "admin"}/${link}`);

  /* ---------------- styles (scoped to the new popups only) ---------------- */

  const style = document.createElement("style");
  style.textContent = `
    .pp-pop{position:fixed;z-index:9999;min-width:230px;max-width:360px;background:#fff;color:#1f2937;
      border:1px solid rgba(15,23,42,.08);border-radius:14px;box-shadow:0 18px 45px rgba(15,23,42,.16);
      font-family:inherit;font-size:14px;overflow:hidden;display:none}
    .pp-pop.open{display:block}
    .pp-pop-head{padding:14px 16px;border-bottom:1px solid rgba(15,23,42,.07)}
    .pp-pop-head strong{display:block;font-size:14px}
    .pp-pop-head span{display:block;font-size:12px;color:#6b7280;margin-top:2px}
    .pp-pop a.pp-item,.pp-pop button.pp-item{display:flex;gap:10px;align-items:center;width:100%;padding:11px 16px;
      background:none;border:0;text-align:left;font:inherit;color:inherit;text-decoration:none;cursor:pointer}
    .pp-pop .pp-item:hover{background:#f5f7fb}
    .pp-pop .pp-item.danger{color:#dc2626}
    .pp-notes{width:340px}
    .pp-notes-head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid rgba(15,23,42,.07)}
    .pp-notes-head strong{font-size:14px}
    .pp-notes-head button{background:none;border:0;color:#6b7280;font:inherit;font-size:12px;cursor:pointer}
    .pp-notes-list{max-height:380px;overflow:auto}
    .pp-note{display:block;padding:12px 16px;border-bottom:1px solid rgba(15,23,42,.05);text-decoration:none;color:inherit}
    .pp-note:hover{background:#f5f7fb}
    .pp-note b{display:block;font-size:13px;font-weight:600}
    .pp-note span{display:block;font-size:12px;color:#6b7280;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .pp-note small{display:block;font-size:11px;color:#9ca3af;margin-top:4px}
    .pp-note.new b::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#ef4444;margin-right:7px;vertical-align:middle}
    .pp-note.overdue b{color:#dc2626}
    .pp-notes-empty{padding:26px 16px;text-align:center;color:#6b7280;font-size:13px}
    .pp-profile-toggle{cursor:pointer}
  `;
  document.head.appendChild(style);

  /* ---------------- popup helpers ---------------- */

  function makePop(extraClass) {
    const pop = document.createElement("div");
    pop.className = `pp-pop ${extraClass || ""}`;
    document.body.appendChild(pop);
    return pop;
  }

  function place(pop, anchor) {
    const rect = anchor.getBoundingClientRect();
    pop.style.top = `${Math.round(rect.bottom + 8)}px`;
    pop.style.left = "auto";
    pop.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
  }

  const pops = [];
  function closeAll(except) {
    pops.forEach(pop => { if (pop !== except) pop.classList.remove("open"); });
  }

  function toggle(pop, anchor, onOpen) {
    const open = !pop.classList.contains("open");
    closeAll(pop);
    if (open) {
      if (onOpen) onOpen();
      place(pop, anchor);
      pop.classList.add("open");
    } else {
      pop.classList.remove("open");
    }
  }

  /* ---------------- profile: name / role / avatar ---------------- */

  function profileElement() {
    return document.querySelector(".topbar .top-profile, .topbar .admin-chip, .top-profile");
  }

  function fillProfile() {
    const s = session();
    if (!s.name) return;
    const profile = profileElement();
    if (!profile) return;
    const role = s.roleName || ROLE_LABEL[roleKey()] || "";
    const initials = s.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("") || "U";

    const avatar = profile.querySelector(".profile-avatar, .avatar");
    if (avatar) avatar.textContent = avatar.textContent.trim().length > 1 ? initials : initials[0];

    const name = profile.querySelector("strong, b") || profile.querySelector("#topUserName");
    if (name) name.textContent = s.name;

    const roleNode = name && name.nextElementSibling;
    if (roleNode && /^(SPAN|SMALL)$/.test(roleNode.tagName)) roleNode.textContent = role;
  }

  /* ---------------- profile dropdown ---------------- */

  const menu = makePop("pp-profile-menu");
  pops.push(menu);

  function renderMenu() {
    const s = session();
    const items = [];
    if (api.can("password", "edit")) {
      items.push(`<a class="pp-item" href="${esc(api.url("pages/change-password.html"))}"><span>⚿</span>Change Password</a>`);
    }
    items.push(`<button type="button" class="pp-item danger" data-pp-logout><span>⎋</span>Sign out</button>`);
    menu.innerHTML = `
      <div class="pp-pop-head">
        <strong>${esc(s.name || "Signed in")}</strong>
        <span>${esc(s.email || s.roleName || ROLE_LABEL[roleKey()] || "")}</span>
      </div>
      ${items.join("")}
    `;
  }

  menu.addEventListener("click", event => {
    if (event.target.closest("[data-pp-logout]")) {
      menu.classList.remove("open");
      api.logout();
    }
  });

  // The chevron button (or the whole profile block when there is none).
  function profileToggle(target) {
    const profile = target.closest(".top-profile, .admin-chip");
    if (!profile || !profile.closest(".topbar, header")) return null;
    return profile;
  }

  /* ---------------- notifications ---------------- */

  const notes = makePop("pp-notes");
  pops.push(notes);
  let noteItems = [];
  let noteError = "";

  const seenKey = () => `pinnapay_seen_notifications_${session().id || ""}`;
  function seenIds() {
    try { return new Set(JSON.parse(localStorage.getItem(seenKey())) || []); } catch { return new Set(); }
  }
  function markSeen() {
    const ids = noteItems.map(item => item.id);
    localStorage.setItem(seenKey(), JSON.stringify(ids));
  }

  function bells() {
    return [...document.querySelectorAll(".notification-button")].filter(b => b.id !== "refreshManager");
  }

  // Manager/agent dashboards only have a refresh button: add a bell next to it.
  function ensureBell() {
    if (bells().length) return;
    const refresh = document.getElementById("refreshManager");
    if (!refresh) return;
    const bell = document.createElement("button");
    bell.type = "button";
    bell.className = refresh.className;
    bell.id = "notificationButton";
    bell.setAttribute("aria-label", "Notifications");
    bell.innerHTML = "♧<i></i>";
    refresh.insertAdjacentElement("afterend", bell);
  }

  function updateDots() {
    const seen = seenIds();
    const unseen = noteItems.some(item => !seen.has(item.id));
    bells().forEach(bell => {
      const dot = bell.querySelector("i");
      if (dot) dot.style.display = unseen ? "" : "none";
      bell.title = noteItems.length ? `${noteItems.length} notification${noteItems.length === 1 ? "" : "s"}` : "No new notifications";
    });
  }

  function timeLabel(at) {
    if (!at) return "";
    const date = new Date(at);
    const diff = Date.now() - date.getTime();
    const mins = Math.round(Math.abs(diff) / 60000);
    if (mins < 1) return "just now";
    const span = mins < 60 ? `${mins} min` : mins < 1440 ? `${Math.round(mins / 60)} h` : `${Math.round(mins / 1440)} d`;
    return diff >= 0 ? `${span} ago` : `in ${span}`;
  }

  function renderNotes() {
    const seen = seenIds();
    const body = noteError
      ? `<div class="pp-notes-empty">${esc(noteError)}</div>`
      : noteItems.length
        ? noteItems.map(item => `
            <a class="pp-note ${seen.has(item.id) ? "" : "new"} ${item.type === "followup-overdue" ? "overdue" : ""}"
               href="${esc(pageUrl(item.link))}">
              <b>${esc(item.title)}</b>
              ${item.text ? `<span>${esc(item.text)}</span>` : ""}
              <small>${esc(timeLabel(item.at))}</small>
            </a>`).join("")
        : `<div class="pp-notes-empty">You're all caught up.</div>`;
    notes.innerHTML = `
      <div class="pp-notes-head">
        <strong>Notifications</strong>
        <button type="button" data-pp-refresh>Refresh</button>
      </div>
      <div class="pp-notes-list">${body}</div>
    `;
  }

  notes.addEventListener("click", event => {
    if (event.target.closest("[data-pp-refresh]")) {
      event.preventDefault();
      loadNotes().then(() => { renderNotes(); markSeen(); updateDots(); });
    }
  });

  async function loadNotes() {
    try {
      noteItems = (await api.get("/notifications")).data || [];
      noteError = "";
    } catch (error) {
      noteError = api.errorMessage(error);
    }
    updateDots();
  }

  /* ---------------- clicks ---------------- */

  // Capture phase: runs before the pages' own handlers, so the old
  // "chevron = sign out" and "bell = toast" behaviour is replaced.
  document.addEventListener("click", event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(".pp-pop")) return;

    const bell = target.closest(".notification-button");
    if (bell && bell.id !== "refreshManager") {
      event.preventDefault();
      event.stopImmediatePropagation();
      toggle(notes, bell, () => {
        renderNotes();
        markSeen();
        loadNotes().then(() => { if (notes.classList.contains("open")) { renderNotes(); markSeen(); updateDots(); } });
      });
      updateDots();
      return;
    }

    const profile = profileToggle(target);
    if (profile) {
      event.preventDefault();
      event.stopImmediatePropagation();
      toggle(menu, profile, renderMenu);
      return;
    }

    closeAll();
  }, true);

  document.addEventListener("keydown", event => { if (event.key === "Escape") closeAll(); });
  window.addEventListener("resize", () => closeAll());
  window.addEventListener("scroll", () => closeAll(), true);

  /* ---------------- start ---------------- */

  function start() {
    ensureBell();
    const profile = profileElement();
    if (profile) {
      profile.classList.add("pp-profile-toggle");
      const chevron = profile.querySelector("button");
      if (chevron) chevron.title = "Account";
    }
    fillProfile();
    updateDots();
    loadNotes();
    setInterval(() => { if (!document.hidden) loadNotes(); }, POLL_MS);
    if (api.ready) api.ready.then(fillProfile).catch(() => {});
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
