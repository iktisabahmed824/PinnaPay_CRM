/* PINNAPAY ADMIN DASHBOARD - LIVE DATA FROM THE BACKEND (GET /api/dashboard) */
(() => {
  const api = window.PinnaPayAPI;
  const session = api.getSession();
  if (!session) return; // api.js is already redirecting to the login page

  const $ = id => document.getElementById(id);
  const fmt = n => Number(n || 0).toLocaleString();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  if ($('adminName')) $('adminName').textContent = session.name || 'Admin';

  const logout = $('logoutButton');
  if (logout) logout.onclick = () => api.logout();

  const notif = $('notificationButton');
  if (notif) notif.onclick = () => location.reload();

  const toast = msg => (window.showToast ? window.showToast(msg) : console.warn(msg));

  function renderKpis(kpis) {
    const cardNums = document.querySelectorAll('.kpi-number');
    if (cardNums[0]) cardNums[0].textContent = fmt(kpis.leads);
    if (cardNums[1]) cardNums[1].textContent = fmt(kpis.merchants);
    if (cardNums[2]) cardNums[2].textContent = kpis.openApplications === null ? '—' : fmt(kpis.openApplications);
    // the card is labelled "Sales This Month"
    if (cardNums[3]) cardNums[3].textContent = '$' + fmt(kpis.salesValueThisMonth);
  }

  // Lead Sources legend + donut
  function renderSources(sources, totalLeads) {
    const sourceColors = ['dot-orange', 'dot-gold', 'dot-teal', 'dot-blue', 'dot-purple'];
    const colors = ['#fe5a01', '#ffb900', '#2eb8a6', '#5b8def', '#8b5cf6'];

    const sourcePanel = document.querySelector('.source-legend');
    if (sourcePanel) {
      sourcePanel.innerHTML = sources.map((s, i) => `
        <div>
          <i class="source-dot ${sourceColors[i]}"></i>
          <span>${esc(s.source)}</span>
          <strong>${Math.round(s.percent)}%</strong>
        </div>
      `).join('');
    }

    const donut = document.querySelector('.donut-chart');
    if (donut) {
      let gradient = '';
      let start = 0;
      sources.forEach((s, i) => {
        const end = start + s.percent;
        gradient += `${colors[i]} ${start}% ${end}%,`;
        start = end;
      });
      if (!totalLeads) gradient = '#eef1f5 0% 100%';
      donut.style.background = `conic-gradient(${gradient.replace(/,$/, '')})`;

      const inner = donut.querySelector('div');
      if (inner) {
        inner.innerHTML = `
          <strong>${fmt(totalLeads)}</strong>
          <span>Total leads</span>
        `;
      }
    }
  }

  // Lead Status bars (same five stages as before)
  function renderStatuses(leadStatus) {
    const statusList = document.querySelector('.status-list');
    if (!statusList) return;
    const stages = ['New', 'Contacted', 'Interested', 'Negotiation', 'Closed Won'];
    const colors = ['#fe5a01', '#ffb900', '#2eb8a6', '#5b8def', '#43b581'];
    const byName = Object.fromEntries(leadStatus.map(s => [s.status, s]));

    statusList.innerHTML = stages.map((stage, i) => {
      const s = byName[stage] || { count: 0, percent: 0 };
      const percentage = Math.round(s.percent);
      return `
        <div class="status-item">
          <div>
            <strong>${stage}</strong>
            <span>${fmt(s.count)} <b>${percentage}%</b></span>
          </div>
          <div class="progress">
            <i style="width:${percentage}%;background:${colors[i]}"></i>
          </div>
        </div>
      `;
    }).join('');
  }

  // Agent performance table
  function renderAgents(rows) {
    const agentBody = document.querySelector('.agent-table tbody');
    if (!agentBody) return;

    agentBody.innerHTML = rows.length
      ? rows.map(row => {
          const achieved = row.dealsTarget ? row.dealsAchieved : (row.leadsAchieved || 0);
          const percentage = row.targetPercent || 0;
          return `
          <tr>
            <td>
              <span class="agent-person">
                <i>${esc(row.name.split(' ').map(x => x[0]).slice(0, 2).join(''))}</i>
                <b>${esc(row.name)}</b>
              </span>
            </td>
            <td>${fmt(row.leads)}</td>
            <td>${fmt(achieved)}</td>
            <td>
              <span class="target-pill ${percentage < 100 ? 'target-mid' : ''}">
                ${percentage ? percentage + '%' : '—'}
              </span>
            </td>
          </tr>
        `;
        }).join('')
      : `<tr><td colspan="4">No agent data yet</td></tr>`;
  }

  // Lead trend line
  function renderTrend(trend) {
    const plot = document.querySelector('.plot svg');
    if (!plot) return;
    const counts = trend.map(t => t.count);
    const max = Math.max(1, ...counts);

    const points = counts.map((value, index) => {
      const x = index * (700 / Math.max(1, counts.length - 1));
      const y = 190 - (value / max * 155);
      return `${x} ${y}`;
    }).join(' L');

    const path = 'M' + points;
    plot.innerHTML = `
      <path class="area-path" d="${path} L700 220 L0 220Z"/>
      <path class="main-path" d="${path}"/>
    `;

    const xLabels = document.querySelector('.x-labels');
    if (xLabels) xLabels.innerHTML = trend.map(t => `<span>${esc(t.label)}</span>`).join('');
  }

  async function load(months = 6) {
    try {
      const data = await api.get('/dashboard', { months });
      renderKpis(data.kpis);
      renderSources(data.leadSources, data.kpis.leads);
      renderStatuses(data.leadStatus);
      renderAgents(data.agentPerformance);
      renderTrend(data.leadTrend);
    } catch (error) {
      toast(api.errorMessage(error));
    }
  }

  load(6);

  const trendButtons = document.querySelectorAll('.segmented button');
  trendButtons.forEach(button => {
    button.addEventListener('click', async () => {
      trendButtons.forEach(b => b.classList.remove('selected'));
      button.classList.add('selected');
      const value = button.textContent.trim();
      const months = value === '7D' || value === '30D' ? 1 : value === '3M' ? 3 : value === '1Y' ? 12 : 6;
      try {
        const data = await api.get('/dashboard', { months });
        renderTrend(data.leadTrend);
      } catch (error) {
        toast(api.errorMessage(error));
      }
    });
  });

  // Global search: first lead, then merchant, then application
  const search = $('globalSearch');
  if (search) {
    search.addEventListener('keydown', async e => {
      if (e.key !== 'Enter') return;
      const q = search.value.trim();
      if (q.length < 2) return;
      try {
        const found = await api.get('/search', { q });
        if (found.leads[0]) location.href = `lead-details.html?id=${encodeURIComponent(found.leads[0].id)}`;
        else if (found.merchants[0]) location.href = `merchant-details.html?id=${encodeURIComponent(found.merchants[0].id)}`;
        else if (found.applications[0]) location.href = `applications-details.html?id=${encodeURIComponent(found.applications[0].id)}`;
        else toast('No matching saved record found.');
      } catch (error) {
        toast(api.errorMessage(error));
      }
    });
  }

  const dateButton = $('dateFilter');
  if (dateButton) {
    dateButton.onclick = () => toast('Dashboard date filtering will be added in the next update.');
  }

  // KPI cards open their module
  document.querySelectorAll('[data-dashboard-link]').forEach(card => {
    card.style.cursor = 'pointer';
    card.addEventListener('click', () => { window.location.href = card.dataset.dashboardLink; });
    card.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        window.location.href = card.dataset.dashboardLink;
      }
    });
  });
})();
