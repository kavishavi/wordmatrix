/* Qwizbook integration for 3x3 Word Matrix.
   When today's puzzle is solved, the score posts once to the Qwizbook feed
   (qwizbook.com). Additive only: no game code, word lists,
   numbering, stats or streaks are touched. Practice and past-day review never
   post. One display name is asked once and saved in the browser (shared with
   the other quizzes); only the name and the score are sent.
   Inside the Qwizbook embed, links message the Qwizbook page (which moves
   within itself) instead of navigating the frame. */
(function () {
  'use strict';
  var IN_FRAME = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();
  var QUIZ = 'word-matrix';
  var FEED = 'https://qwizbook.com/';

  /* --- In-frame: never navigate the frame --- */
  var NAV = [
    ['/hinglishwordle', 'hinglish-wordle'],
    ['/wordmatrix', 'word-matrix'],
    ['/kavita-quiz', 'kavita-quiz'],
    ['/ai-quiz', 'ai-quiz'],
    ['/metallurgy-quiz', 'metallurgy-quiz']
  ];
  function tellParent(href) {
    var msg = null, i;
    if (/^https:\/\/(?:qwizbook\.com\/(?:[?#]|$)|kavishavi\.github\.io\/(?:quizbook|qwizbook)(?:[\/?#]|$))/.test(href)) msg = { qb: 1, nav: 'results', id: QUIZ };
    else if (/kavishavi\.github\.io\/quizzes/.test(href)) msg = { qb: 1, nav: 'quizzes' };
    else {
      for (i = 0; i < NAV.length; i++) {
        if (href.indexOf('kavishavi.github.io' + NAV[i][0]) !== -1) { msg = { qb: 1, nav: 'quiz', id: NAV[i][1] }; break; }
      }
    }
    if (msg) { try { window.parent.postMessage(msg, 'https://kavishavi.github.io'); } catch (e) {} }
    return !!msg;
  }
  if (IN_FRAME) {
    document.addEventListener('click', function (e) {
      var path = e.composedPath ? e.composedPath() : [];
      for (var i = 0; i < path.length; i++) {
        var n = path[i];
        if (n && n.tagName === 'A' && n.href) {
          var h = String(n.href);
          if (h === '#' || h.slice(-1) === '#') return; /* in-page controls */
          if (n.target === '_blank') return; /* external links open a new tab */
          e.preventDefault();
          tellParent(h);
          return;
        }
      }
    }, true);
    /* The Other-days calendar navigates by script (location.href), which the
       link guard cannot catch - hide it inside the embed. */
    var stf = document.createElement('style');
    stf.textContent = '#odBtn,#odPop,a.all-quizzes{display:none!important}';
    (document.head || document.documentElement).appendChild(stf);
  }

  var SUPA_URL = 'https://ecsntqmhuhrlpmmfhpri.supabase.co';
  var SUPA_KEY = 'sb_publishable_BE-5hN_mSXtjtiSOJi7b4A_UOlwJAsK';
  try {
    var q = new URLSearchParams(location.search);
    if (q.get('practice') === '1' || q.get('date')) return; /* practice/review never post */
  } catch (e) {}
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsdel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function netToday() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); }
  function token() {
    var t = ls('qb_token');
    if (!t) {
      t = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2);
      lsset('qb_token', t);
    }
    return t;
  }
  /* The game keeps its state under wm3_* keys; read it, never write it. */
  var FIRST_DATE = '2026-11-14';
  function pd(ds) { var p = ds.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function puzzleOf(ds) { return Math.round((pd(ds) - pd(FIRST_DATE)) / 864e5) + 1; }
  function playedDay() { return ls('wm3_day') || ''; }
  function isWon() { return ls('wm3_won') === '1' && /^\d{4}-\d{2}-\d{2}$/.test(playedDay()); }
  function movesCount() { return parseInt(ls('wm3_moves') || '0', 10) || 0; }
  function solveMoves() {
    var s = ls('wm3_solveMoves') || '';
    if (!s) return [];
    return s.split(',').map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x > 0; });
  }
  function resultText() { return movesCount() + ' moves'; }
  function buildGrid() {
    /* Same squares the game's own share text uses. */
    var boxes = { green: '\u{1F7E9}', yellow: '\u{1F7E8}', red: '\u{1F7E5}' };
    var out = [], prev = 0;
    solveMoves().slice(-3).forEach(function (mv) {
      var n = mv - prev;
      var capped = Math.min(n, 10);
      var box = n >= 10 ? boxes.red : n > 3 ? boxes.yellow : boxes.green;
      out.push(box.repeat(Math.max(capped, 0)) + (n > 10 ? ' (' + n + ')' : ''));
      prev = mv;
    });
    return out.join('\n');
  }
  function postKey() { return 'qb_post_wm_' + playedDay(); }
  function removedKey() { return 'qb_removed_wm_' + playedDay(); }
  function posted() {
    try {
      var p = JSON.parse(ls(postKey()) || 'null');
      if (p && p.pending) {
        var t = parseFloat(String(p.pending).split('-')[0]);
        if (Date.now() - t > 60000) return null;
      }
      return p;
    } catch (e) { return null; }
  }

  /* --- This puzzle's Qwizbook scores, inside the win modal --- */
  var feedCache = { ts: 0, rows: null };
  function fetchPuzzle(cb) {
    var now = Date.now();
    if (feedCache.rows && now - feedCache.ts < 15000) { cb(feedCache.rows); return; }
    fetch(SUPA_URL + '/rest/v1/results?quiz=eq.' + QUIZ + '&puzzle=eq.' + puzzleOf(playedDay()) + '&order=created_at.asc&select=name,result,grid,puzzle,created_at,device_token', {
      headers: { 'apikey': SUPA_KEY, 'Authorization': 'Bearer ' + SUPA_KEY }
    }).then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
      feedCache = { ts: Date.now(), rows: rows || [] };
      cb(feedCache.rows);
    }).catch(function () { cb(feedCache.rows || []); });
  }
  function fmtTime(iso) {
    try { return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
  }
  function feedListInto(listEl, rows) {
    listEl.innerHTML = '';
    if (!rows.length) {
      var em = document.createElement('div');
      em.textContent = 'No scores yet for this puzzle.';
      em.style.cssText = 'color:#6b7280;font-size:12px;padding:4px;';
      listEl.appendChild(em);
      return;
    }
    rows.forEach(function (row) {
      var mine = row.device_token === token();
      var d = document.createElement('div');
      d.style.cssText = 'padding:8px 4px;border-bottom:1px solid #eef0f2;display:flex;justify-content:space-between;align-items:center;gap:8px;' + (mine ? 'background:#f0f7ee;border-radius:6px;' : '');
      var left = document.createElement('div');
      left.style.cssText = 'flex:1;min-width:0;';
      var nm = document.createElement('div');
      nm.textContent = row.name + (mine ? ' (you)' : '');
      nm.style.cssText = 'font-weight:700;font-size:14px;color:#1a1a2e;';
      var gr = document.createElement('div');
      gr.textContent = row.grid || '';
      gr.style.cssText = 'font-size:11px;line-height:1.25;letter-spacing:1px;white-space:pre-line;word-break:break-all;';
      left.appendChild(nm); left.appendChild(gr);
      var right = document.createElement('div');
      right.style.cssText = 'text-align:right;white-space:pre-line;';
      var rs = document.createElement('div');
      rs.textContent = row.result + ' \u00b7 #' + (row.puzzle || puzzleOf(playedDay()));
      rs.style.cssText = 'font-weight:700;font-size:13px;color:#538d4e;';
      var tm = document.createElement('div');
      tm.textContent = fmtTime(row.created_at);
      tm.style.cssText = 'font-size:11px;color:#9ca3af;';
      right.appendChild(rs); right.appendChild(tm);
      d.appendChild(left); d.appendChild(right);
      listEl.appendChild(d);
    });
  }

  var posting = false;
  var postScheduled = false;
  function post() {
    if (posting) return;
    var name = ls('qb_name');
    if (!name) { askName(); return; }
    if (!isWon()) return;
    posting = true;
    renderLine();
    var myTok = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    lsset(postKey(), JSON.stringify({ pending: myTok }));
    fetch(SUPA_URL + '/rest/v1/results', {
      method: 'POST',
      headers: {
        'apikey': SUPA_KEY,
        'Authorization': 'Bearer ' + SUPA_KEY,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({
        quiz: QUIZ, day: netToday(), puzzle: puzzleOf(playedDay()),
        name: name.slice(0, 30), result: resultText(), grid: buildGrid(),
        device_token: token()
      })
    }).then(function (r) {
      if (!r.ok) throw new Error('post failed');
      return r.json();
    }).then(function (rows) {
      posting = false;
      if (rows && rows[0] && rows[0].id) { lsset(postKey(), JSON.stringify({ id: rows[0].id })); feedCache.ts = 0; }
      renderLine();
    }).catch(function () {
      posting = false;
      try { if (ls(postKey()) === JSON.stringify({ pending: myTok })) lsdel(postKey()); } catch (e) {}
      renderLine();
    });
  }
  function removePost() {
    var p = posted();
    if (!p || !p.id) return;
    fetch(SUPA_URL + '/rest/v1/results?id=eq.' + encodeURIComponent(p.id), {
      method: 'DELETE',
      headers: { 'apikey': SUPA_KEY, 'Authorization': 'Bearer ' + SUPA_KEY, 'x-device-token': token() }
    }).then(function () {
      lsdel(postKey());
      lsset(removedKey(), '1');
      feedCache.ts = 0;
      renderLine();
    }).catch(function () {});
  }
  function askName() {
    if (document.getElementById('qbNamePop')) return;
    var ov = document.createElement('div');
    ov.id = 'qbNamePop';
    ov.style.cssText = 'position:fixed;inset:0;z-index:4000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;';
    var card = document.createElement('div');
    card.style.cssText = 'background:#fff;color:#1a1a2e;border-radius:12px;padding:18px;width:100%;max-width:320px;font:15px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.3);';
    card.innerHTML =
      '<div style="font-weight:700;font-size:16px;margin-bottom:6px;">Post your score to Qwizbook</div>' +
      '<div style="color:#6b7280;font-size:13px;margin-bottom:10px;">After this, your score posts automatically. Your name and score will be visible to anyone on the public Qwizbook feed. Pick the display name friends will see (asked once):</div>' +
      '<input id="qbNameInput" maxlength="30" placeholder="Your name" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #d3d6da;border-radius:8px;font-size:15px;">' +
      '<div style="display:flex;gap:8px;margin-top:12px;">' +
      '<button id="qbNameSave" type="button" style="flex:1;background:#538d4e;color:#fff;border:none;border-radius:8px;padding:10px;font-weight:700;font-size:15px;cursor:pointer;">Save</button>' +
      '<button id="qbNameSkip" type="button" style="background:none;border:1px solid #d3d6da;border-radius:8px;padding:10px 14px;font-size:14px;color:#6b7280;cursor:pointer;">Not now</button>' +
      '</div>';
    ov.appendChild(card);
    document.body.appendChild(ov);
    var input = document.getElementById('qbNameInput');
    input.focus();
    function save() {
      var v = input.value.trim();
      if (!v) { input.focus(); return; }
      lsset('qb_name', v);
      ov.remove();
      post();
    }
    document.getElementById('qbNameSave').onclick = save;
    input.onkeydown = function (e) { if (e.key === 'Enter') save(); };
    document.getElementById('qbNameSkip').onclick = function () { ov.remove(); lsset(removedKey(), '1'); renderLine(); };
  }

  function modalBody() { return document.querySelector('#winModal .modal-content'); }
  function renderLine() {
    var mb = modalBody();
    if (!mb || !isWon()) return;
    var line = mb.querySelector('#qbLine');
    if (!line) {
      line = document.createElement('div');
      line.id = 'qbLine';
      line.style.cssText = 'text-align:center;margin:10px 0 0;font:600 13px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;';
      mb.appendChild(line);
    }
    var p = posted();
    line.innerHTML = '';
    function link(text, href, onclick) {
      var a = document.createElement('a');
      a.textContent = text;
      a.href = href || '#';
      a.style.cssText = 'color:#538d4e;text-decoration:none;border-bottom:1px dotted #538d4e;cursor:pointer;margin-left:6px;';
      if (onclick) a.onclick = function (e) { e.preventDefault(); e.stopPropagation(); onclick(); };
      return a;
    }
    if (posting) {
      line.appendChild(document.createTextNode('Posting your score to Qwizbook...'));
    } else if (p && p.id) {
      line.appendChild(document.createTextNode('Your score was posted to Qwizbook.'));
      line.appendChild(link('View', FEED));
      line.appendChild(link('Remove', null, removePost));
    } else if (ls(removedKey())) {
      line.appendChild(document.createTextNode('Not posted to Qwizbook.'));
      line.appendChild(link('Post it', null, function () { lsdel(removedKey()); post(); }));
    } else if (ls('qb_name')) {
      line.appendChild(document.createTextNode('Could not post to Qwizbook.'));
      line.appendChild(link('Try again', null, post));
    } else {
      line.appendChild(document.createTextNode('Share your score on the Qwizbook feed.'));
      line.appendChild(link('Post it', null, post));
    }

    var box = mb.querySelector('#qbFeedBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'qbFeedBox';
      box.style.cssText = 'margin:12px 0 0;text-align:left;max-height:220px;overflow-y:auto;border-top:1px solid #eef0f2;padding:4px 8px 0;';
      line.insertAdjacentElement('afterend', box);
      var cap = document.createElement('div');
      cap.textContent = 'This puzzle on Qwizbook';
      cap.style.cssText = 'font:700 12px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#6b7280;text-transform:uppercase;letter-spacing:.5px;margin:6px 4px 2px;';
      box.appendChild(cap);
      var list = document.createElement('div');
      list.id = 'qbFeedList';
      box.appendChild(list);
    }
    fetchPuzzle(function (rows) { var l = box.querySelector('#qbFeedList'); if (l) feedListInto(l, rows); });
  }

  function tick() {
    if (!isWon()) return;
    if (!posted() && !ls(removedKey()) && !posting && !postScheduled) {
      postScheduled = true;
      setTimeout(function () { postScheduled = false; if (!posted() && !ls(removedKey())) post(); }, Math.floor(Math.random() * 2000));
    }
    renderLine();
  }
  setInterval(tick, 1000);
  tick();
})();
