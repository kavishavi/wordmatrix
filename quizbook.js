/* Quizbook integration for 3x3 Word Matrix.
   Additive only: no game code, word lists, numbering, stats or streaks are touched.
   Stage 1: inside the Quizbook embed, links message the Quizbook page (which
   moves within itself) instead of navigating the frame. Auto-post of scores
   comes next, same pattern as Hinglish Wordle. */
(function () {
  'use strict';
  var IN_FRAME = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();
  if (!IN_FRAME) return;
  var QUIZ_ID = 'word-matrix';
  var NAV = [
    ['/hinglishwordle', 'hinglish-wordle'],
    ['/wordmatrix', 'word-matrix'],
    ['/kavita-quiz', 'kavita-quiz'],
    ['/ai-quiz', 'ai-quiz'],
    ['/metallurgy-quiz', 'metallurgy-quiz']
  ];
  function tellParent(href) {
    var msg = null, i;
    if (/kavishavi\.github\.io\/quizbook/.test(href)) msg = { qb: 1, nav: 'results', id: QUIZ_ID };
    else if (/kavishavi\.github\.io\/quizzes/.test(href)) msg = { qb: 1, nav: 'quizzes' };
    else {
      for (i = 0; i < NAV.length; i++) {
        if (href.indexOf('kavishavi.github.io' + NAV[i][0]) !== -1) { msg = { qb: 1, nav: 'quiz', id: NAV[i][1] }; break; }
      }
    }
    if (msg) { try { window.parent.postMessage(msg, 'https://kavishavi.github.io'); } catch (e) {} }
    return !!msg;
  }
  document.addEventListener('click', function (e) {
    var path = e.composedPath ? e.composedPath() : [];
    for (var i = 0; i < path.length; i++) {
      var n = path[i];
      if (n && n.tagName === 'A' && n.href) {
        var h = String(n.href);
        if (h === '#' || h.slice(-1) === '#') return; /* in-page controls */
        e.preventDefault();
        tellParent(h);
        return;
      }
    }
  }, true);
  /* The Other-days calendar navigates by script (location.href), which the link
     guard cannot catch - hide it inside the embed. */
  var st = document.createElement('style');
  st.textContent = '#odBtn,#odPop{display:none!important}';
  (document.head || document.documentElement).appendChild(st);
})();
