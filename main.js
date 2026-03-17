var CONFIG = {
  API_BASE:     '',              // e.g. 'https://api.snapurl.io'
  SHORT_DOMAIN: 'snapurl.netlify.app',
  USE_BACKEND:  false            // set true when backend is ready
};

var LS_KEY    = 'snapurl_links';
var allLinks  = [];
var curFilter = 'all';

// ================================
// INIT
// ================================
document.addEventListener('DOMContentLoaded', function() {
  initScroll();
  initNav();
  allLinks = getLinks();

  var page = document.body.classList.contains('dash-page') ? 'dashboard' : 'home';

  if (page === 'dashboard') {
    renderDashboard();
    updateDashStats();
    initDashControls();
  } else {
    updateHeroStats();
    initHomeControls();
  }
});

// ================================
// HOME CONTROLS — all event listeners here (no onclick in HTML)
// ================================
function initHomeControls() {
  var shortenBtn = document.getElementById('shortenBtn');
  var urlInput   = document.getElementById('urlInput');
  var copyBtn    = document.getElementById('copyBtn');
  var btnNew     = document.getElementById('btnNew');
  var ctaBtn     = document.getElementById('ctaBtn');

  if (shortenBtn) shortenBtn.addEventListener('click', doShorten);
  if (urlInput)   urlInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') doShorten(); });
  if (copyBtn)    copyBtn.addEventListener('click', doCopy);
  if (btnNew)     btnNew.addEventListener('click', resetForm);
  if (ctaBtn)     ctaBtn.addEventListener('click', function() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    var inp = document.getElementById('urlInput');
    if (inp) inp.focus();
  });
}

// ================================
// DASHBOARD CONTROLS
// ================================
function initDashControls() {
  var searchInput = document.getElementById('searchInput');
  if (searchInput) searchInput.addEventListener('input', function() { renderDashboard(); });

  var btnAll   = document.getElementById('filter-all');
  var btnToday = document.getElementById('filter-today');
  var btnWeek  = document.getElementById('filter-week');

  if (btnAll)   btnAll.addEventListener('click',   function() { setFilter('all',   btnAll); });
  if (btnToday) btnToday.addEventListener('click', function() { setFilter('today', btnToday); });
  if (btnWeek)  btnWeek.addEventListener('click',  function() { setFilter('week',  btnWeek); });
}

// ================================
// SHORTEN
// ================================
async function doShorten() {
  var url    = (document.getElementById('urlInput').value   || '').trim();
  var alias  = (document.getElementById('aliasInput').value || '').trim();
  var errEl  = document.getElementById('inputError');
  var btn    = document.getElementById('shortenBtn');

  errEl.textContent = '';

  if (!url) { showErr('Please enter a URL first'); return; }
  if (!isURL(url)) { showErr('Please enter a valid URL (https://...)'); return; }
  if (alias && !/^[a-zA-Z0-9_-]{1,30}$/.test(alias)) {
    showErr('Alias: only letters, numbers, - and _'); return;
  }

  btn.disabled    = true;
  btn.textContent = 'Shortening...';

  try {
    var data;

    if (CONFIG.USE_BACKEND && CONFIG.API_BASE) {
      // ===== REAL BACKEND =====
      var res = await fetch(CONFIG.API_BASE + '/api/shorten', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ url: url, alias: alias })
      });
      if (!res.ok) throw new Error('Server error ' + res.status);
      data = await res.json();
    } else {
      // ===== LOCAL (temp) =====
      await delay(500);
      var code = alias || randCode(6);
      data = { id: Date.now(), short: code, original: url, clicks: 0, createdAt: new Date().toISOString() };
      saveLink(data);
    }

    allLinks = getLinks();
    showResult(data.short, url);
    updateHeroStats();

  } catch (e) {
    showErr(e.message || 'Something went wrong. Try again.');
  }

  btn.disabled    = false;
  btn.textContent = 'Shorten →';
}

// ================================
// SHOW RESULT
// ================================
function showResult(code, originalUrl) {
  var full = CONFIG.SHORT_DOMAIN + '/' + code;
  document.getElementById('resultUrl').textContent      = full;
  document.getElementById('resultOriginal').textContent = 'Original: ' + originalUrl;
  document.getElementById('openBtn').href               = 'https://' + full;
  document.getElementById('copyBtn').dataset.url        = full;

  document.getElementById('shortenerCard').style.display = 'none';
  var rc = document.getElementById('resultCard');
  rc.classList.add('show');
}

// ================================
// COPY
// ================================
function doCopy() {
  var btn = document.getElementById('copyBtn');
  var url = btn.dataset.url || document.getElementById('resultUrl').textContent;
  navigator.clipboard.writeText(url).then(function() {
    btn.textContent = '✅';
    setTimeout(function() { btn.textContent = '📋'; }, 2000);
  });
}

// ================================
// RESET
// ================================
function resetForm() {
  document.getElementById('urlInput').value         = '';
  document.getElementById('aliasInput').value       = '';
  document.getElementById('inputError').textContent = '';
  document.getElementById('shortenerCard').style.display = '';
  document.getElementById('resultCard').classList.remove('show');
  document.getElementById('urlInput').focus();
}

// ================================
// HERO STATS
// ================================
function updateHeroStats() {
  var links  = getLinks();
  var clicks = links.reduce(function(s, l) { return s + (l.clicks || 0); }, 0);
  countUp('cnt-links',  links.length);
  countUp('cnt-clicks', clicks);
}

function countUp(id, target) {
  var el = document.getElementById(id);
  if (!el || target === 0) { if (el) el.textContent = '0'; return; }
  var cur = 0;
  var step = Math.max(1, Math.ceil(target / 40));
  var t = setInterval(function() {
    cur = Math.min(cur + step, target);
    el.textContent = cur.toLocaleString();
    if (cur >= target) clearInterval(t);
  }, 30);
}

// ================================
// DASHBOARD RENDER
// ================================
function renderDashboard() {
  var list  = document.getElementById('linksList');
  var empty = document.getElementById('emptyState');
  if (!list) return;

  var search  = (document.getElementById('searchInput') || {}).value || '';
  var filtered = allLinks.slice();

  if (curFilter === 'today') {
    var today = new Date().toDateString();
    filtered = filtered.filter(function(l) { return new Date(l.createdAt).toDateString() === today; });
  } else if (curFilter === 'week') {
    var cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    filtered = filtered.filter(function(l) { return new Date(l.createdAt).getTime() > cutoff; });
  }

  if (search) {
    var q = search.toLowerCase();
    filtered = filtered.filter(function(l) {
      return l.short.toLowerCase().includes(q) || l.original.toLowerCase().includes(q);
    });
  }

  filtered.sort(function(a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });

  if (filtered.length === 0) {
    list.innerHTML = '';
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';

  list.innerHTML = filtered.map(function(link) {
    return '<div class="link-item" id="li-' + link.id + '">'
      + '<div class="link-favicon">🔗</div>'
      + '<div class="link-info">'
      + '<span class="link-short">' + CONFIG.SHORT_DOMAIN + '/' + link.short + '</span>'
      + '<span class="link-original">' + link.original + '</span>'
      + '</div>'
      + '<div class="link-meta">'
      + '<div class="link-clicks">👆 <strong>' + (link.clicks || 0) + '</strong> clicks</div>'
      + '<div class="link-date">' + fmtDate(link.createdAt) + '</div>'
      + '</div>'
      + '<div class="link-actions">'
      + '<button class="la-btn la-copy" data-url="' + CONFIG.SHORT_DOMAIN + '/' + link.short + '" data-action="copy">📋</button>'
      + '<a class="la-btn la-open" href="https://' + CONFIG.SHORT_DOMAIN + '/' + link.short + '" target="_blank" rel="noopener">↗</a>'
      + '<button class="la-btn la-del" data-id="' + link.id + '" data-action="del">🗑️</button>'
      + '</div>'
      + '</div>';
  }).join('');

  // Attach events to buttons
  list.querySelectorAll('[data-action="copy"]').forEach(function(btn) {
    btn.addEventListener('click', function() {
      navigator.clipboard.writeText(btn.dataset.url);
      btn.textContent = '✅';
      setTimeout(function() { btn.textContent = '📋'; }, 1800);
    });
  });
  list.querySelectorAll('[data-action="del"]').forEach(function(btn) {
    btn.addEventListener('click', function() { deleteLink(Number(btn.dataset.id)); });
  });
}

function updateDashStats() {
  var links  = getLinks();
  var clicks = links.reduce(function(s, l) { return s + (l.clicks || 0); }, 0);
  var today  = links.filter(function(l) { return new Date(l.createdAt).toDateString() === new Date().toDateString(); }).length;
  var t = document.getElementById('dash-total');
  var c = document.getElementById('dash-clicks');
  var d = document.getElementById('dash-today');
  if (t) t.textContent = links.length;
  if (c) c.textContent = clicks;
  if (d) d.textContent = today;
}

function setFilter(f, btn) {
  curFilter = f;
  document.querySelectorAll('.filter-btn').forEach(function(b) { b.classList.remove('active'); });
  if (btn) btn.classList.add('active');
  renderDashboard();
}

function deleteLink(id) {
  if (!confirm('Delete this link?')) return;
  var links = getLinks().filter(function(l) { return l.id !== id; });
  localStorage.setItem(LS_KEY, JSON.stringify(links));
  allLinks = links;
  renderDashboard();
  updateDashStats();
  showToast('🗑️ Link deleted');
}

// ================================
// SCROLL & NAV
// ================================
function initScroll() {
  window.addEventListener('scroll', function() {
    var s = window.scrollY;
    var t = document.documentElement.scrollHeight - window.innerHeight;
    var prog = document.getElementById('prog');
    if (prog) prog.style.transform = 'scaleX(' + (t > 0 ? s / t : 0) + ')';
    var btt = document.getElementById('btt');
    if (btt) { if (s > 400) btt.classList.add('show'); else btt.classList.remove('show'); }
    var nav = document.getElementById('navbar');
    if (nav) { if (s > 60) nav.classList.add('scrolled'); else nav.classList.remove('scrolled'); }
  }, { passive: true });

  var btt = document.getElementById('btt');
  if (btt) btt.addEventListener('click', function() { window.scrollTo({ top: 0, behavior: 'smooth' }); });

  var io = new IntersectionObserver(function(entries) {
    entries.forEach(function(e) {
      if (e.isIntersecting) { e.target.classList.add('visible'); io.unobserve(e.target); }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll('.reveal').forEach(function(el) { io.observe(el); });
}

function initNav() {
  var burger = document.getElementById('burger');
  var mob    = document.getElementById('mobNav');
  if (burger && mob) {
    burger.addEventListener('click', function() { mob.classList.toggle('open'); });
  }
  document.querySelectorAll('.mob-nav a').forEach(function(a) {
    a.addEventListener('click', function() { if (mob) mob.classList.remove('open'); });
  });
  document.querySelectorAll('a[href^="#"]').forEach(function(a) {
    a.addEventListener('click', function(e) {
      var id = a.getAttribute('href').slice(1);
      var el = document.getElementById(id);
      if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth' }); }
    });
  });
}

// ================================
// TOAST
// ================================
function showToast(msg) {
  var t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(function() { t.classList.remove('show'); }, 2500);
}

// ================================
// HELPERS
// ================================
function isURL(s) {
  try { var u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; }
}
function showErr(msg) {
  var el = document.getElementById('inputError');
  if (el) el.textContent = '⚠️ ' + msg;
}
function randCode(n) {
  var c = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: n }, function() { return c[Math.floor(Math.random() * c.length)]; }).join('');
}
function delay(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }
function fmtDate(iso) {
  var d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function getLinks() {
  try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch { return []; }
}
function saveLink(link) {
  var links = getLinks(); links.unshift(link);
  localStorage.setItem(LS_KEY, JSON.stringify(links));
}
