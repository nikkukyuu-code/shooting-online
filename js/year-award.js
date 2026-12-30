/**
 * 年間ランキング入賞お祝い演出 (2026-12-30).
 * 年間ランキング（ベスト3合計 / 1試合最高）で 1〜3 位に入った本人にだけ、年が確定した後に 1 回だけお祝いを出す。
 *
 * 確定: 年が終わった（翌年 1/1 00:00 JST）だけでは出さない。年末直前に終わった試合が自動再送で
 * 最大 7 日後まで登録され（サーバーは試合終了時刻で年を決める）、順位が変わり得るため、
 * 年末 + 7 日 + 10 分（時計ずれ許容 5 分 + 余裕）を過ぎてから確定とする。
 * 例: 2026 年分 → 2027-01-08 00:10 JST 以降。
 *
 * 通信: 確定後、プレイヤー ID がある端末だけ、年ごとに 2 回（両部門）だけ GET /ranking。
 * 結果は localStorage に保存し、以後は問い合わせない。失敗（オフライン等）は保存せず次回に再試行。
 *
 * localStorage (NEW key, never rename; _bak copy; transferred by /transfer/ as a shootingOnline* key):
 *   shootingOnline_yearAward / _bak  {v:1, pid, years:{ "2026": {checked:1, top3:rank|0, best:rank|0, nick, shown:1?} }}
 */
import { RANK_API, rankIdentity, medalCanvas } from './ranking.js?v=20261203012718';

const KEY = 'shootingOnline_yearAward';
const JST = 9 * 3600e3;
const FIRST_YEAR = 2026;
const SETTLE_MS = 7 * 86400e3 + 10 * 60e3;
const ID_RE = /^p[0-9a-f]{24}$/;

export function nowMs() {
  try { const t = window.__stbNow; if (typeof t === 'function') return Number(t()); if (Number.isFinite(t)) return Number(t); } catch (_) {}
  return Date.now();
}
const jstYear = (ms) => new Date(ms + JST).getUTCFullYear();
/** Instant (epoch ms) when the yearly ranking of `year` is treated as final. */
export function settledAt(year) { return Date.UTC(year + 1, 0, 1) - JST + SETTLE_MS; }
/** Years whose ranking is final at `now` (2026 … last settled year). */
export function settledYears(now) {
  const out = [];
  for (let y = FIRST_YEAR; y < jstYear(now) + 1; y++) if (now >= settledAt(y)) out.push(y);
  return out;
}

function readStore() {
  for (const k of [KEY, KEY + '_bak']) {
    try { const o = JSON.parse(localStorage.getItem(k) || 'null'); if (o && typeof o === 'object' && o.years && typeof o.years === 'object') return o; } catch (_) {}
  }
  return null;
}
function writeStore(o) {
  try { const t = JSON.stringify(o); localStorage.setItem(KEY, t); localStorage.setItem(KEY + '_bak', t); } catch (_) {}
}
function storeFor(pid) {
  const o = readStore();
  if (o && o.pid === pid) return o;
  return { v: 1, pid, years: {} };
}

async function getBoard(year, board, pid) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = setTimeout(() => ctl && ctl.abort(), 8000);
  try {
    const q = new URLSearchParams({ period: 'year', board, key: String(year), id: pid });
    const r = await fetch(RANK_API + '/ranking?' + q.toString(), { signal: ctl ? ctl.signal : undefined, cache: 'no-store' });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.ok || j.key !== String(year) || j.period !== 'year') return null;
    return j;
  } catch (_) { return null; } finally { clearTimeout(t); }
}

function rankOf(j, pid) {
  // Identify by player ID, never by nickname.
  if (j.me && Number(j.me.rank) > 0) return { rank: Number(j.me.rank), score: Number(j.me.score) || 0 };
  const row = Array.isArray(j.top) ? j.top.find((x) => x && x.id === pid) : null;
  return row ? { rank: Number(row.rank) || 0, score: Number(row.score) || 0 } : { rank: 0, score: 0 };
}
function nickOf(list, pid) {
  for (const j of list) {
    const row = j && Array.isArray(j.top) ? j.top.find((x) => x && x.id === pid) : null;
    if (row && row.nickname) return String(row.nickname);
  }
  return '';
}

let _checking = null;
let _failUntil = 0; // after a failed check, wait before retrying (no request storm while offline)
const RETRY_BACKOFF_MS = 60e3;
/** Fetch final results for settled years not checked yet. Resolves true if something new was stored. */
function checkYears() {
  if (_checking) return _checking;
  _checking = (async () => {
    const me = rankIdentity();
    if (!me.id || !ID_RE.test(me.id)) return false;
    const years = settledYears(nowMs());
    if (!years.length) return false;
    if (Date.now() < _failUntil) return false;
    let changed = false;
    for (const y of years) {
      const st = storeFor(me.id);
      if (st.years[y] && st.years[y].checked) continue;
      const [a, b] = await Promise.all([getBoard(y, 'top3', me.id), getBoard(y, 'best', me.id)]);
      if (!a || !b) { _failUntil = Date.now() + RETRY_BACKOFF_MS; break; } // offline / error → retry later
      if (rankIdentity().id !== me.id) break;
      const st2 = storeFor(me.id);
      const prev = st2.years[y] || {};
      st2.years[y] = { ...prev, checked: 1, top3: rankOf(a, me.id).rank, best: rankOf(b, me.id).rank, nick: nickOf([a, b], me.id) };
      writeStore(st2);
      changed = true;
    }
    return changed;
  })().finally(() => { _checking = null; });
  return _checking;
}

function onMenu() {
  const m = document.getElementById('screen-menu');
  return !!(m && m.classList.contains('active')) && window.__stbScreen !== 'game' && document.visibilityState !== 'hidden';
}
function otherDialogOpen() {
  // Don't stack on another modal (update notice, tutorial, dialogs).
  const sels = ['.nk-update-notice', '#tutorial-overlay', '#news-overlay', '.nick-dialog:not(.hidden)', '.deck-reset-dialog:not(.hidden)'];
  for (const s of sels) for (const el of document.querySelectorAll(s)) {
    const cs = getComputedStyle(el);
    if (cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length) return true;
  }
  return false;
}

/** Next unseen award for this player: {year, rank, boards:[{board, rank}], nick} or null. */
function nextAward(pid) {
  const st = storeFor(pid);
  for (const y of Object.keys(st.years).map(Number).sort((a, b) => a - b)) {
    const e = st.years[y];
    if (!e || !e.checked || e.shown) continue;
    const boards = [];
    for (const b of ['top3', 'best']) { const r = Number(e[b]) || 0; if (r >= 1 && r <= 3) boards.push({ board: b, rank: r }); }
    if (!boards.length) continue;
    return { year: y, rank: Math.min(...boards.map((x) => x.rank)), boards, nick: e.nick || rankIdentity().nickname || '' };
  }
  return null;
}
function markShown(pid, year) {
  const st = storeFor(pid);
  if (!st.years[year]) return;
  st.years[year].shown = 1;
  writeStore(st);
}

const TXT = {
  head: (y) => `${y}年 年間ランキング`,
  congrats: (r) => `${r}位入賞おめでとう！`,
  line: (b, r) => `${b === 'top3' ? 'ベスト3合計' : '1試合最高'} ${r}位`,
  close: '閉じる',
};

let _open = null;
function showAward(pid, aw) {
  if (_open) return;
  const root = document.createElement('div');
  root.id = 'year-award';
  root.className = 'ya ya-r' + aw.rank;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'ya-congrats');
  const cv = document.createElement('canvas'); cv.className = 'ya-fx'; cv.setAttribute('aria-hidden', 'true');
  const card = document.createElement('div'); card.className = 'ya-card';
  const head = document.createElement('p'); head.className = 'ya-head'; head.textContent = TXT.head(aw.year);
  const mw = document.createElement('div'); mw.className = 'ya-medal';
  const size = aw.rank === 1 ? 118 : aw.rank === 2 ? 104 : 92;
  const best = aw.boards.filter((x) => x.rank === aw.rank);
  for (const b of best.slice(0, 1)) {
    const m = medalCanvas('year', b.rank, size, { board: b.board });
    mw.appendChild(m);
  }
  const nick = document.createElement('p'); nick.className = 'ya-nick'; nick.textContent = aw.nick; nick.setAttribute('dir', 'auto');
  const con = document.createElement('p'); con.className = 'ya-congrats'; con.id = 'ya-congrats'; con.textContent = TXT.congrats(aw.rank);
  const ul = document.createElement('ul'); ul.className = 'ya-boards';
  for (const b of aw.boards) { const li = document.createElement('li'); li.textContent = TXT.line(b.board, b.rank); ul.appendChild(li); }
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'ya-close'; btn.textContent = TXT.close;
  card.append(head, mw, nick, con, ul, btn);
  root.append(cv, card);
  document.body.appendChild(root);
  const fx = startFx(cv, aw.rank);
  _open = root;
  // Mark as seen only once it has actually been displayed (painted and still on the menu).
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (_open === root && root.isConnected && onMenu()) markShown(pid, aw.year);
  }));
  const close = () => {
    if (_open !== root) return;
    _open = null;
    fx.stop();
    root.remove();
    document.removeEventListener('keydown', onKey);
    setTimeout(() => { maybeShow().catch(() => {}); }, 300);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  btn.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  // If a match starts while it is open (should not happen: modal blocks input), remove it.
  const guard = setInterval(() => { if (!root.isConnected) return clearInterval(guard); if (!onMenu()) { close(); } }, 500);
  try { btn.focus({ preventScroll: true }); } catch (_) {}
}

async function maybeShow() {
  const me = rankIdentity();
  if (!me.id || !ID_RE.test(me.id) || _open) return;
  if (!settledYears(nowMs()).length) return;
  await checkYears();
  const pid = rankIdentity().id;
  if (pid !== me.id || _open || !onMenu()) return;
  const aw = nextAward(pid);
  if (!aw) return;
  if (otherDialogOpen()) { setTimeout(() => { maybeShow().catch(() => {}); }, 4000); return; }
  showAward(pid, aw);
}

export function initYearAward() {
  const run = () => { maybeShow().catch(() => {}); };
  setTimeout(run, 1200);
  window.addEventListener('online', () => { _failUntil = 0; run(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') run(); });
  // Returning to the title from a match / sub screen.
  const menu = document.getElementById('screen-menu');
  if (window.MutationObserver) new MutationObserver((list) => {
    if (list.some((m) => [...m.removedNodes].some((n) => n.nodeType === 1 && (n.id === 'news-overlay' || n.classList.contains('nk-update-notice'))))) setTimeout(run, 300);
  }).observe(document.body, { childList: true });
  if (menu && window.MutationObserver) new MutationObserver(() => { if (menu.classList.contains('active')) setTimeout(run, 400); }).observe(menu, { attributes: true, attributeFilter: ['class'] });
  window.__stbYearAward = { settledAt, settledYears, nextAward: () => nextAward(rankIdentity().id), store: readStore };
}

/* ---------- effects (canvas particles; counts scale with rank) ---------- */
function startFx(cv, rank) {
  const ctx = cv.getContext('2d');
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lowEnd = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || (navigator.deviceMemory && navigator.deviceMemory <= 2);
  const dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1.25 : 2);
  let W = 0, H = 0;
  const fit = () => { W = window.innerWidth; H = window.innerHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  fit();
  window.addEventListener('resize', fit);
  const COLORS = rank === 1 ? ['#ffd23a', '#fff4b0', '#ff9f1c', '#ffffff', '#ff4f81', '#5ad1ff']
    : rank === 2 ? ['#dfe9f7', '#ffffff', '#9fc2ee', '#ffd23a', '#bcd4ff']
    : ['#e08a4a', '#ffd2a8', '#ffd23a', '#fff1dc', '#c96a2e'];
  const confettiN = (rank === 1 ? 150 : rank === 2 ? 90 : 45) * (lowEnd ? 0.6 : 1);
  const parts = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < confettiN; i++) parts.push({ t: 'c', x: rnd(0, W), y: rnd(-H, 0), vy: rnd(40, 110) * (rank === 1 ? 1.2 : 1), vx: rnd(-20, 20), s: rnd(5, 9) + rank, rot: rnd(0, 6.28), vr: rnd(-4, 4), c: COLORS[i % COLORS.length] });
  const sparks = [];
  const bursts = [];
  let raf = 0, last = performance.now(), t0 = last, stopped = false, nextBurst = 0.2;
  const frame = (now) => {
    if (stopped) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    // rotating rays behind the card (rank 2: soft, rank 1: strong + second layer)
    if (rank >= 2) {
      const cx = W / 2, cy = H * 0.42;
      const n = rank === 1 ? 24 : 14;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * (rank === 1 ? 0.35 : 0.18));
      const R = Math.max(W, H);
      for (let i = 0; i < n; i++) {
        ctx.rotate((Math.PI * 2) / n);
        ctx.fillStyle = rank === 1 ? (i % 2 ? 'rgba(255,215,80,0.20)' : 'rgba(255,255,255,0.10)') : 'rgba(200,220,255,0.10)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, -R * 0.06); ctx.lineTo(R, R * 0.06); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    for (const p of parts) {
      p.y += p.vy * dt; p.x += (p.vx + Math.sin(t * 2 + p.rot) * 15) * dt; p.rot += p.vr * dt;
      if (p.y > H + 12) { p.y = -12; p.x = rnd(0, W); }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
      ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
    }
    // fireworks: rank 1 only, repeated; rank 2 gets a few sparkle bursts
    if (!reduce && ((rank === 1 && t > nextBurst) || (rank === 2 && t > nextBurst && bursts.length < 3))) {
      nextBurst = t + (rank === 1 ? 0.9 : 2.2);
      const bx = rnd(W * 0.12, W * 0.88), by = rnd(H * 0.08, H * 0.45);
      const n = rank === 1 ? 46 : 22;
      const col = COLORS[Math.floor(rnd(0, COLORS.length))];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, v = rnd(60, rank === 1 ? 190 : 110); bursts.push({ x: bx, y: by, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.4, c: i % 3 ? col : '#ffffff' }); }
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.life -= dt; if (b.life <= 0) { bursts.splice(i, 1); continue; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 60 * dt;
      ctx.globalAlpha = Math.max(0, b.life / 1.4); ctx.fillStyle = b.c;
      ctx.beginPath(); ctx.arc(b.x, b.y, rank === 1 ? 2.6 : 2, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // twinkling sparkles for rank 1
    if (rank === 1) {
      if (sparks.length < (lowEnd ? 14 : 26) && Math.random() < 0.5) sparks.push({ x: rnd(0, W), y: rnd(0, H), life: rnd(0.5, 1.1), s: rnd(4, 10) });
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]; s.life -= dt; if (s.life <= 0) { sparks.splice(i, 1); continue; }
        ctx.globalAlpha = Math.min(1, s.life * 1.5); ctx.fillStyle = '#fff7c0';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, rr = k % 2 ? s.s * 0.35 : s.s; ctx.lineTo(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return { stop() { stopped = true; cancelAnimationFrame(raf); window.removeEventListener('resize', fit); } };
}
