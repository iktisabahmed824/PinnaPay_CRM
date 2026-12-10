/* Manager dashboard overview — team figures from the backend (GET /api/dashboard). */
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
  const initials = s => String(s || 'M').split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const name = session.name || (session.role === 'agent' ? 'Agent' : 'Manager');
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

    const team = data.team || { agentsCount: 0, agents: [] };
    const agents = team.agents;

    $('teamAgentsCount').textContent = fmt(team.agentsCount);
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
      : '<div class="manager-empty">No leads are currently assigned to your team.</div>';

    $('teamAgentList').innerHTML = agents.length
      ? agents.map(a => `<div class="manager-team-person"><div class="manager-team-avatar">${esc(initials(a.name))}</div><div><strong>${esc(a.name)}</strong><span>${esc(a.email || 'Sales Agent')}</span></div><div class="manager-team-count">${a.leads} leads · ${a.merchants} merchants</div></div>`).join('')
      : '<div class="manager-empty">No agents assigned yet. Assign agents to this Manager in Admin → User Management.</div>';

    $('teamPerformanceBody').innerHTML = agents.length
      ? agents.map(a => `<tr><td><div class="agent-person"><i>${esc(initials(a.name))}</i><b>${esc(a.name)}</b></div></td><td>${fmt(a.leads)}</td><td>${fmt(a.merchants)}</td><td>$${fmt(a.salesValue)}</td></tr>`).join('')
      : '<tr><td colspan="4">No assigned agents to display.</td></tr>';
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
