'use strict';

(() => {
  const listEl = document.getElementById('list');
  const mediumBtn = document.getElementById('medium-toggle');

  let pieces = [];
  let selectedIndex = 0;
  let mediumMode = false;

  function renderFooter() {
    mediumBtn.classList.toggle('active', mediumMode);
    mediumBtn.setAttribute('aria-pressed', String(mediumMode));
    mediumBtn.textContent = '';

    const kbd = document.createElement('span');
    kbd.className = 'footer-kbd';
    kbd.textContent = 'M';

    const label = document.createElement('span');
    label.textContent = mediumMode ? 'Medium mode: ON' : 'Medium mode: OFF';

    mediumBtn.append(kbd, label);
  }

  function updateSelection() {
    const rows = listEl.children;
    for (let i = 0; i < rows.length; i += 1) {
      const isSelected = i === selectedIndex;
      rows[i].classList.toggle('selected', isSelected);
      rows[i].setAttribute('aria-selected', String(isSelected));
    }
    const active = rows[selectedIndex];
    if (active) {
      active.scrollIntoView({ block: 'nearest' });
    }
  }

  function renderList() {
    listEl.textContent = '';
    pieces.forEach((piece, index) => {
      const li = document.createElement('li');
      li.className = 'piece-row' + (index === selectedIndex ? ' selected' : '');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(index === selectedIndex));

      const hint = document.createElement('span');
      hint.className = index < 9 ? 'key-hint' : 'key-hint empty';
      hint.textContent = index < 9 ? String(index + 1) : '';

      const label = document.createElement('span');
      label.className = 'piece-label';
      label.textContent = piece.label;

      const kind = document.createElement('span');
      kind.className = 'piece-kind';
      kind.textContent = piece.kind;

      li.append(hint, label, kind);
      li.addEventListener('click', () => {
        window.picker.choose(piece.id, mediumMode);
      });

      listEl.appendChild(li);
    });
    listEl.scrollTop = 0;
  }

  mediumBtn.addEventListener('click', () => {
    mediumMode = !mediumMode;
    renderFooter();
  });

  window.picker.onData((data) => {
    pieces = Array.isArray(data?.pieces) ? data.pieces : [];
    selectedIndex = 0;
    mediumMode = Boolean(data?.medium);
    renderList();
    renderFooter();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      window.picker.cancel();
      return;
    }

    if (pieces.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      selectedIndex = (selectedIndex + 1) % pieces.length;
      updateSelection();
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      selectedIndex = (selectedIndex - 1 + pieces.length) % pieces.length;
      updateSelection();
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = pieces[selectedIndex];
      if (chosen) {
        window.picker.choose(chosen.id, mediumMode);
      }
      return;
    }

    if (!event.metaKey && !event.ctrlKey && !event.altKey) {
      if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        mediumMode = !mediumMode;
        renderFooter();
        return;
      }

      if (event.key >= '1' && event.key <= '9') {
        const idx = Number(event.key) - 1;
        if (idx < pieces.length) {
          event.preventDefault();
          window.picker.choose(pieces[idx].id, mediumMode);
        }
      }
    }
  });
})();
