'use strict';

(function () {
  var LATEST_API = 'https://api.github.com/repos/akshatgg/clean-paste/releases/latest';

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(area);
        if (ok) resolve();
        else reject(new Error('copy failed'));
      } catch (err) {
        reject(err);
      }
    });
  }

  function initCopyButtons() {
    var buttons = document.querySelectorAll('.copy-btn[data-copy]');
    buttons.forEach(function (btn) {
      var timerId = null;
      btn.addEventListener('click', function () {
        var text = btn.getAttribute('data-copy');
        if (!text) return;
        copyText(text).then(function () {
          btn.textContent = 'Copied';
          btn.classList.add('is-copied');
          if (timerId) clearTimeout(timerId);
          timerId = setTimeout(function () {
            btn.textContent = 'Copy';
            btn.classList.remove('is-copied');
          }, 2000);
        }).catch(function () {});
      });
    });
  }

  function initDemoToggle() {
    var buttons = Array.prototype.slice.call(document.querySelectorAll('.seg-btn[data-mode]'));
    var normalView = document.getElementById('demo-normal');
    var cleanView = document.getElementById('demo-clean');
    if (!buttons.length || !normalView || !cleanView) return;

    function setMode(mode) {
      buttons.forEach(function (btn) {
        var active = btn.getAttribute('data-mode') === mode;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      normalView.hidden = mode !== 'normal';
      cleanView.hidden = mode !== 'clean';
    }

    buttons.forEach(function (btn, idx) {
      btn.addEventListener('click', function () {
        setMode(btn.getAttribute('data-mode'));
      });

      btn.addEventListener('keydown', function (e) {
        var nextIdx = null;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % buttons.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + buttons.length) % buttons.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = buttons.length - 1;

        if (nextIdx !== null) {
          e.preventDefault();
          var target = buttons[nextIdx];
          target.focus();
          setMode(target.getAttribute('data-mode'));
        }
      });
    });
  }

  function matchAssetKey(name) {
    if (typeof name !== 'string') return null;
    if (name.endsWith('-arm64.dmg')) return 'arm64-dmg';
    if (name.endsWith('-x64.dmg')) return 'x64-dmg';
    if (/Setup-.*-x64\.exe$/.test(name)) return 'win-exe';
    if (name.endsWith('-win-x64.zip')) return 'win-zip';
    return null;
  }

  function initReleaseLinks() {
    if (typeof fetch !== 'function') return;

    fetch(LATEST_API, {
      headers: { Accept: 'application/vnd.github+json' }
    })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || typeof data !== 'object') return;

        var versionEl = document.getElementById('release-version');
        if (versionEl && typeof data.tag_name === 'string' && data.tag_name.trim()) {
          versionEl.textContent = data.tag_name.trim();
        }

        if (!Array.isArray(data.assets)) return;

        data.assets.forEach(function (asset) {
          if (!asset || typeof asset.name !== 'string') return;
          var key = matchAssetKey(asset.name);
          if (!key) return;
          var url = asset.browser_download_url;
          if (typeof url !== 'string' || !url.startsWith('https://github.com/')) return;
          var link = document.querySelector('[data-asset="' + key + '"]');
          if (link) link.href = url;
        });
      })
      .catch(function () {});
  }

  initCopyButtons();
  initDemoToggle();
  initReleaseLinks();
})();
