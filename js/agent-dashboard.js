/* Agent dashboard overview — the agent's own figures from the backend (GET /api/dashboard).
   Same layout as the manager dashboard; the team panels show the agent's
   follow-ups and monthly target instead. */
(() => {
  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);
  const section = document.querySelector('.manager-content');

  const session = api.getSession();
  if (!session) {
    if (section) section.innerHTML = '<div class="manager-alert">No active login session found. Please sign in first.</div>';
    return;
  }

  const fmt = n => Number(n || 0).toLocaleString();
  const initials = s => String(s || 'A').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = at => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  const name = session.name || 'Agent';
  $('managerName').textContent = name;
  $('sidebarManagerName').textContent = name;
  $('managerInitial').textContent = initials(name);
  $('managerAvatar').textContent = initials(name);
  $('managerDate').textContent = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

  async function load() {
    let data;
    try {
      data = await api.get('/dashboard');
    } catch (error) {
      if (section) section.insertAdjacentHTML('afterbegin', `<div class="manager-alert">${esc(api.errorMessage(error))}</div>`);
      return;
    }

    const followups = data.upcomingFollowups || [];

    $('followupsDueCount').textContent = fmt(followups.length);
    $('teamLeadsCount').textContent = fmt(data.kpis.leads);
    $('teamMerchantsCount').textContent = fmt(data.kpis.merchants);
    $('teamApplicationsCount').textContent = data.kpis.openApplications === null ? '—' : fmt(data.kpis.openApplications);

    const stages = ['New', 'Contacted', 'Interested', 'Negotiation', 'Closed Won'];
    const byStatus = Object.fromEntries(data.leadStatus.map(s => [s.status, s]));
    $('teamLeadStatuses').innerHTML = data.kpis.leads
      ? stages.map(s => {
          const n = byStatus[s] ? byStatus[s].count : 0;
          const p = Math.round(byStatus[s] ? byStatus[s].percent : 0);
          return `<div class="manager-status-row"><div class="manager-status-meta"><strong>${s}</strong><span>${n} · ${p}%</span></div><div class="manager-progress"><i style="width:${p}%"></i></div></div>`;
        }).join('')
      : '<div class="manager-empty">No leads are currently assigned to you.</div>';

    $('teamAgentList').innerHTML = followups.length
      ? followups.map(f => `<a class="manager-team-person" href="lead-details.html?id=${encodeURIComponent(f.leadId)}" style="text-decoration:none;color:inherit"><div class="manager-team-avatar">${esc(initials(f.business))}</div><div><strong>${esc(f.business || f.leadCode)}</strong><span>${esc(f.note || f.phone || '')}</span></div><div class="manager-team-count"${f.overdue ? ' style="color:#dc2626"' : ''}>${f.overdue ? 'Overdue · ' : ''}${esc(when(f.at))}</div></a>`).join('')
      : '<div class="manager-empty">No follow-ups scheduled in the next 7 days.</div>';

    const t = data.myTarget;
    const rows = t ? [
      ['Leads', t.leadsTarget, t.leadsAchieved, false],
      ['Merchants', t.merchantsTarget, t.merchantsAchieved, false],
      ['Deals', t.dealsTarget, t.dealsAchieved, false],
      ['Sales Value', t.salesValueTarget, t.salesValueAchieved, true],
    ] : [];
    $('teamPerformanceBody').innerHTML = rows.length
      ? rows.map(([label, target, achieved, money]) => {
          const pct = Number(target) ? Math.min(100, Math.round((Number(achieved) / Number(target)) * 100)) : 0;
          const show = n => (money ? '$' : '') + fmt(n);
          return `<tr><td><div class="agent-person"><i>${esc(label[0])}</i><b>${esc(label)}</b></div></td><td>${show(target)}</td><td>${show(achieved)}</td><td>${pct}%</td></tr>`;
        }).join('')
      : '<tr><td colspan="4">No target assigned for this month.</td></tr>';
  }


  // KPI cards open their module (same as the admin dashboard), only
  // when the user may open that module.
  const CARD_MODULE = { 'leads.html': 'leads', 'merchants.html': 'merchants', 'applications.html': 'applications', 'targets.html': 'targets' };
  document.querySelectorAll('[data-dashboard-link]').forEach(card => {
    const link = card.dataset.dashboardLink;
    const module = CARD_MODULE[link];
    if (module && !api.can(module, 'view')) {
      card.removeAttribute('data-dashboard-link');
      card.removeAttribute('role');
      card.removeAttribute('tabindex');
      return;
    }
    card.style.cursor = 'pointer';
    card.addEventListener('click', () => { location.href = link; });
    card.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        location.href = link;
      }
    });
  });

  load();

  $('refreshManager').onclick = () => load();
  $('managerLogout').onclick = () => api.logout();
  $('managerSearch').addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.currentTarget.value.trim()) {
      location.href = 'leads.html';
    }
  });
})();
