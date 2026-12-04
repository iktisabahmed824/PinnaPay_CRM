/* PINNAPAY CRM APPLICATIONS MODULE */
(() => {
  const KEY = 'pinnapay_applications_v1';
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

  let records = JSON.parse(localStorage.getItem(KEY) || '[]');
  let editing = null;

  const save = () => localStorage.setItem(KEY, JSON.stringify(records));

  const toast = msg => {
    const t = $('applicationToast');
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2400);
  };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

  const today = () => new Date().toISOString().slice(0, 10);

  function render() {
    const search = ($('applicationSearch').value || '').toLowerCase().trim();
    const status = $('applicationStatusFilter').value;
    const category = $('applicationCategoryFilter').value;

    const filtered = records.filter(r =>
      (!search || [r.id, r.business, r.owner, r.agent, r.phone, r.device]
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
        <td><strong>${esc(r.id)}</strong></td>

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

    if (r) {
      const f = $('applicationForm');

      for (const [k, v] of Object.entries(r)) {
        const el = f.elements[k];

        if (el && el.type !== 'checkbox') {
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

  $('applicationForm').addEventListener('submit', e => {
    e.preventDefault();

    const f = e.target;
    const data = Object.fromEntries(new FormData(f).entries());

    data.documents = [...f.querySelectorAll('[name="documents"]:checked')]
      .map(c => c.value);

    data.id = (data.applicationId || '').trim() ||
      editing ||
      `APP-${Date.now().toString().slice(-7)}`;

    delete data.applicationId;

    data.quantity = Number(data.quantity || 1);

    const idx = records.findIndex(r => r.id === editing);

    if (idx >= 0) {
      records[idx] = { ...records[idx], ...data };
      toast('Application updated');
    } else {
      records.unshift({
        ...data,
        createdAt: new Date().toISOString()
      });

      toast('Application saved');
    }

    save();
    render();
    closeModal();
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

  $('applicationsTableBody').addEventListener('click', e => {
    const v = e.target.dataset.view;
    const ed = e.target.dataset.edit;
    const del = e.target.dataset.delete;

    if (v) {
      sessionStorage.setItem('pinnapay_application_view_id', v);
      location.href = 'applications-details.html?id=' + encodeURIComponent(v);
    } else if (ed) {
      openModal(records.find(r => r.id === ed));
    } else if (del && confirm('Delete this application? This cannot be undone.')) {
      records = records.filter(r => r.id !== del);
      save();
      render();
      toast('Application deleted');
    }
  });

  document.querySelectorAll('[data-module]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      toast(`${a.dataset.module} module is not available yet`);
    });
  });

  render();

  const pendingEdit = sessionStorage.getItem("pinnapay_application_edit_id");

  if (pendingEdit) {
    sessionStorage.removeItem("pinnapay_application_edit_id");

    const target = records.find(r => r.id === pendingEdit);

    if (target) openModal(target);
  }
})();