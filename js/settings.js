(() => {

  const session = JSON.parse(
    localStorage.getItem('pinnapay_demo_session') || 'null'
  );

  if (!session) {
    location.replace('../login.html');
    return;
  }

  const form = document.getElementById('settingsForm');
  const key = 'pinnapay_settings_v1';

  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}');
    } catch {
      return {};
    }
  };

  const saved = load();

  // Load saved settings
  Object.entries(saved).forEach(([name, value]) => {

    const field = form.elements[name];

    if (field) {
      if (field.type === 'checkbox') {
        field.checked = !!value;
      } else {
        field.value = value;
      }
    }

  });

  // Default admin name
  if (
    form.elements.adminName &&
    !form.elements.adminName.value
  ) {
    form.elements.adminName.value = session.name || 'Admin';
  }

  // Save settings
  form.addEventListener('submit', e => {

    e.preventDefault();

    const data = {};

    Array.from(form.elements).forEach(el => {

      if (el.name) {
        data[el.name] =
          el.type === 'checkbox'
            ? el.checked
            : el.value;
      }

    });

    localStorage.setItem(key, JSON.stringify(data));

    // Update session display name
    if (data.adminName) {
      session.name = data.adminName;

      localStorage.setItem(
        'pinnapay_demo_session',
        JSON.stringify(session)
      );
    }

    window.showToast?.('Settings saved successfully.');

  });

  // Reset form to saved values
  document.getElementById('settingsReset')
    .addEventListener('click', () => {

      form.reset();

      Object.entries(saved).forEach(([name, value]) => {

        const field = form.elements[name];

        if (field) {
          if (field.type === 'checkbox') {
            field.checked = !!value;
          } else {
            field.value = value;
          }
        }

      });

      window.showToast?.('Form reset to saved values.');

    });

  // Logout
  const logout = document.getElementById('logoutButton');

  if (logout) {
    logout.onclick = () => {

      localStorage.removeItem('pinnapay_demo_session');

      location.href = '../login.html';

    };
  }

  // Search placeholder
  const search = document.getElementById('globalSearch');

  if (search) {
    search.addEventListener('keydown', e => {

      if (
        e.key === 'Enter' &&
        search.value.trim()
      ) {
        window.showToast?.(
          'Search can be connected to CRM records in a later pass.'
        );
      }

    });
  }

})();
