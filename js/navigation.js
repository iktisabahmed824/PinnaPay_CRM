// PINNAPAY CRM - SHARED NAVIGATION
(function () {
  const toastNode = document.getElementById('toast');
  let toastTimeout;
  window.showToast = function (message) {
    if (!toastNode) return;
    toastNode.textContent = message;
    toastNode.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toastNode.classList.remove('show'), 2500);
  };
document.querySelectorAll("a[data-placeholder-module]").forEach(link => {

    link.addEventListener("click", event => {

        event.preventDefault();

        showToast(
            link.dataset.placeholderModule +
            " module will be built as a separate page next."
        );

    });

});

  // Resolve permissions.js relative to navigation.js, not the page URL.
  const thisScript = document.currentScript;
  const permissionsURL = new URL('permissions.js', thisScript.src);
  const permissionScript = document.createElement('script');
  permissionScript.src = permissionsURL.href;
  permissionScript.onload = () => {
    const permissions = window.PinnaPayPermissions;
    if (permissions) {
      permissions.applySidebarPermissions();
      permissions.applyActionPermissions();
      permissions.guardCurrentPage();
    }
  };
  permissionScript.onerror = () => console.error('Permissions engine failed to load:', permissionsURL.href);
  document.body.appendChild(permissionScript);
})();
