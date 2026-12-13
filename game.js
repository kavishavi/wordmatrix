// 3x3 Word Matrix - find three hidden 3-letter words by swapping letters.
const SITE_URL = 'https://kavishavi.github.io/quizbook/#post-word-matrix';
const K = (k) => 'wm3_' + k; // localStorage key prefix

let practice = false;
let review = false;        // replaying a past day: saved per day, no score/streak effect
let viewDate = '';
let tryMode = false;
let tryMarks = new Set(); // temporary highlights only, never saved
let dayNumber = 1;
let puzzle = null;          // {words:[w1,w2,w3], scramble:[...]}
let solvedLetters = [];     // 9 letters, solved order
let grid = [];              // 9 letters, current arrangement
let locked = [false,false,false]; // locked rows
let moves = 0;
let solveMoves = [];        // moves count at which each word was solved
let selected = -1;
let won = false;

// ---------- date helpers ----------
function localToday() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function dayIndexOf(ds) {
  const [y,m,d] = FIRST_DATE.split('-').map(Number);
  const first = new Date(y, m-1, d);
  const [y2,m2,d2] = ds.split('-').map(Number);
  const dt = new Date(y2, m2-1, d2);
  return Math.max(0, Math.round((dt - first) / 86400000));
}
function dayIndex() { return dayIndexOf(localToday()); }
function fmtDate(ds) {
  const [y,m,d] = ds.split('-').map(Number);
  return new Date(y, m-1, d).toLocaleDateString(undefined, {month:'short', day:'numeric', year:'numeric'});
}

// ---------- storage ----------
function setV(k,v){ try { localStorage.setItem(K(k), String(v)); } catch(e){} }
function getV(k,d){ try { const v = localStorage.getItem(K(k)); return v===null ? d : v; } catch(e){ return d; } }

// ---------- analytics (GoatCounter; same quiz-started/quiz-completed events as the quizzes) ----------
function trackEvent(name) {
  if (practice) return;
  // Past-day review: ordinary analytics, as separate events so daily quiz-started/completed counts stay clean.
  const today = review ? viewDate : localToday();
  if (review) name = name.replace('quiz-', 'past-day-');
  const path = 'wordmatrix/' + name + '/' + today;
  const key = K('analytics_' + path);
  try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) {}
  let tries = 0;
  const attempt = function() {
    try {
      const gc = window.goatcounter;
      if (gc && typeof gc.count === 'function') {
        gc.count({ path: path, title: name + ' (' + today + ')', event: true });
      } else if (++tries < 40) {
        setTimeout(attempt, 250);
      }
    } catch (e) {}
  };
  attempt();
}


// ---------- scoreboard (aggregate outcome per puzzle, keyed by puzzle number, never the words) ----------
function trackScore(path, title) {
  if (practice || review) return;
  const key = K('analytics_score_' + path);
  try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) {}
  let tries = 0;
  const attempt = function() {
    try {
      const gc = window.goatcounter;
      if (gc && typeof gc.count === 'function') {
        gc.count({ path: path, title: title, event: true });
      } else if (++tries < 40) {
        setTimeout(attempt, 250);
      }
    } catch (e) {}
  };
  attempt();
}

// ---------- setup ----------
function pickPuzzle() {
  const params = new URLSearchParams(location.search);
  practice = params.get('practice') === '1';
  if (practice) {
    puzzle = PUZZLES[Math.floor(Math.random() * PUZZLES.length)];
    dayNumber = 0;
    return;
  }
  const qd = params.get('date') || '';
  const today = localToday();
  review = /^\d{4}-\d{2}-\d{2}$/.test(qd) && qd >= FIRST_DATE && qd < today;
  viewDate = review ? qd : today;
  dayNumber = dayIndexOf(viewDate) + 1;
  puzzle = PUZZLES[dayIndexOf(viewDate) % PUZZLES.length];
}

function initGame() {
  pickPuzzle();
  solvedLetters = puzzle.words.join('').split('');
  const savedDay = getV('day','');
  const today = localToday();

  const sig = puzzle.words.join(',');
  const sigOk = getV('puzzleSig','') === sig;
  if (review) {
    trackEvent('quiz-started');
    let st = null;
    try { st = JSON.parse(getV('rev_' + viewDate, 'null')); } catch (e) {}
    if (st && st.sig === sig && st.grid && st.grid.length === 9) {
      grid = st.grid.split(''); moves = st.moves || 0; solveMoves = st.solveMoves || []; won = !!st.won;
    } else {
      grid = puzzle.scramble.map(i => solvedLetters[i]);
      moves = 0; solveMoves = []; won = false;
      save();
    }
  } else if (!practice && savedDay === today && sigOk && getV('grid','').length === 9) {
    grid = getV('grid','').split('');
    moves = parseInt(getV('moves','0'),10) || 0;
    solveMoves = getV('solveMoves','') ? getV('solveMoves','').split(',').map(Number) : [];
    won = getV('won','0') === '1';
  } else {
    grid = puzzle.scramble.map(i => solvedLetters[i]);
    moves = 0; solveMoves = []; won = false;
    if (!practice) {
      setV('day', today);
      setV('puzzleSig', sig);
      // count a "play" once per day
      if (getV('lastPlayed','') !== today) {
        setV('lastPlayed', today);
        setV('playCount', (parseInt(getV('playCount','0'),10)||0) + 1);
        trackEvent('quiz-started');
      }
      save();
    }
  }
  recomputeLocks();
  render();
  updateStatsText();
  if (won) setTimeout(showWinModal, 300);
}

function save() {
  if (practice) return;
  if (review) {
    setV('rev_' + viewDate, JSON.stringify({sig: puzzle.words.join(','), grid: grid.join(''), moves: moves, solveMoves: solveMoves, won: won}));
    return;
  }
  setV('grid', grid.join(''));
  setV('moves', moves);
  setV('solveMoves', solveMoves.join(','));
  setV('won', won ? '1' : '0');
}

// ---------- rendering ----------
function render() {
  const g = document.getElementById('grid');
  g.innerHTML = '';
  for (let r=0; r<3; r++) {
    const row = document.createElement('div');
    row.className = 'grid-row';
    for (let c=0; c<3; c++) {
      const i = r*3+c;
      const cell = document.createElement('div');
      cell.className = 'grid-item';
      cell.textContent = grid[i].toUpperCase();
      cell.dataset.idx = i;
      if (locked[r]) cell.classList.add('correct','disabled');
      if (selected === i) cell.classList.add('selected');
      if (tryMarks.has(i)) cell.classList.add('try-mark');
      cell.addEventListener('click', onCellClick);
      row.appendChild(cell);
    }
    g.appendChild(row);
  }
  document.getElementById('movesCounter').textContent = moves;
  const tryControl = document.getElementById('tryControl');
  const tryHint = document.getElementById('tryHint');
  if (tryControl) tryControl.hidden = won;
  if (tryHint) tryHint.hidden = !tryMode || won;
  document.getElementById('dayLabel').textContent = practice ? 'Practice' : '#' + dayNumber;
  const pb = document.getElementById('practiceBanner');
  pb.style.display = (practice || review) ? 'block' : 'none';
  pb.innerHTML = '';
  if (review) {
    pb.appendChild(document.createTextNode('Past puzzle #' + dayNumber + ' (' + fmtDate(viewDate) + ') - score and streak are not affected '));
    const a = document.createElement('a'); a.href = 'index.html'; a.textContent = 'Back to today';
    pb.appendChild(a);
  } else if (practice) {
    pb.textContent = 'Practice puzzle - score and streak are not affected';
  }
}

function onCellClick(e) {
  const i = parseInt(e.currentTarget.dataset.idx, 10);
  const r = Math.floor(i/3);
  if (locked[r] || won) return;
  if (tryMode) {
    if (tryMarks.has(i)) tryMarks.delete(i);
    else tryMarks.add(i);
    render();
    return;
  }
  if (selected === -1) { selected = i; }
  else if (selected === i) { selected = -1; }
  else {
    const a = selected;
    [grid[a], grid[i]] = [grid[i], grid[a]];
    moves++;
    selected = -1;
    recomputeLocks(true);
    save();
    if (locked.every(x=>x)) onWin();
  }
  render();
}

// Like the original's विकल्प जाँच: mark letters, do not swap or score.
function toggleTryMode() {
  tryMode = document.getElementById('tryModeToggle').checked;
  selected = -1;
  tryMarks.clear();
  render();
}

// ---------- solving ----------
function recomputeLocks(countNew) {
  // Each target word can lock at most one row; a word already locked
  // elsewhere must not satisfy a second row.
  const used = [false,false,false];
  for (let r=0; r<3; r++) {
    if (!locked[r]) continue;
    const row = grid.slice(r*3, r*3+3).join('');
    const i = puzzle.words.findIndex((w,k) => !used[k] && w === row);
    if (i >= 0) used[i] = true;
  }
  for (let r=0; r<3; r++) {
    if (locked[r]) continue;
    const row = grid.slice(r*3, r*3+3).join('');
    const i = puzzle.words.findIndex((w,k) => !used[k] && w === row);
    if (i >= 0) {
      used[i] = true;
      locked[r] = true;
      if (countNew) solveMoves.push(moves);
    }
  }
}

function onWin() {
  won = true;
  save();
  if (review) trackEvent('quiz-completed');
  if (!practice && !review) {
    setV('winCount', (parseInt(getV('winCount','0'),10)||0) + 1);
    const today = localToday();
    const lastWin = getV('lastWin','');
    let streak = parseInt(getV('streak','0'),10) || 0;
    if (lastWin === today) {
      // already counted today
    } else {
      const y = new Date(); y.setDate(y.getDate()-1);
      const yesterday = y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0');
      streak = (lastWin === yesterday) ? streak + 1 : 1;
      setV('streak', streak);
      setV('lastWin', today);
      const mx = parseInt(getV('maxStreak','0'),10) || 0;
      if (streak > mx) setV('maxStreak', streak);
    }
    trackEvent('quiz-completed');
    trackScore('wordmatrix/puzzle-win/' + dayNumber, 'puzzle-win (#' + dayNumber + ')');
    trackScore('wordmatrix/moves/' + moves + '/' + dayNumber, 'moves ' + moves + ' (#' + dayNumber + ')');
  }
  setTimeout(showWinModal, 600);
}

// ---------- stats / modal ----------
function updateStatsText() {
  const p = parseInt(getV('playCount','0'),10)||0;
  const w = parseInt(getV('winCount','0'),10)||0;
  document.getElementById('playCount').textContent = p;
  document.getElementById('winCount').textContent = p === 0 ? '0%' : Math.round(100*w/p) + '%';
  document.getElementById('playStreak').textContent = parseInt(getV('streak','0'),10)||0;
  document.getElementById('maxStreak').textContent = parseInt(getV('maxStreak','0'),10)||0;
}

function showWinModal() {
  updateStatsText();
  document.getElementById('moveCount1').textContent = moves;
  document.getElementById('winSteps').textContent = won ? barChart() : '';
  document.getElementById('pWin').style.display = won ? 'block' : 'none';
  document.getElementById('pPlay').style.display = won ? 'none' : 'block';
  document.getElementById('moveCount2').textContent = moves;
  document.getElementById('winModal').style.display = 'block';
  updateCountdown();
}
function closeWinModal(){ document.getElementById('winModal').style.display = 'none'; }

function barChart() {
  const boxes = {green:'🟩', yellow:'🟨', red:'🟥'};
  let out = '', prev = 0;
  solveMoves.slice(-3).forEach(mv => {
    let n = mv - prev;
    const capped = Math.min(n, 10);
    const box = n >= 10 ? boxes.red : n > 3 ? boxes.yellow : boxes.green;
    out += box.repeat(Math.max(capped,0)) + (n > 10 ? ' (' + n + ')' : '') + '\n';
    prev = mv;
  });
  return out;
}

function updateCountdown() {
  const now = new Date();
  const mid = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1, 0,0,0,0);
  const s = Math.max(0, Math.floor((mid - now)/1000));
  const hh = String(Math.floor(s/3600)).padStart(2,'0');
  const mm = String(Math.floor(s%3600/60)).padStart(2,'0');
  const ss = String(s%60).padStart(2,'0');
  document.getElementById('countdownTimer').textContent = hh+':'+mm+':'+ss;
}
setInterval(updateCountdown, 1000);

// pick up the new day without a manual reload
let seenDay = localToday();
setInterval(() => { if (localToday() !== seenDay) location.reload(); }, 60000);

// ---------- share ----------
function shareToast(msg){var t=document.getElementById('shareToast');if(!t){t=document.createElement('div');t.id='shareToast';t.style.cssText='position:fixed;left:50%;bottom:70px;transform:translateX(-50%);background:#222;color:#fff;padding:12px 18px;border-radius:8px;font-size:16px;z-index:100000;max-width:85%;text-align:center;';document.body.appendChild(t);}t.textContent=msg;t.style.display='block';clearTimeout(t._h);t._h=setTimeout(function(){t.style.display='none';},2500);}
function legacyCopy(text){try{var ta=document.createElement('textarea');ta.value=text;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';document.body.appendChild(ta);ta.focus();ta.select();ta.setSelectionRange(0,text.length);var ok=document.execCommand('copy');document.body.removeChild(ta);return ok;}catch(e){return false;}}
function showShareBox(text){var old=document.getElementById('shareBox');if(old)old.remove();var box=document.createElement('div');box.id='shareBox';box.style.cssText='position:fixed;left:0;right:0;top:0;bottom:0;background:rgba(0,0,0,.6);z-index:100001;display:flex;align-items:center;justify-content:center;';var card=document.createElement('div');card.style.cssText='background:#fff;color:#000;padding:16px;border-radius:10px;width:88%;max-width:420px;font-size:16px;';var p=document.createElement('p');p.textContent='Copy your result and paste it anywhere:';p.style.margin='0 0 8px';var ta=document.createElement('textarea');ta.value=text;ta.readOnly=true;ta.style.cssText='width:100%;height:150px;box-sizing:border-box;font-size:16px;';ta.onfocus=function(){ta.select();};var wa=document.createElement('a');wa.textContent='Send via WhatsApp';wa.href='https://wa.me/?text='+encodeURIComponent(text);wa.target='_blank';wa.rel='noopener';wa.style.cssText='display:inline-block;margin:10px 12px 0 0;color:#2e7d32;font-weight:bold;';var cl=document.createElement('button');cl.textContent='Close';cl.style.cssText='margin-top:10px;padding:6px 14px;font-size:16px;';cl.onclick=function(){box.remove();};card.appendChild(p);card.appendChild(ta);var cp=document.createElement('button');cp.textContent='Copy';cp.style.cssText='margin:10px 12px 0 0;padding:6px 14px;font-size:16px;';cp.onclick=function(){var ok=legacyCopy(text);if(!ok&&navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).catch(function(){});}cp.textContent='Copied';ta.focus();ta.select();};card.appendChild(cp);card.appendChild(wa);card.appendChild(cl);box.appendChild(card);document.body.appendChild(box);ta.focus();ta.select();ta.scrollTop=0;}
function fallbackShare(text){showShareBox(text);try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).catch(function(){});}}catch(e){}}
async function shareResult(){var text='🧩 3x3 Word Matrix '+(practice?'(practice)':'#'+dayNumber)+'\n'+'Solved in '+moves+' moves!\n\n'+barChart()+'\n'+SITE_URL;if(navigator.share){try{await navigator.share({title:'3x3 Word Matrix',text:text});return;}catch(e){if(e&&e.name==='AbortError')return;}}fallbackShare(text);}


// ---------- other days (review) ----------
(function(){
  const css = document.createElement('style');
  css.textContent = '.od-row{max-width:600px;margin:.6rem auto 0;text-align:center;position:relative}'
   + '.od-btn{background:var(--bg-color,#fff);color:var(--text-color,#111);border:1px solid #bbb;border-radius:999px;padding:6px 14px;font-size:15px;cursor:pointer}'
   + '.od-pop{position:absolute;left:50%;transform:translateX(-50%);top:110%;background:#fff;color:#111;border:1px solid #ccc;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.2);padding:10px;z-index:50;width:290px}'
   + 'body.dark-mode .od-pop{background:#222;color:#eee;border-color:#555}'
   + '.od-head{display:flex;justify-content:space-between;align-items:center;font-weight:bold;margin-bottom:6px}'
   + '.od-head button{background:none;border:0;font-size:20px;cursor:pointer;color:inherit;padding:0 10px}'
   + '.od-head button:disabled{opacity:.25;cursor:default}'
   + '.od-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center}'
   + '.od-dow{font-size:12px;opacity:.6}'
   + '.od-day{border:0;background:none;color:inherit;border-radius:6px;padding:7px 0;font-size:14px;cursor:pointer}'
   + '.od-day:disabled{opacity:.25;cursor:default}'
   + '.od-day.done{background:#6aaa64;color:#fff}'
   + '.od-day.sel{outline:2px solid #1e6fb5}'
   + '.od-day.today{font-weight:bold;text-decoration:underline}'
   + '#practiceBanner a{margin-left:6px}';
  document.head.appendChild(css);
  let shown = null;
  function pad(n){return String(n).padStart(2,'0');}
  function ds(y,m,d){return y+'-'+pad(m+1)+'-'+pad(d);}
  function isDone(d){
    const today = localToday();
    if (d === today) return getV('day','') === today && getV('won','0') === '1';
    try { const st = JSON.parse(getV('rev_' + d, 'null')); return !!(st && st.won); } catch(e){ return false; }
  }
  function build() {
    const row = document.createElement('div');
    row.className = 'od-row';
    row.innerHTML = '<button type="button" class="od-btn" id="odBtn">📅 Other days</button><div class="od-pop" id="odPop" style="display:none"></div>';
    const content = document.querySelector('.content');
    content.insertBefore(row, content.firstChild);
    document.getElementById('odBtn').addEventListener('click', function(e){
      e.stopPropagation();
      const pop = document.getElementById('odPop');
      if (pop.style.display === 'none') { const vd = (viewDate || localToday()).split('-').map(Number); shown = {y:vd[0], m:vd[1]-1}; paint(); pop.style.display = 'block'; }
      else pop.style.display = 'none';
    });
    document.addEventListener('click', function(e){
      const pop = document.getElementById('odPop');
      if (pop && !pop.contains(e.target)) pop.style.display = 'none';
    });
  }
  function paint() {
    const pop = document.getElementById('odPop');
    const today = localToday();
    const [fy,fm] = FIRST_DATE.split('-').map(Number);
    const [ty,tm] = today.split('-').map(Number);
    const first = new Date(shown.y, shown.m, 1);
    const title = first.toLocaleDateString(undefined,{month:'long',year:'numeric'});
    const prevOk = (shown.y > fy) || (shown.y === fy && shown.m > fm-1);
    const nextOk = (shown.y < ty) || (shown.y === ty && shown.m < tm-1);
    let h = '<div class="od-head"><button type="button" id="odPrev" aria-label="Previous month"' + (prevOk?'':' disabled') + '>&lsaquo;</button><span>' + title + '</span><button type="button" id="odNext" aria-label="Next month"' + (nextOk?'':' disabled') + '>&rsaquo;</button></div><div class="od-grid">';
    ['Su','Mo','Tu','We','Th','Fr','Sa'].forEach(x => h += '<div class="od-dow">' + x + '</div>');
    for (let i=0;i<first.getDay();i++) h += '<div></div>';
    const dim = new Date(shown.y, shown.m+1, 0).getDate();
    for (let d=1; d<=dim; d++) {
      const s2 = ds(shown.y, shown.m, d);
      const ok = s2 >= FIRST_DATE && s2 <= today;
      let c = 'od-day' + (isDone(s2)?' done':'') + (s2===viewDate && !practice?' sel':'') + (s2===today?' today':'');
      h += '<button type="button" class="' + c + '" data-d="' + s2 + '"' + (ok?'':' disabled') + '>' + d + '</button>';
    }
    h += '</div>';
    pop.innerHTML = h;
    document.getElementById('odPrev').onclick = function(e){ e.stopPropagation(); shown.m--; if (shown.m<0){shown.m=11;shown.y--;} paint(); };
    document.getElementById('odNext').onclick = function(e){ e.stopPropagation(); shown.m++; if (shown.m>11){shown.m=0;shown.y++;} paint(); };
    pop.querySelectorAll('.od-day').forEach(b => b.onclick = function(){
      const d = b.dataset.d;
      location.href = d === today ? 'index.html' : 'index.html?date=' + d;
    });
  }
  window.addEventListener('load', build);
})();

// ---------- menus / theme ----------
function toggleMenu(which) {
  const el = document.querySelector('.' + which + '-sidebar');
  const overlay = document.querySelector('.overlay');
  const opening = !el.classList.contains('active');
  closeAllMenus();
  if (opening) { el.classList.add('active'); overlay.classList.add('active'); }
}
function closeAllMenus() {
  document.querySelectorAll('.sidebar').forEach(s => s.classList.remove('active'));
  document.querySelector('.overlay').classList.remove('active');
}
function toggleDarkMode() {
  const on = document.getElementById('darkModeToggle').checked;
  document.body.classList.toggle('dark-mode', on);
  setV('dark', on ? '1' : '0');
}

window.onload = function() {
  const dark = getV('dark','0') === '1';
  document.getElementById('darkModeToggle').checked = dark;
  document.body.classList.toggle('dark-mode', dark);
  initGame();
};
