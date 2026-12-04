(() => {

  const api = window.PinnaPayAPI;
  const session = api.getSession();
  if (!session) return; // api.js is already redirecting to the login page

  const form = document.getElementById('settingsForm');

  // CRM-wide settings (backend /api/settings); the rest of the form is the
  // signed-in user's own profile.
  const COMPANY_KEYS = ['companyName', 'contactEmail', 'contactPhone', 'timezone', 'currency', 'refresh', 'notifications', 'compact'];

  let saved = {};

  const toast = msg => (window.showToast ? window.showToast(msg) : alert(msg));

  function fill(values) {
    Object.entries(values).forEach(([name, value]) => {
      const field = form.elements[name];
      if (!field) return;
      if (field.type === 'checkbox') field.checked = !!value;
      else field.value = value ?? '';
    });
  }

  function profileValues() {
    const s = api.getSession() || session;
    return { adminName: s.name || 'Admin', adminUsername: s.email || '' };
  }

  async function load() {
    try {
      saved = (await api.get('/settings')).data;
    } catch (error) {
      toast(api.errorMessage(error));
      saved = {};
    }
    form.reset();
    fill(saved);
    fill(profileValues());

    // The username is the login email; admins change it in User Management.
    if (form.elements.adminUsername) form.elements.adminUsername.readOnly = true;
  }

  // Save settings
  form.addEventListener('submit', async e => {

    e.preventDefault();

    const data = {};
    Array.from(form.elements).forEach(el => {
      if (el.name) data[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    });

    const company = {};
    COMPANY_KEYS.forEach(key => {
      if (key in data) company[key] = data[key];
    });

    try {
      const canEdit = session.role === 'admin' || session.permissions?.settings?.edit === true;
      if (canEdit) {
        saved = (await api.put('/settings', company)).data;
      }

      const name = String(data.adminName || '').trim();
      if (name && name !== profileValues().adminName) {
        await api.patch('/auth/profile', { name });
        await api.refreshMe();
      }

      toast(canEdit ? 'Settings saved successfully.' : 'Profile saved. Company settings can only be changed by an admin.');
    } catch (error) {
      toast(api.errorMessage(error));
    }

  });

  // Reset form to saved values
  document.getElementById('settingsReset')
    .addEventListener('click', () => {
      form.reset();
      fill(saved);
      fill(profileValues());
      toast('Form reset to saved values.');
    });

  // Logout
  const logout = document.getElementById('logoutButton');
  if (logout) logout.onclick = () => api.logout();

  // Search placeholder
  const search = document.getElementById('globalSearch');

  if (search) {
    search.addEventListener('keydown', e => {
      if (e.key === 'Enter' && search.value.trim()) {
        toast('Search can be connected to CRM records in a later pass.');
      }
    });
  }

  load();

})();
