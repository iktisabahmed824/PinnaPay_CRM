/* PINNAPAY CRM APPLICATION DETAILS (data from the backend) */

(async () => {
  const api = window.PinnaPayAPI;
  const $ = id => document.getElementById(id);

  const id = new URLSearchParams(location.search).get('id') ||
    sessionStorage.getItem('pinnapay_application_view_id');

  const esc = s => String(s ?? '—').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

  function back() {
    location.href = 'applications.html';
  }

  $('backToApplications').onclick = back;

  let r = null;
  try {
    r = (await api.get(`/applications/${encodeURIComponent(id || '')}`)).data;
  } catch {
    r = null;
  }

  if (!r) {
    $('applicationDetailsBody').innerHTML =
      '<div class="details-card">Application not found. <a href="applications.html">Return to Applications</a></div>';

    return;
  }

  $('detailBusiness').textContent = r.business || 'Application Details';
  $('detailId').textContent = r.code;
  $('detailNotes').textContent = r.notes || 'No notes recorded.';

  const item = (label, val) => `
    <div class="detail-item">
      <label>${label}</label>
      <strong>${esc(val || '—')}</strong>
    </div>
  `;

  const has = v => v !== null && v !== undefined && v !== '';

  $('applicationDetailsBody').innerHTML = `
    <div class="details-grid">

      <div class="details-card">
        <h2>Business Information</h2>
        ${item('Business / DBA', r.business)}
        ${item('Owner / Contact', r.owner)}
        ${item('Phone', r.phone)}
        ${item('Email', r.email)}
        ${item('Business Category', r.category)}
        ${item('Address', r.address)}
      </div>

      <div class="details-card">
        <h2>Application Information</h2>
        ${item('Application ID', r.code)}
        ${item('Submission Date', r.date)}
        ${item('Status', r.status)}
        ${item('Assigned Agent', r.agent)}
      </div>

      <div class="details-card">
        <h2>Deal Information</h2>
        ${item('POS Device', r.device)}
        ${item('Device Quantity', r.quantity)}
        ${item('Monthly Lease', has(r.lease) ? `$${r.lease}` : '—')}
        ${item('Processing Rate', has(r.rate) ? `${r.rate}%` : '—')}
        ${item('Transaction Fee', has(r.transactionFee) ? `$${r.transactionFee}` : '—')}
        ${item('Surcharge / Other Fee', r.surcharge ? `$${r.surcharge}` : '—')}
      </div>

    </div>
  `;

  const docs = r.documentTypes || [
    'Business License',
    'Owner ID',
    'Bank Statement',
    'Voided Check',
    'Processing Statement',
    'Other Documents'
  ];

  $('detailDocuments').innerHTML = `
    <div class="details-doc-list">
      ${docs.map(d => `
        <div class="details-doc-item ${(r.documents || []).includes(d) ? 'checked' : ''}">
          ${(r.documents || []).includes(d) ? '✓' : '○'} ${d}
        </div>
      `).join('')}
    </div>
  `;

  function edit() {
    sessionStorage.setItem('pinnapay_application_edit_id', r.id);
    back();
  }

  $('editApplication').onclick = edit;
  $('detailsEditButton').onclick = edit;

  $('deleteApplication').onclick = async () => {
    if (confirm('Delete this application? This cannot be undone.')) {
      try {
        await api.del(`/applications/${encodeURIComponent(r.id)}`);
        back();
      } catch (error) {
        alert(api.errorMessage(error));
      }
    }
  };
})();
