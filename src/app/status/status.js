'use strict';

(() => {
  const titleEl = document.getElementById('title');
  const stepsEl = document.getElementById('steps');
  const permBox = document.getElementById('permission');
  const permIcon = document.getElementById('perm-icon');
  const permLabel = document.getElementById('perm-label');
  const permActions = document.getElementById('perm-actions');
  const openAccBtn = document.getElementById('open-accessibility');
  const noteEl = document.getElementById('note');
  const quitBtn = document.getElementById('quit-btn');
  const gotItBtn = document.getElementById('got-it-btn');

  function renderStepText(container, text, shortcutLabel) {
    if (!shortcutLabel) {
      container.textContent = text;
      return;
    }
    const idx = text.indexOf(shortcutLabel);
    if (idx === -1) {
      container.textContent = text;
      return;
    }

    const before = text.slice(0, idx);
    const after = text.slice(idx + shortcutLabel.length);

    if (before) {
      container.appendChild(document.createTextNode(before));
    }
    const kbd = document.createElement('kbd');
    kbd.className = 'shortcut-kbd';
    kbd.textContent = shortcutLabel;
    container.appendChild(kbd);
    if (after) {
      container.appendChild(document.createTextNode(after));
    }
  }

  function render(data) {
    titleEl.textContent = data?.title || 'Clean Paste is running';

    stepsEl.textContent = '';
    const steps = Array.isArray(data?.steps) ? data.steps : [];
    steps.forEach((step, idx) => {
      const li = document.createElement('li');
      li.className = 'step-item';

      const num = document.createElement('span');
      num.className = 'step-num';
      num.textContent = String(idx + 1);

      const span = document.createElement('span');
      span.className = 'step-text';
      renderStepText(span, step, data?.shortcutLabel);

      li.append(num, span);
      stepsEl.appendChild(li);
    });

    const permission = data?.permission;
    if (permission && permission.needed) {
      permBox.hidden = false;
      permBox.classList.toggle('warn', !permission.ok);
      permIcon.textContent = permission.ok ? '✓' : '!';
      permLabel.textContent = permission.label || '';
      permActions.hidden = Boolean(permission.ok);
    } else {
      permBox.hidden = true;
      permActions.hidden = true;
    }

    noteEl.textContent = data?.platform === 'darwin'
      ? "Can't see the icon? The menu bar may hide it behind the notch — Clean Paste still works."
      : 'Clean Paste lives in the system tray (click ^ near the clock).';
  }

  window.cleanPasteStatus.onData(render);

  openAccBtn.addEventListener('click', () => {
    window.cleanPasteStatus.openAccessibility();
  });

  gotItBtn.addEventListener('click', () => {
    window.cleanPasteStatus.hide();
  });

  quitBtn.addEventListener('click', () => {
    window.cleanPasteStatus.quit();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      window.cleanPasteStatus.hide();
    }
  });
})();
