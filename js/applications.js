/* PINNAPAY CRM APPLICATIONS MODULE (data from the backend) */
(() => {
  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  const statusClass = s => ({
    Draft: 'draft',
    Submitted: 'submitted',
    'Under Review': 'review',
    'Pending Documents': 'documents',
    Approved: 'approved',
    Rejected: 'rejected',
    Activated: 'activated'
  }[s] || 'draft');

  let records = [];
  let agents = [];
  let editing = null;

  const toast = msg => {
    const t = $('applicationToast');
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2800);
  };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

  const today = () => new Date().toISOString().slice(0, 10);

  async function load() {
    const all = [];
    let page = 1;
    for (;;) {
      const res = await api.get('/applications', { page, pageSize: 200 });
      all.push(...res.data);
      if (all.length >= res.total || res.data.length === 0) break;
      page += 1;
    }
    records = all;
  }

  async function reload() {
    try {
      await load();
    } catch (error) {
      toast(api.errorMessage(error));
    }
    render();
  }

  // Text boxes stay as they are; suggestions come from real users/devices.
  function addSuggestions(inputId, listId, values) {
    const input = $(inputId);
    if (!input) return;
    let list = $(listId);
    if (!list) {
      list = document.createElement('datalist');
      list.id = listId;
      document.body.appendChild(list);
    }
    list.innerHTML = values.map(v => `<option value="${esc(v)}"></option>`).join('');
    input.setAttribute('list', listId);
    input.setAttribute('autocomplete', 'off');
  }

  async function setupSuggestions() {
    try {
      agents = (await api.lookupUsers()).filter(u => u.role === 'Agent' || u.role === 'Manager');
      addSuggestions('appAgent', 'appAgentList', agents.map(a => a.name));
    } catch { /* no suggestions */ }
    try {
      const devices = (await api.get('/devices', { status: 'Active' })).data;
      addSuggestions('appDevice', 'appDeviceList', devices.map(d => d.name));
    } catch { /* no suggestions */ }
  }

  function render() {
    const search = ($('applicationSearch').value || '').toLowerCase().trim();
    const status = $('applicationStatusFilter').value;
    const category = $('applicationCategoryFilter').value;

    const filtered = records.filter(r =>
      (!search || [r.code, r.business, r.owner, r.agent, r.phone, r.device]
        .some(v => String(v || '').toLowerCase().includes(search))) &&
      (!status || r.status === status) &&
      (!category || r.category === category)
    );

    $('totalApplications').textContent = records.length;

    $('reviewApplications').textContent =
      records.filter(r => r.status === 'Under Review').length;

    $('approvedApplications').textContent =
      records.filter(r => ['Approved', 'Activated'].includes(r.status)).length;

    $('pendingDocumentsApplications').textContent =
      records.filter(r => r.status === 'Pending Documents').length;

    $('applicationResultCount').textContent =
      `${filtered.length} record${filtered.length === 1 ? '' : 's'}`;

    $('applicationFooterCount').textContent =
      `Showing ${filtered.length} application${filtered.length === 1 ? '' : 's'}`;

    $('applicationsTableBody').innerHTML = filtered.map(r => `
      <tr>
        <td><strong>${esc(r.code)}</strong></td>

        <td>
          <div class="application-business">
            <strong>${esc(r.business)}</strong>
            <small>${esc(r.owner)}</small>
          </div>
        </td>

        <td>${esc(r.phone)}</td>
        <td>${esc(r.category)}</td>
        <td>${esc(r.device || '—')}</td>
        <td>${esc(r.agent || '—')}</td>
        <td>${esc(r.date || '—')}</td>

        <td>
          <span class="application-status application-status-${statusClass(r.status)}">
            ${esc(r.status)}
          </span>
        </td>

        <td>
          <div class="application-actions">
            <button class="application-action-btn" data-view="${esc(r.id)}">View</button>
            <button class="application-action-btn" data-edit="${esc(r.id)}">Edit</button>
            <button class="application-action-btn delete" data-delete="${esc(r.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join('');

    $('applicationEmptyState').hidden = filtered.length > 0;
  }

  function openModal(r = null) {
    editing = r?.id || null;

    $('applicationForm').reset();

    $('applicationModalTitle').textContent =
      r ? 'Edit Application' : 'Add New Application';

    const idField = $('appId');
    if (idField) idField.readOnly = !!r; // the Application ID is fixed once created

    if (r) {
      const f = $('applicationForm');
      const values = { ...r, applicationId: r.code };

      for (const [k, v] of Object.entries(values)) {
        const el = f.elements[k];

        if (el && el.type !== 'checkbox' && el.type !== undefined) {
          el.value = v ?? '';
        }
      }

      f.querySelectorAll('[name="documents"]').forEach(c => {
        c.checked = (r.documents || []).includes(c.value);
      });
    } else {
      $('appDate').value = today();
      $('appQuantity').value = 1;
    }

    $('applicationModalOverlay').hidden = false;
  }

  function closeModal() {
    $('applicationModalOverlay').hidden = true;
    editing = null;
  }

  $('addApplicationButton').addEventListener('click', () => openModal());

  $('closeApplicationModal').addEventListener('click', closeModal);

  $('cancelApplicationForm').addEventListener('click', closeModal);

  $('applicationModalOverlay').addEventListener('click', e => {
    if (e.target === $('applicationModalOverlay')) {
      closeModal();
    }
  });

  $('applicationForm').addEventListener('submit', async e => {
    e.preventDefault();

    const f = e.target;
    const data = Object.fromEntries(new FormData(f).entries());

    data.documents = [...f.querySelectorAll('[name="documents"]:checked')]
      .map(c => c.value);

    const code = (data.applicationId || '').trim();
    delete data.applicationId;
    if (!editing && code) data.code = code;

    // agent name -> user id
    const agentName = String(data.agent || '').trim();
    delete data.agent;
    if (agentName) {
      const agent = agents.find(a => a.name.toLowerCase() === agentName.toLowerCase());
      if (!agent) {
        toast(`No active agent named "${agentName}".`);
        return;
      }
      data.agentId = agent.id;
    } else if (editing) {
      data.agentId = null;
    }

    if (!data.quantity) data.quantity = 1;

    try {
      if (editing) {
        await api.patch(`/applications/${encodeURIComponent(editing)}`, data);
        toast('Application updated');
      } else {
        await api.post('/applications', data);
        toast('Application saved');
      }
      closeModal();
      await reload();
    } catch (error) {
      toast(api.errorMessage(error));
    }
  });

  $('applicationSearch').addEventListener('input', render);

  $('applicationStatusFilter').addEventListener('change', render);

  $('applicationCategoryFilter').addEventListener('change', render);

  $('clearApplicationFilters').addEventListener('click', () => {
    $('applicationSearch').value = '';
    $('applicationStatusFilter').value = '';
    $('applicationCategoryFilter').value = '';
    render();
  });

  $('applicationsTableBody').addEventListener('click', async e => {
    const v = e.target.dataset.view;
    const ed = e.target.dataset.edit;
    const del = e.target.dataset.delete;

    if (v) {
      sessionStorage.setItem('pinnapay_application_view_id', v);
      location.href = 'applications-details.html?id=' + encodeURIComponent(v);
    } else if (ed) {
      openModal(records.find(r => r.id === ed));
    } else if (del && confirm('Delete this application? This cannot be undone.')) {
      try {
        await api.del(`/applications/${encodeURIComponent(del)}`);
        records = records.filter(r => r.id !== del);
        render();
        toast('Application deleted');
      } catch (error) {
        toast(api.errorMessage(error));
      }
    }
  });

  document.querySelectorAll('[data-module]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      toast(`${a.dataset.module} module is not available yet`);
    });
  });

  const logout = $('logoutButton');
  if (logout) logout.addEventListener('click', () => api.logout());

  render();

  Promise.all([reload(), setupSuggestions()]).then(() => {
    const pendingEdit = sessionStorage.getItem('pinnapay_application_edit_id');

    if (pendingEdit) {
      sessionStorage.removeItem('pinnapay_application_edit_id');

      const target = records.find(r => r.id === pendingEdit);

      if (target) openModal(target);
    }
  });
})();
