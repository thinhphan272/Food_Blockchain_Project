(function () {
  const STORAGE_KEY = 'smartchain_swagger_theme';

  const style = document.createElement('style');
  style.textContent = `
    #swagger-theme-toggle {
      margin-left: 16px;
      padding: 6px;
      border: none;
      background: transparent;
      color: #d1d5db;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      transition: color 0.2s ease, background-color 0.2s ease;
    }
    #swagger-theme-toggle:hover {
      color: #ffffff;
      background: rgba(255, 255, 255, 0.1);
    }
    #swagger-theme-toggle svg {
      width: 20px;
      height: 20px;
      display: block;
    }

    /* === DARK THEME (GIỐNG MẪU) === */
    html.swagger-dark,
    html.swagger-dark body {
      background-color: #202225 !important;
      color: #e5e7eb !important;
    }
    html.swagger-dark .swagger-ui {
      color: #e5e7eb;
    }
    html.swagger-dark .swagger-ui .topbar {
      background-color: #1b1b1b;
      border-bottom: 1px solid #2e3136;
    }
    html.swagger-dark .swagger-ui .topbar .download-url-wrapper .select-label {
      color: #e5e7eb;
    }
    html.swagger-dark .swagger-ui .topbar .download-url-wrapper input[type=text],
    html.swagger-dark .swagger-ui .topbar .download-url-wrapper select {
      background-color: #202225;
      color: #e5e7eb;
      border: 2px solid #62a03f;
    }

    /* Info section */
    html.swagger-dark .swagger-ui .info .title,
    html.swagger-dark .swagger-ui .info h1,
    html.swagger-dark .swagger-ui .info h2,
    html.swagger-dark .swagger-ui .info h3,
    html.swagger-dark .swagger-ui .info h4,
    html.swagger-dark .swagger-ui .info h5 {
      color: #f3f4f6;
    }
    html.swagger-dark .swagger-ui .info p,
    html.swagger-dark .swagger-ui .info li,
    html.swagger-dark .swagger-ui .info table {
      color: #d1d5db;
    }
    html.swagger-dark .swagger-ui .info a {
      color: #4ea1ff;
    }
    html.swagger-dark .swagger-ui .info .title small {
      background: #4b5563;
    }
    html.swagger-dark .swagger-ui .info .title small.version-stamp {
      background-color: #6b9f14;
    }

    /* Scheme / Servers & Authorize */
    html.swagger-dark .swagger-ui .scheme-container {
      background-color: #202225;
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.08);
      border-top: 1px solid #32353a;
      border-bottom: 1px solid #32353a;
    }
    html.swagger-dark .swagger-ui .servers-title,
    html.swagger-dark .swagger-ui .servers > label {
      color: #e5e7eb;
    }
    html.swagger-dark .swagger-ui select,
    html.swagger-dark .swagger-ui input[type=text],
    html.swagger-dark .swagger-ui input[type=password],
    html.swagger-dark .swagger-ui input[type=email],
    html.swagger-dark .swagger-ui input[type=search],
    html.swagger-dark .swagger-ui textarea {
      background-color: #1a1c1e;
      color: #f3f4f6;
      border-color: #4b5563;
    }
    html.swagger-dark .swagger-ui .filter-container .operation-filter-input {
      background-color: #1a1c1e;
      color: #f3f4f6;
      border: 1px solid #6b7280;
    }
    html.swagger-dark .swagger-ui .btn.authorize {
      color: #49cc90;
      border-color: #49cc90;
      background-color: transparent;
    }
    html.swagger-dark .swagger-ui .btn.authorize svg {
      fill: #49cc90;
    }

    /* Tags & Operations */
    html.swagger-dark .swagger-ui .opblock-tag {
      color: #f3f4f6;
      border-bottom-color: #373a40;
    }
    html.swagger-dark .swagger-ui .opblock-tag:hover {
      background-color: rgba(255, 255, 255, 0.03);
    }
    html.swagger-dark .swagger-ui .opblock-tag small {
      color: #d1d5db;
    }
    html.swagger-dark .swagger-ui .opblock-tag svg.arrow,
    html.swagger-dark .swagger-ui .expand-operation svg,
    html.swagger-dark .swagger-ui .opblock-control-arrow svg {
      fill: #d1d5db;
    }
    html.swagger-dark .swagger-ui .opblock {
      background-color: #27292d;
      box-shadow: 0 0 3px rgba(0, 0, 0, 0.4);
    }
    html.swagger-dark .swagger-ui .opblock .opblock-summary-path,
    html.swagger-dark .swagger-ui .opblock .opblock-summary-description {
      color: #e5e7eb;
    }
    html.swagger-dark .swagger-ui .opblock .opblock-section-header {
      background-color: #2c2f34;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
    }
    html.swagger-dark .swagger-ui .opblock .opblock-section-header h4,
    html.swagger-dark .swagger-ui .opblock .opblock-description-wrapper p,
    html.swagger-dark .swagger-ui .opblock .opblock-external-docs-wrapper p,
    html.swagger-dark .swagger-ui .opblock .opblock-title_normal p,
    html.swagger-dark .swagger-ui .tab li,
    html.swagger-dark .swagger-ui table thead tr td,
    html.swagger-dark .swagger-ui table thead tr th,
    html.swagger-dark .swagger-ui .parameter__name,
    html.swagger-dark .swagger-ui .parameter__type,
    html.swagger-dark .swagger-ui .response-col_status,
    html.swagger-dark .swagger-ui .response-col_description,
    html.swagger-dark .swagger-ui .responses-inner h4,
    html.swagger-dark .swagger-ui .responses-inner h5 {
      color: #e5e7eb;
    }
    html.swagger-dark .swagger-ui .btn {
      color: #e5e7eb;
      border-color: #6b7280;
    }
    html.swagger-dark .swagger-ui .btn.execute {
      background-color: #3b82f6;
      border-color: #3b82f6;
      color: #ffffff;
    }

    /* Models & Schemas */
    html.swagger-dark .swagger-ui section.models {
      border-color: #373a40;
      background-color: #25272b;
    }
    html.swagger-dark .swagger-ui section.models h4,
    html.swagger-dark .swagger-ui section.models h5,
    html.swagger-dark .swagger-ui .model-title,
    html.swagger-dark .swagger-ui .model {
      color: #e5e7eb;
    }
    html.swagger-dark .swagger-ui section.models .model-container {
      background-color: #2b2d31;
    }
    html.swagger-dark .swagger-ui .prop-type {
      color: #93c5fd;
    }

    /* Modal Dialog */
    html.swagger-dark .swagger-ui .dialog-ux .modal-ux {
      background-color: #24262a;
      border-color: #3f434a;
      color: #e5e7eb;
    }
    html.swagger-dark .swagger-ui .dialog-ux .modal-ux-header {
      border-bottom-color: #3f434a;
    }
    html.swagger-dark .swagger-ui .dialog-ux .modal-ux-header h3,
    html.swagger-dark .swagger-ui .dialog-ux .modal-ux-content p,
    html.swagger-dark .swagger-ui .dialog-ux .modal-ux-content h4,
    html.swagger-dark .swagger-ui .dialog-ux .modal-ux-content label {
      color: #e5e7eb;
    }
    html.swagger-dark .swagger-ui .dialog-ux .modal-ux-header .close-modal svg {
      fill: #e5e7eb;
    }
  `;
  document.head.appendChild(style);

  const LIGHTBULB_ON_SVG =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7z"/></svg>';

  const LIGHTBULB_OFF_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg>';

  function isDarkDefault() {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === null ? true : saved === 'dark';
  }

  function applyTheme(isDark) {
    document.documentElement.classList.toggle('swagger-dark', isDark);
    const btn = document.getElementById('swagger-theme-toggle');
    if (btn) {
      btn.innerHTML = isDark ? LIGHTBULB_ON_SVG : LIGHTBULB_OFF_SVG;
      btn.title = isDark ? 'Chuyển sang giao diện Sáng (Light Mode)' : 'Chuyển sang giao diện Tối (Dark Mode)';
    }
  }

  function injectToggleButton() {
    const topbarWrapper = document.querySelector('.swagger-ui .topbar .topbar-wrapper');
    if (!topbarWrapper || document.getElementById('swagger-theme-toggle')) return false;

    const btn = document.createElement('button');
    btn.id = 'swagger-theme-toggle';
    btn.type = 'button';

    applyTheme(isDarkDefault());
    btn.innerHTML = isDarkDefault() ? LIGHTBULB_ON_SVG : LIGHTBULB_OFF_SVG;

    btn.addEventListener('click', function () {
      const nextDark = !document.documentElement.classList.contains('swagger-dark');
      localStorage.setItem(STORAGE_KEY, nextDark ? 'dark' : 'light');
      applyTheme(nextDark);
    });

    topbarWrapper.appendChild(btn);
    return true;
  }

  applyTheme(isDarkDefault());

  const observer = new MutationObserver(function () {
    if (injectToggleButton()) {
      observer.disconnect();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
