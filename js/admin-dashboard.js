/* PINNAPAY ADMIN DASHBOARD - DYNAMIC LOCAL DATA */
(() => {
  const session = JSON.parse(localStorage.getItem('pinnapay_demo_session') || 'null');
  if (!session) { location.replace('../login.html'); return; }

  const $ = id => document.getElementById(id);

  const read = (key, fallback = []) => {
    try {
      const x = JSON.parse(localStorage.getItem(key));
      return Array.isArray(x) ? x : fallback;
    } catch {
      return fallback;
    }
  };

  const leads = read('pinnapay_leads_v1');
  const merchants = read('pinnapay_merchants_v1');
  const apps = read('pinnapay_applications_v1');
  const devices = read('pinnapay_pos_devices_v1');
  const attendance = read('pinnapay_attendance_v1');
  const targets = read('pinnapay_targets_v1');

  if ($('adminName')) $('adminName').textContent = session.name || 'Admin';

  const logout = $('logoutButton');
  if (logout) {
    logout.onclick = () => {
      localStorage.removeItem('pinnapay_demo_session');
      location.href = '../login.html';
    };
  }

  const notif = $('notificationButton');
  if (notif) notif.onclick = () => location.reload();

  const fmt = n => Number(n || 0).toLocaleString();

  const cardNums = document.querySelectorAll('.kpi-number');

  if (cardNums[0]) cardNums[0].textContent = fmt(leads.length);
  if (cardNums[1]) cardNums[1].textContent = fmt(merchants.length);

  if (cardNums[2]) {
    cardNums[2].textContent = fmt(
      apps.filter(a => !['Approved', 'Activated', 'Rejected'].includes(a.status)).length
    );
  }

  if (cardNums[3]) {
    const sales = targets.reduce(
      (sum, t) => sum + Number(t.salesValueAchieved || 0),
      0
    );
    cardNums[3].textContent = '$' + fmt(sales);
  }

  // Lead Sources
  const sourceNames = ['Cold Calling', 'Referral', 'Online Form', 'Trade Show', 'Other'];
  const sourceColors = ['dot-orange', 'dot-gold', 'dot-teal', 'dot-blue', 'dot-purple'];

  const sourcePanel = document.querySelector('.source-legend');

  if (sourcePanel) {
    sourcePanel.innerHTML = sourceNames.map((source, i) => {
      const count = leads.filter(l => (l.source || 'Other') === source).length;
      const percentage = leads.length
        ? Math.round(count / leads.length * 100)
        : 0;

      return `
        <div>
          <i class="source-dot ${sourceColors[i]}"></i>
          <span>${source}</span>
          <strong>${percentage}%</strong>
        </div>
      `;
    }).join('');
  }

  // Donut chart
  const donut = document.querySelector('.donut-chart');

  if (donut) {
    const colors = ['#fe5a01', '#ffb900', '#2eb8a6', '#5b8def', '#8b5cf6'];

    const percentages = sourceNames.map(source => {
      const count = leads.filter(l => (l.source || 'Other') === source).length;
      return leads.length ? count / leads.length * 100 : 0;
    });

    let gradient = '';
    let start = 0;

    percentages.forEach((percentage, index) => {
      const end = start + percentage;
      gradient += `${colors[index]} ${start}% ${end}%,`;
      start = end;
    });

    if (!leads.length) {
      gradient = '#eef1f5 0% 100%';
    }

    donut.style.background = `conic-gradient(${gradient})`;

    const inner = donut.querySelector('div');

    if (inner) {
      inner.innerHTML = `
        <strong>${fmt(leads.length)}</strong>
        <span>Total leads</span>
      `;
    }
  }

  // Lead Status
  const statusList = document.querySelector('.status-list');

  if (statusList) {
    const stages = ['New', 'Contacted', 'Interested', 'Negotiation', 'Closed Won'];
    const colors = ['#fe5a01', '#ffb900', '#2eb8a6', '#5b8def', '#43b581'];

    statusList.innerHTML = stages.map((stage, i) => {
      const count = leads.filter(l => l.status === stage).length;
      const percentage = leads.length
        ? Math.round(count / leads.length * 100)
        : 0;

      return `
        <div class="status-item">
          <div>
            <strong>${stage}</strong>
            <span>${fmt(count)} <b>${percentage}%</b></span>
          </div>
          <div class="progress">
            <i style="width:${percentage}%;background:${colors[i]}"></i>
          </div>
        </div>
      `;
    }).join('');
  }

  // Agent performance
  const agentBody = document.querySelector('.agent-table tbody');

  if (agentBody) {
    const names = [
      ...new Set([
        ...leads.map(l => l.agent),
        ...targets.map(t => t.employeeName || t.employee || t.agent)
      ])
    ].filter(Boolean);

    const rows = names.map(name => {
      const leadCount = leads.filter(l => l.agent === name).length;

      const targetRecord = targets.find(
        t => (t.employeeName || t.employee || t.agent) === name
      );

      const achieved = Number(
        targetRecord?.dealsAchieved || targetRecord?.leadsAchieved || 0
      );

      const target = Number(
        targetRecord?.dealsTarget || targetRecord?.leadsTarget || 0
      );

      const percentage = target
        ? Math.round(achieved / target * 100)
        : 0;

      return {
        name,
        leadCount,
        achieved,
        percentage
      };
    }).sort((a, b) => b.leadCount - a.leadCount).slice(0, 5);

    agentBody.innerHTML = rows.length
      ? rows.map(row => `
          <tr>
            <td>
              <span class="agent-person">
                <i>${row.name.split(' ').map(x => x[0]).slice(0, 2).join('')}</i>
                <b>${row.name}</b>
              </span>
            </td>
            <td>${row.leadCount}</td>
            <td>${row.achieved}</td>
            <td>
              <span class="target-pill ${row.percentage < 100 ? 'target-mid' : ''}">
                ${row.percentage ? row.percentage + '%' : '—'}
              </span>
            </td>
          </tr>
        `).join('')
      : `<tr><td colspan="4">No agent data yet</td></tr>`;
  }

  // Lead Trend
  const trendButtons = document.querySelectorAll('.segmented button');
  const plot = document.querySelector('.plot svg');

  function renderTrend(months = 6) {
    if (!plot) return;

    const now = new Date();
    const labels = [];
    const counts = [];

    for (let i = months - 1; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);

      labels.push(date.toLocaleString('en-US', {
        month: 'short'
      }));

      counts.push(
        leads.filter(l => {
          const leadDate = new Date(l.created || l.createdAt || 0);

          return leadDate.getFullYear() === date.getFullYear() &&
                 leadDate.getMonth() === date.getMonth();
        }).length
      );
    }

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

    if (xLabels) {
      xLabels.innerHTML = labels.map(label => `<span>${label}</span>`).join('');
    }
  }

  renderTrend(6);

  trendButtons.forEach(button => {
    button.addEventListener('click', () => {
      trendButtons.forEach(b => b.classList.remove('selected'));
      button.classList.add('selected');

      const value = button.textContent.trim();

      renderTrend(
        value === '7D' ? 1 :
        value === '30D' ? 1 :
        value === '3M' ? 3 :
        value === '1Y' ? 12 : 6
      );
    });
  });

  // Global search
  const search = $('globalSearch');

  if (search) {
    search.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;

      const query = search.value.trim().toLowerCase();
      if (!query) return;

      const foundLead = leads.find(l =>
        [l.business, l.contact, l.phone, l.email, l.id]
          .some(v => String(v || '').toLowerCase().includes(query))
      );

      const foundMerchant = merchants.find(m =>
        [m.business, m.owner, m.phone, m.email, m.id]
          .some(v => String(v || '').toLowerCase().includes(query))
      );

      const foundApplication = apps.find(a =>
        [a.business, a.owner, a.id]
          .some(v => String(v || '').toLowerCase().includes(query))
      );

      if (foundLead) {
        location.href = `lead-details.html?id=${encodeURIComponent(foundLead.id)}`;
      } else if (foundMerchant) {
        location.href = 'merchants.html';
      } else if (foundApplication) {
        location.href = 'applications.html';
      } else {
        window.showToast?.('No matching saved record found.');
      }
    });
  }

  // Date filter notice
  const dateButton = $('dateFilter');

  if (dateButton) {
    dateButton.onclick = () => {
      window.showToast?.('Dashboard date filtering will be added in the next update.');
    };
  }
// =====================================
// DASHBOARD KPI CARDS NAVIGATION
// =====================================

document.querySelectorAll('[data-dashboard-link]').forEach(card => {

    card.style.cursor = 'pointer';

    card.addEventListener('click', () => {
        window.location.href = card.dataset.dashboardLink;
    });

    card.addEventListener('keydown', event => {

        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            window.location.href = card.dataset.dashboardLink;
        }

    });

});

})();