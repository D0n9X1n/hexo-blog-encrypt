'use strict';

// A small, local dependency makes the loading race reproducible without a CDN.
(function () {
  const library = document.getElementById('hbe-demo-library');
  library.textContent = 'External library: loaded';
  library.dataset.complete = 'true';

  window.HbeScriptOrderDemo = {
    mount(root) {
      const initialized = root.querySelector('#hbe-demo-init');
      initialized.textContent = 'Inline initializer: widget connected';
      initialized.dataset.complete = 'true';
      root.querySelector('#hbe-demo-status').textContent = 'Library loaded. Waiting for the callback.';
      root.querySelector('#hbe-demo-try').addEventListener('click', () => {
        root.querySelector('#hbe-demo-output').textContent =
          'The widget works: its library loaded before initialization.';
      });
      root.querySelector('#hbe-demo-reset').addEventListener('click', async () => {
        const forget = window.hexoBlogEncrypt && window.hexoBlogEncrypt.forget;
        const status = root.querySelector('#hbe-demo-status');
        if (typeof forget !== 'function') {
          status.textContent = 'Reset unavailable. To remove the saved key, clear this site’s data in your browser settings.';
          return;
        }
        try {
          if (await forget(root) === true) {
            location.reload();
            return;
          }
        } catch (_error) { /* A rejected deletion is not confirmation. */ }
        status.textContent = 'Could not forget the saved key. Try again.';
      });
    },
  };
})();
