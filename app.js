// OHW Library app: loads menu.html, adds offline download and in-app drawing viewer
(function () {
  var FILES = 'ohw-files';
  var SKIP = '_source/01%20System%20Data/';   // Temperature Tension spreadsheets - not downloaded on mobile
  var menuEl = document.getElementById('menu');
  var txt = document.getElementById('offtxt');
  var btn = document.getElementById('offbtn');
  var bar = document.querySelector('#offprog div');
  var urls = [];
  var busy = false;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  function fullUrl(href) { return new URL(href, location.href).href.split('#')[0].split('?')[0]; }

  function setProgress(done, total) {
    bar.style.width = total ? Math.round(done / total * 100) + '%' : '0';
  }

  function loadMenu() {
    return fetch('menu.html').then(function (r) {
      if (!r.ok) throw new Error('menu.html not found');
      return r.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('style').forEach(function (s) {
        var st = document.createElement('style');
        st.textContent = s.textContent;
        document.head.appendChild(st);
      });
      var scripts = [];
      doc.body.querySelectorAll('script').forEach(function (s) { scripts.push(s.textContent); s.remove(); });
      menuEl.innerHTML = doc.body.innerHTML;
      scripts.forEach(function (code) {
        var sc = document.createElement('script');
        sc.textContent = code;
        document.body.appendChild(sc);
      });
    });
  }

  // Remove the "Temperature Tension Spreadsheets" column from the System Data table
  function removeTTColumn() {
    var table = menuEl.querySelector('table.sd');
    if (!table) return;
    var idx = -1;
    table.querySelectorAll('thead th').forEach(function (th, i) {
      if (/temperature tension/i.test(th.textContent)) idx = i;
    });
    if (idx < 0) return;
    table.querySelectorAll('tr').forEach(function (tr) {
      var cell = tr.children[idx];
      if (cell) cell.remove();
    });
  }

  function prepLinks() {
    var seen = {};
    menuEl.querySelectorAll('a[href^="_source/"]').forEach(function (a) {
      var h = a.getAttribute('href');
      if (/\.(xlsx|xls|docx|doc|tif|tiff|jpg|jpeg)$/i.test(h)) {  // everything is PDF now
        h = h.replace(/\.[a-z]+$/i, '.pdf');
        a.setAttribute('href', h);
      }
      a.removeAttribute('target');
      a.classList.add('ohw-file');
      if (h.indexOf(SKIP) === 0) {
        if (!a.nextElementSibling || !a.nextElementSibling.classList.contains('tag')) {
          var tag = document.createElement('span');
          tag.className = 'tag';
          tag.textContent = 'online only';
          a.insertAdjacentText('afterend', ' ');
          a.parentNode.insertBefore(tag, a.nextSibling.nextSibling);
        }
        return;  // not part of the offline download
      }
      var u = fullUrl(h);
      if (!seen[u]) { seen[u] = 1; urls.push(u); }
    });
  }

  function markSaved(savedSet) {
    menuEl.querySelectorAll('a.ohw-file').forEach(function (a) {
      a.classList.toggle('saved', !!savedSet[fullUrl(a.getAttribute('href'))]);
    });
  }

  function checkSaved() {
    if (!('caches' in window)) { txt.textContent = 'Offline storage not supported in this browser.'; return Promise.resolve(); }
    return caches.open(FILES).then(function (c) {
      return c.keys().then(function (keys) {
        var have = {};
        keys.forEach(function (k) { have[k.url.split('?')[0]] = 1; });
        var n = 0, savedSet = {};
        urls.forEach(function (u) { if (have[u]) { n++; savedSet[u] = 1; } });
        markSaved(savedSet);
        setProgress(n, urls.length);
        if (n >= urls.length) {
          txt.textContent = 'All ' + urls.length + ' drawings saved for offline use.';
          btn.textContent = 'Re-download all';
        } else {
          txt.textContent = n + ' of ' + urls.length + ' drawings saved for offline use.';
          btn.textContent = n ? 'Download remaining (' + (urls.length - n) + ')' : 'Download all for offline';
        }
        btn.disabled = false;
        return have;
      });
    });
  }

  function downloadAll(force) {
    if (busy) return;
    busy = true; btn.disabled = true;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    caches.open(FILES).then(function (c) {
      return c.keys().then(function (keys) {
        var have = {};
        if (!force) keys.forEach(function (k) { have[k.url.split('?')[0]] = 1; });
        var todo = urls.filter(function (u) { return !have[u]; });
        var done = urls.length - todo.length, failed = 0, i = 0;
        function next() {
          if (i >= todo.length) return Promise.resolve();
          var u = todo[i++];
          return fetch(u, { cache: 'reload' }).then(function (res) {
            if (!res.ok) throw new Error(res.status);
            return c.put(u, res);
          }).catch(function () { failed++; }).then(function () {
            done++;
            setProgress(done, urls.length);
            txt.textContent = 'Downloading… ' + done + ' of ' + urls.length + (failed ? ' (' + failed + ' failed)' : '') + ' – keep the app open';
            return next();
          });
        }
        return Promise.all([next(), next(), next(), next()]).then(function () { return failed; });
      });
    }).then(function (failed) {
      busy = false;
      return checkSaved().then(function () {
        if (failed) txt.textContent += ' ' + failed + ' failed – check signal and tap the button again.';
      });
    }).catch(function (e) {
      busy = false; btn.disabled = false;
      txt.textContent = 'Download stopped: ' + (e && e.message ? e.message : 'storage full or no signal') + '. Tap to resume.';
    });
  }

  btn.addEventListener('click', function () {
    downloadAll(btn.textContent.indexOf('Re-download') === 0);
  });

  // Open drawings in the in-app viewer and remember where we were
  menuEl.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a.ohw-file') : null;
    if (!a) return;
    e.preventDefault();
    var q = document.getElementById('q');
    sessionStorage.setItem('ohwScroll', String(window.scrollY));
    sessionStorage.setItem('ohwQ', q ? q.value : '');
    location.href = 'viewer.html?f=' + encodeURIComponent(a.getAttribute('href')) +
      '&t=' + encodeURIComponent(a.textContent.trim());
  });

  function restore() {
    var q = document.getElementById('q');
    var sq = sessionStorage.getItem('ohwQ');
    if (q && sq) { q.value = sq; q.dispatchEvent(new Event('input')); }
    var y = parseInt(sessionStorage.getItem('ohwScroll') || '0', 10);
    if (y > 0) window.scrollTo(0, y);
  }

  loadMenu().then(function () {
    removeTTColumn();
    prepLinks();
    restore();
    return checkSaved();
  }).catch(function (e) {
    menuEl.innerHTML = '<div id="loading">Could not load the library (' + e.message + '). Open the app once with signal.</div>';
  });
})();
