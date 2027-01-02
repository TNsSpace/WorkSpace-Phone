/* Work Space 폰 화면 (2027-01). PC 의 Shell/PhoneSync.cs 와 짝.
   - 구글 드라이브에서 'snap'(PC가 잠가 올린 지금 모습)을 읽고, 폰에서 적은 것은 'out'(이 폰만 쓰는 파일)에 잠가 올림
   - 적은 것(ops)은 먼저 이 폰에 저장 → PC가 받았다고 적은 번호(ack)를 볼 때까지 지우지 않음. 화면 = snap 위에 ops 를 겹친 것
   - 한 번 적은 op 는 고치지 않고 늘 새 op 를 더함 (PC가 이미 받았을 수 있어서)
   주소의 #c= 는 연결 번호, #access_token= 은 구글 로그인 답. 둘 다 읽자마자 주소에서 지움. 토큰은 이 탭에만(sessionStorage) */
'use strict';
const $ = s => document.querySelector(s), app = $('#app'), sheet = $('#sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LOCAL = location.hostname === '127.0.0.1' || location.hostname === 'localhost', API = LOCAL ? '' : 'https://www.googleapis.com', AUTH = LOCAL ? '/fake-auth' : 'https://accounts.google.com/o/oauth2/v2/auth';
const HOME = location.origin + location.pathname, SCOPE = 'https://www.googleapis.com/auth/drive.file';
const db = { get(k, d) { try { const v = localStorage.getItem('ws.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { localStorage.setItem('ws.' + k, JSON.stringify(v)); }, del(k) { localStorage.removeItem('ws.' + k); } };
const uid = p => p + Date.now().toString(36) + [...crypto.getRandomValues(new Uint8Array(4))].map(x => (x % 36).toString(36)).join('');
const svg = (d, w = 1.9) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const I = { cal:svg('M6.5 5h11a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3.5 10h17M8.5 3v4M15.5 3v4'), note:svg('M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5'), plus:svg('M12 5v14M5 12h14', 2.2), chk:svg('M5 12.5l4.5 4.5L19 7.5', 3), x:svg('M6 6l12 12M18 6L6 18'), flag:svg('M5 21V4M5 4h11l-2 4 2 4H5'), back:svg('M15 5l-7 7 7 7', 2.1), sync:svg('M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 20v-5h-5'), up:svg('M12 19V6M6.5 11.5L12 6l5.5 5.5'), todo:svg('M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM8.5 12l2.5 2.5 4.5-5') };
const KIND = { '':['할 일', I.todo], ev:['일정', I.cal], due:['마감', I.flag] }, RT = { meet:'협의', dec:'결정', sub:'제출', hold:'보류' };

/* ── 날짜 ── */
const pad = n => String(n).padStart(2, '0'), ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`, parse = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const today = () => ymd(new Date()), addD = (s, n) => { const d = parse(s); d.setDate(d.getDate()+n); return ymd(d); }, DW = '일월화수목금토';
const fd = s => { const d = parse(s); return `${d.getMonth()+1}월 ${d.getDate()}일 ${DW[d.getDay()]}`; }, fs = s => { const d = parse(s); return `${d.getMonth()+1}/${d.getDate()} ${DW[d.getDay()]}`; };
const ft = t => { if (!t) return ''; const [h,m] = t.split(':').map(Number); return `${h<12?'오전':'오후'} ${h%12||12}:${pad(m)}`; };
const ago = ms => { const d = new Date(ms); return `${ymd(d)===today()?'오늘':`${d.getMonth()+1}/${d.getDate()}`} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** PC 의 occursOn 과 같은 식 */
function occurs(it, d) {
  if (!it.rp || it.done || !it.date || d <= it.date) return false; const t = parse(d), b = parse(it.date);
  switch (it.rp.t) { case 'daily': return true; case 'weekdays': return t.getDay()>0 && t.getDay()<6; case 'weekly': return (it.rp.dows?.length ? it.rp.dows : [b.getDay()]).includes(t.getDay());
    case 'monthly': return t.getDate()===Math.min(b.getDate(), new Date(t.getFullYear(), t.getMonth()+1, 0).getDate()); case 'yearly': return t.getMonth()===b.getMonth() && t.getDate()===b.getDate(); }
  return false;
}
/** 화면에 놓을 날: 반복 일정은 오늘부터 가장 가까운 회차 */
function dayOf(it) { const t = today(); if (it.kind !== 'ev' || !it.rp || !it.date || it.date >= t) return it.date || ''; for (let i = 0, d = t; i < 366; i++, d = addD(d, 1)) if (occurs(it, d)) return d; return it.date; }

/* ── 개인정보: 주민등록번호 · 운전면허 · 여권 · 카드 번호 모양은 받지 않음 (PhoneSync.Secret 과 같은 식) ── */
function secret(s) {
  s = String(s || ''); if (s.length < 9) return false;
  if (/(?<!\d)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[-\s]?[1-8]\d{6}(?!\d)/.test(s) || /(?<!\d)\d{2}-\d{2}-\d{6}-\d{2}(?!\d)/.test(s) || /(?<![A-Za-z0-9])[MSRODG]\d{3}[A-Z0-9]\d{4}(?![A-Za-z0-9])/.test(s)) return true;
  for (const m of s.match(/(?<!\d)\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}(?!\d)/g) || []) { let n = 0; [...m.replace(/\D/g,'')].reverse().forEach((c,i) => { let d = +c; if (i%2 && (d*=2) > 9) d -= 9; n += d; }); if (n % 10 === 0) return true; }
  return false;
}

/* ── 암호: PC 의 Sealed 와 같은 모양 ── */
const enc = new TextEncoder(), dec = new TextDecoder(), b64 = u => btoa(String.fromCharCode(...u)), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const LET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const cleanCode = s => String(s || '').toUpperCase().replace(/O/g,'0').replace(/[IL]/g,'1').replace(/[^0-9A-Z]/g,'');
const goodCode = c => c.length === 16 && [...c].every(x => LET.includes(x));
async function setCode(c) {
  const k = await crypto.subtle.importKey('raw', enc.encode(c), 'PBKDF2', false, ['deriveBits']);
  db.set('key', b64(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:enc.encode('WorkSpace.Phone.v1'), iterations:200000}, k, 256)))); keyP = null; db.del('sent'); st.bad = false;
}
let keyP = null; const key = () => keyP ||= crypto.subtle.importKey('raw', un64(db.get('key')), 'AES-GCM', false, ['encrypt','decrypt']);
async function lock(o, what) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:enc.encode(what)}, await key(), enc.encode(JSON.stringify(o)))), r = new Uint8Array(12+c.length); r.set(iv); r.set(c, 12); return r; }
async function unlock(buf, what) { const b = new Uint8Array(buf); return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM', iv:b.subarray(0,12), additionalData:enc.encode(what)}, await key(), b.subarray(12)))); }

/* ── 상태 ── */
const st = { v:'todo', note:null, nf:'all', busy:false, err:'', bad:false };
let snap = db.get('snap', null), ops = db.get('ops', []);
const dev = db.get('dev') || (() => { const d = uid('d').toLowerCase().slice(0, 16); db.set('dev', d); return d; })();
const phoneName = () => /iPhone/.test(navigator.userAgent) ? '아이폰' : /iPad/.test(navigator.userAgent) ? '아이패드' : /Android/.test(navigator.userAgent) ? '안드로이드 폰' : '폰';
function addOps(...l) { ops = db.get('ops', []); let n = db.get('seq', 0); const next = ops.concat(l.map(o => ({...o, seq:++n, at:Date.now()}))); try { db.set('seq', n); db.set('ops', next); } catch { toast('이 폰에 저장할 자리가 없어요'); return false; } ops = next; syncSoon(); return true; }
/** snap 위에 아직 PC가 안 받은 것을 겹친 지금 모습 */
function view() {
  const s = snap || {items:[], notes:[], cats:[]}, items = new Map(s.items.map(x => [x.id, {...x}])), notes = new Map(s.notes.map(n => [n.id, {...n, recs:n.recs.map(r => ({...r}))}]));
  for (const o of ops) {
    if (o.k === 'add') items.set(o.it.id, {...o.it, imp:o.it.important, p:1});
    else if (o.k === 'edit') { const x = items.get(o.id); if (x) { Object.assign(x, o.set, {p:1}); if ('important' in o.set) x.imp = o.set.important; } }
    else if (o.k === 'done') { const x = items.get(o.id); if (x) { x.done = o.v; x.p = 1; } }
    else if (o.k === 'rec') { let n = notes.get(o.n); if (!n) notes.set(o.n, n = {id:o.n, name:o.name, cat:'', recs:[], pads:[]}); if (!n.recs.some(r => r.id === o.r.id)) n.recs.unshift({...o.r, n:o.r.todo.length, p:1}); }
    else if (o.k === 'redit') { const r = notes.get(o.n)?.recs.find(x => x.id === o.id); if (r) Object.assign(r, o.set, {p:1}); }
  }
  for (const n of notes.values()) n.recs.sort((a,b) => b.d.localeCompare(a.d));
  return { items:[...items.values()], notes:[...notes.values()], cats:s.cats };
}
const catName = (v, id) => v.cats.find(c => c.id === id)?.name || '';

/* ── 구글 로그인 (화면째 옮겨 갔다 돌아옴) ── */
let tok = null; try { tok = JSON.parse(sessionStorage.getItem('ws.tok')); } catch {}
const authed = () => tok && tok.exp > Date.now() + 30000;
function login(silent) {
  if (!window.WS_CLIENT_ID && !LOCAL) { st.err = '아직 준비 중인 화면이에요'; draw(); return; }
  const state = uid('s') + uid(''); db.set('auth', {state, at:Date.now(), silent:!!silent});
  const q = new URLSearchParams({client_id:window.WS_CLIENT_ID || 'test', redirect_uri:HOME, response_type:'token', scope:SCOPE, state, include_granted_scopes:'false'}); if (silent) q.set('prompt', 'none'); const m = db.get('mail'); if (m) q.set('login_hint', m);
  location.assign(AUTH + '?' + q);
}
function takeHash() {
  const h = new URLSearchParams(location.hash.slice(1)); if (location.hash) history.replaceState(null, '', HOME);
  const a = db.get('auth'), t = h.get('access_token'), e = h.get('error');
  if (t || e) {
    db.del('auth'); if (!a || a.state !== h.get('state') || Date.now() - a.at > 600000) { st.err = '로그인 답이 맞지 않아요. 다시 로그인해 주세요'; return; }
    if (t && !(h.get('scope') || '').split(' ').includes(SCOPE)) st.err = '드라이브 권한에 체크해야 쓸 수 있어요. 다시 로그인해 주세요';
    else if (t) { tok = {t, exp:Date.now() + (+h.get('expires_in') || 3600)*1000}; sessionStorage.setItem('ws.tok', JSON.stringify(tok)); db.set('was', true); }
    else if (!a.silent) st.err = e === 'access_denied' ? '구글 로그인을 취소했어요' : '구글 로그인에 실패했어요';
    sessionStorage.setItem('ws.tried', '1');
  }
  return h.get('c');
}

/* ── 드라이브 ── */
class NeedLogin extends Error {}
async function api(path, opt = {}) {
  if (!authed()) throw new NeedLogin(); const r = await fetch(API + path, {...opt, headers:{...opt.headers, Authorization:'Bearer ' + tok.t}, cache:'no-store'});
  if (r.status === 401) { tok = null; sessionStorage.removeItem('ws.tok'); throw new NeedLogin(); }
  if (!r.ok) throw new Error(r.status === 403 ? '구글 드라이브가 받아 주지 않았어요' : '구글 드라이브 오류 (' + r.status + ')'); return r;
}
const list = async kind => (await (await api('/drive/v3/files?' + new URLSearchParams({q:`appProperties has { key='ws' and value='${kind}' } and trashed=false`, fields:'files(id,modifiedTime,appProperties)', orderBy:'modifiedTime desc', pageSize:'100'}))).json()).files || [];
async function put(b) {
  let id = (await list('out')).find(f => f.appProperties?.dev === dev)?.id;
  if (!id) { const fo = (await list('folder')).at(-1);
    id = (await (await api('/drive/v3/files?fields=id', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({name:'폰에서 보낸 것 ' + dev.slice(-4) + '.wsdata', mimeType:'application/octet-stream', parents:fo ? [fo.id] : undefined, appProperties:{ws:'out', dev}})})).json()).id; }
  await api(`/upload/drive/v3/files/${id}?uploadType=media&fields=id`, {method:'PATCH', headers:{'Content-Type':'application/octet-stream'}, body:b});
}
let soon = 0, again = false; const syncSoon = () => { clearTimeout(soon); soon = setTimeout(() => sync(), 1500); };
async function sync(manual) {
  if (!db.get('key')) return; if (st.busy) { again = true; return; }
  if (!navigator.onLine) { if (manual) toast('인터넷에 연결되지 않았어요. 적은 것은 이 폰에 있어요'); return; }
  if (!authed()) { if (manual) login(); else draw1(); return; }
  st.busy = true; draw1();
  try {
    if (!db.get('mail')) try { db.set('mail', (await (await api('/drive/v3/about?fields=user(emailAddress)')).json()).user.emailAddress); } catch (e) { if (e instanceof NeedLogin) throw e; }
    const f = (await list('snap'))[0];
    if (!f) { st.err = 'PC에서 올린 것이 없어요. PC에서 ‘폰과 맞추기’를 켰는지, 같은 구글 계정인지 확인해 주세요'; return; }
    let s; const raw = await (await api(`/drive/v3/files/${f.id}?alt=media`)).arrayBuffer();
    try { s = await unlock(raw, 'snap'); } catch { st.bad = true; st.err = ''; return; }
    ops = db.get('ops', []); st.bad = false; st.err = ''; const ack = s.ack?.[dev] || 0, left = ops.filter(o => o.seq > ack);
    db.set('snap', s); snap = s; if (left.length !== ops.length) { ops = left; db.set('ops', ops); }
    const mark = ops.length ? ops.at(-1).seq : 0; if (mark !== db.get('sent', 0) || manual && ops.length) { await put(await lock({v:1, name:phoneName(), ops}, 'out:' + dev)); db.set('sent', mark); }
    db.set('at', Date.now()); if (manual) toast(ops.length ? '올렸어요. PC가 켜져 있으면 몇 분 안에 들어가요' : 'PC와 맞췄어요');
  } catch (e) { if (e instanceof NeedLogin) { if (manual) login(); } else { st.err = e.name === 'QuotaExceededError' ? '이 폰에 저장할 자리가 없어요' : e instanceof TypeError ? '인터넷에 연결되지 않았어요' : e.message; } }
  finally { st.busy = false; draw1(); if (again) { again = false; syncSoon(); } }
}

/* ── 그리기 ── */
let toT = 0; function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toT); toT = setTimeout(() => t.classList.remove('on'), 3000); }
/** 적는 중(회의 메모 화면)이면 다시 그리지 않음 */
function draw1() { if (st.v !== 'memo' && st.v !== 'setup') draw(); }
const NEW = `<span class="new">${I.up}PC로 보낼 것</span>`;
function draw() {
  const y = scrollY; app.classList.toggle('bare', ['setup','memo','set'].includes(st.v));
  app.innerHTML = {setup:setupHTML, todo:todoHTML, notes:notesHTML, note:noteHTML, memo:memoHTML, set:setHTML}[st.v]() + (['todo','notes','note'].includes(st.v) ? `<nav class="tab"><button class="${st.v==='todo'?'on':''}" data-a="go:todo">${I.cal}할 일</button><button class="add" data-a="plus" aria-label="추가">${I.plus}</button><button class="${st.v!=='todo'?'on':''}" data-a="go:notes">${I.note}노트</button></nav>` : '');
  scrollTo(0, y);
}
const logo = '<button class="logo" data-a="go:set" aria-label="설정"><img src="icon-192.png" alt=""></button>';
function syncHTML() {
  const at = snap?.at, n = ops.length, wait = n ? `폰에서 적은 것 ${n}개를 보낼 차례예요` : '폰에서 적은 것은 모두 PC에 들어갔어요';
  if (st.bad) return `<div class="sync w"><div class="d">${I.sync}</div><div><b>연결 번호가 바뀌었어요</b>PC 설정에 보이는 새 번호를 넣어 주세요</div><button class="btn pri" data-a="recode">번호 넣기</button></div>`;
  if (!authed() && navigator.onLine) return `<div class="sync w"><div class="d">${I.sync}</div><div><b>구글에 다시 로그인해 주세요</b>${n ? wait : at ? 'PC와 맞춘 때 · ' + ago(at) : ''}</div><button class="btn pri" data-a="login">로그인</button></div>`;
  return `<div class="sync${st.err?' w':''}"><div class="d">${I.sync}</div><div><b>${st.busy ? '맞추는 중…' : at ? 'PC와 맞춘 때 · ' + ago(at) : '아직 맞추지 않았어요'}</b>${st.err ? esc(st.err) : !navigator.onLine ? '인터넷이 없어요. 적은 것은 이 폰에 있어요' : wait}</div><button class="btn" data-a="sync" ${st.busy?'disabled':''}>맞추기</button></div>`;
}
function rowHTML(v, it, day) {
  const d = dayOf(it), late = !it.done && it.kind !== 'ev' && d && (it.end || d) < today(), c = catName(v, it.cat);
  const s = [day && d ? fd(d) + (it.kind === 'due' ? ' 마감' : '') : it.kind === 'due' ? '마감' : '', it.end && it.end > it.date ? '~ ' + fs(it.end) : '', ft(it.time), it.rp ? '반복' : '', c || (day ? '' : '분류 없음')].filter(Boolean).join(' · ');
  return `<div class="row${it.done?' dn':''}">${it.kind === 'ev' ? I.cal : `<button class="ck${it.done?' on':''}" data-a="done:${esc(it.id)}" aria-label="완료">${I.chk}</button>`}<button class="b" data-a="item:${esc(it.id)}"><span class="t">${it.imp?'★ ':''}${esc(it.title)}</span><span class="s${late?' late':''}">${esc(late && !day ? fd(d) + ' · ' + s : s)}</span></button>${it.p?NEW:''}</div>`;
}
function todoHTML() {
  const v = view(), t = today(), end = addD(t, 7 - (parse(t).getDay() || 7)), by = (a,b) => dayOf(a).localeCompare(dayOf(b)) || (a.time||'99').localeCompare(b.time||'99');
  const L = v.items.filter(i => !i.done).sort(by), inT = i => { const d = dayOf(i); return d && d <= t && (i.kind !== 'ev' || (i.rp ? d : i.end || d) >= t); };
  const G = [['오늘', fd(t) + '요일', L.filter(inT), 0], ['이번 주', '', L.filter(i => dayOf(i) > t && dayOf(i) <= end), 1], ['그다음', '', L.filter(i => dayOf(i) > end), 1], ['날짜 없음', '', L.filter(i => !dayOf(i)), 0], ['끝낸 것', '최근 2주', st.dn ? v.items.filter(i => i.done).sort((a,b) => by(b,a)) : [], 1]];
  const dn = v.items.filter(i => i.done).length, cap = 80;
  return `<div class="hd">${logo}<h1>오늘 할 일</h1></div>${syncHTML()}` + (snap && snap.plan === false ? '<div class="card"><p>PC에서 ‘할 일 · 일정 보내기’를 꺼 둬서 PC 할 일은 안 보여요. 폰에서 적은 것은 PC로 가요</p></div>' : '')
    + G.map(([n, s, l, day], i) => l.length || i === 0 ? `<section class="card"><h2>${n} <span>${s || l.length}</span></h2>${l.slice(0, cap).map(x => rowHTML(v, x, day)).join('') || '<p>오늘은 적어 둔 일이 없어요</p>'}${l.length > cap ? `<p>${l.length - cap}개는 PC에서 봐 주세요</p>` : ''}</section>` : '').join('')
    + (dn ? `<button class="lnk" data-a="dn">${st.dn ? '끝낸 것 접기' : `끝낸 것 ${dn}개 보기`}</button>` : '');
}
function notesHTML() {
  const v = view();
  return `<div class="hd">${logo}<h1>노트</h1></div>${syncHTML()}<section class="card"><h2>노트 <span>${v.notes.length}</span></h2>${v.notes.map(n => `<div class="row">${I.note}<button class="b" data-a="note:${esc(n.id)}"><span class="t">${esc(n.name || '(이름 없음)')}</span><span class="s">기록 ${n.recs.length}개${n.recs[0] ? ' · 마지막 ' + fs(n.recs[0].d) : ''}</span></button>${n.recs.some(r => r.p) ? NEW : ''}</div>`).join('') || '<p>폰에서 볼 노트가 없어요. PC의 설정에서 노트를 고르거나, + 를 눌러 회의 메모를 적어 보세요</p>'}</section>`;
}
function noteHTML() {
  const v = view(), n = v.notes.find(x => x.id === st.note); if (!n) { st.v = 'notes'; return notesHTML(); }
  const F = [['all','모두'], ...Object.entries(RT).filter(([k]) => n.recs.some(r => r.t === k)), ...(n.pads.length ? [['pad','메모장']] : [])], L = n.recs.filter(r => st.nf === 'all' || r.t === st.nf);
  return `<div class="hd"><button class="ib" data-a="go:notes" aria-label="뒤로">${I.back}</button><h1>${esc(n.name || '(이름 없음)')}</h1></div><div class="pad"><div class="pl">${F.map(([k,l]) => `<button class="p${st.nf===k?' on':''}" data-a="nf:${k}">${l}</button>`).join('')}</div></div><div class="hd"></div>`
    + (st.nf === 'pad' ? n.pads.map(p => `<div class="rec memo">${esc(p.x.trim())}</div>`).join('') : L.map(r => `<button class="rec" data-a="rec:${esc(r.id)}"><span class="m"><span class="tag ${r.t}">${RT[r.t] || '협의'}</span>${r.d === today() ? '오늘' : fs(r.d)}${r.who ? ' · ' + esc(r.who) : ''}${r.p?NEW:''}</span><span class="t">${esc(r.x)}</span>${r.b ? `<span class="x">${esc(r.b.length > 160 ? r.b.slice(0,160) + '…' : r.b)}</span>` : ''}${r.n ? `<span class="f2">${I.todo}이어진 할 일 ${r.n}개</span>` : ''}</button>`).join('') || '<div class="none">아직 기록이 없어요</div>');
}

/* ── 회의 메모 (적는 중인 것은 바로바로 이 폰에 남음) ── */
let mm = db.get('draft', null);
function openMemo(edit) {
  if (edit) mm = {...edit}; else if (!mm || mm.id) { const v = view(); mm = {n:st.v === 'note' ? st.note : db.get('lastNote') || v.notes[0]?.id || '', name:'', t:'meet', who:'', x:'', fu:[]}; if (!v.notes.some(n => n.id === mm.n)) mm.n = v.notes[0]?.id || ''; }
  st.from = ['note','notes'].includes(st.v) ? st.v : 'todo'; st.v = 'memo'; draw(); scrollTo(0, 0);
}
function memoHTML() {
  const v = view(), e = !!mm.id;
  return `<div class="hd"><button class="ib" data-a="memo-x" aria-label="닫기">${I.x}</button><h1>${e ? '기록 고치기' : '회의 메모'}</h1></div><div class="pad">
  ${e ? '' : `<div><label class="lab" for="m-n">어느 노트에</label><select class="f" id="m-n">${v.notes.map(n => `<option value="${esc(n.id)}"${n.id===mm.n?' selected':''}>${esc(n.name || '(이름 없음)')}</option>`).join('')}<option value=""${mm.n?'':' selected'}>+ 새 노트</option></select></div>${mm.n ? '' : `<div><label class="lab" for="m-name">새 노트 이름</label><input class="f" id="m-name" value="${esc(mm.name)}" maxlength="80" placeholder="예: OO 설계"></div>`}`}
  <div class="pl">${Object.entries(RT).map(([k,l]) => `<button class="p${mm.t===k?' on':''}" data-a="mt:${k}">${l}</button>`).join('')}</div>
  <div><label class="lab" for="m-who">상대 (안 적어도 돼요)</label><input class="f" id="m-who" value="${esc(mm.who)}" maxlength="100"></div>
  <div><label class="lab" for="m-x">내용 (첫 줄이 제목이 돼요)</label><textarea class="f" id="m-x"${mm.cut?' disabled':''}>${esc(mm.x)}</textarea>${mm.cut ? '<p class="lab">내용이 길어서 PC에서만 고칠 수 있어요</p>' : ''}</div>
  ${e ? '' : `<div><span class="lab">이 메모에서 생긴 일</span>${mm.fu.map((f,i) => `<button class="fu" data-a="fu:${i}">${KIND[f.kind||''][1]}<span>${esc(f.title)}</span><small>${f.date ? fs(f.date) + (f.time ? ' ' + f.time : '') : '날짜 없음'}</small></button>`).join('')}<div class="two"><button class="btn" data-a="fu+:">${I.plus}할 일</button><button class="btn" data-a="fu+:ev">${I.plus}일정</button></div></div>`}
  <button class="btn pri wide" data-a="memo-ok">저장</button></div>`;
}
const memoRead = () => { if (st.v !== 'memo') return; for (const [i,k] of [['m-name','name'],['m-who','who'],['m-x','x']]) { const e = $('#'+i); if (e) mm[k] = e.value; } if (!mm.id) db.set('draft', mm); };
function memoSave() {
  memoRead(); const L = mm.x.trim().split('\n'), x = (L[0] || '').trim().slice(0, 2000), b = L.slice(1).join('\n').trim();
  if (!x) { toast('내용을 적어 주세요'); $('#m-x').focus(); return; } if ([mm.x, mm.who, mm.name, ...mm.fu?.map(f => f.title + f.memo) || []].some(secret)) { toast('주민등록번호 · 카드 번호 같은 번호는 빼고 적어 주세요'); return; }
  if (mm.id) {
    const now = {x, b, who:mm.who.trim(), t:mm.t}, set = {}, base = {}; for (const k in now) { if (mm.cut && (k === 'x' || k === 'b')) continue; if ((mm.o[k]||'') !== now[k]) { set[k] = now[k]; base[k] = mm.o[k]||''; } }
    if (Object.keys(set).length && !addOps({k:'redit', n:mm.nid, id:mm.id, set, base})) return; mm = db.get('draft', null); st.v = 'note'; draw(); return;
  }
  let n = mm.n, name = view().notes.find(i => i.id === n)?.name || ''; if (!n) { name = mm.name.trim(); if (!name) { toast('새 노트 이름을 적어 주세요'); $('#m-name').focus(); return; } n = uid('n'); }
  const r = {id:uid('r'), d:today(), t:mm.t, who:mm.who.trim(), x, b}, its = mm.fu.map(f => ({...f, id:uid('p'), note:{n, r:r.id, t:`${name} · ${RT[mm.t]}`}})); r.todo = its.map(i => i.id);
  if (!addOps(...its.map(it => ({k:'add', it})), {k:'rec', n, name, r})) return;
  db.set('lastNote', n); db.del('draft'); mm = null; st.note = n; st.nf = 'all'; st.v = 'note'; draw(); scrollTo(0, 0); toast('저장했어요. PC가 켜지면 들어가요');
}

/* ── 할 일 · 일정 등록 / 고치기 ── */
let it = null;
function openItem(x, fu) { memoRead(); it = {kind:'', title:'', date:today(), time:'', cat:'', memo:'', important:false, ...x, fu}; if (x?.id) { it.o = {title:x.title, date:x.date||'', time:x.time||'', cat:x.cat||'', memo:x.memo||'', important:!!x.imp}; it.important = !!x.imp; it.date = x.date||''; } itemDraw(); if (!x?.id && !x?.title) setTimeout(() => $('#i-t')?.focus(), 60); }
function itemDraw() {
  const v = view(), t = today(), q = [['오늘',t],['내일',addD(t,1)],...(it.kind ? [] : [['날짜 없음','']])], other = it.date && !q.some(x => x[1]===it.date), rep = !!it.rp;
  show(`<h3>${it.id ? '고치기' : 'Plan에 등록'}<button class="ib" data-a="close" aria-label="닫기">${I.x}</button></h3><div class="pad">${it.id ? '' : `<div class="pl">${Object.entries(KIND).map(([k,[l,i]]) => `<button class="p${it.kind===k?' on':''}" data-a="ik:${k}">${i}${l}</button>`).join('')}</div>`}
  <input class="f" id="i-t" value="${esc(it.title)}" maxlength="300" placeholder="무슨 일인가요?" aria-label="제목">
  ${rep ? '<p class="lab">반복하는 일이라 날짜는 PC에서 고쳐 주세요</p>' : `<div><span class="lab">날짜</span><div class="pl">${q.map(([l,d]) => `<button class="p${it.date===d?' on':''}" data-a="id:${d}">${l}</button>`).join('')}<label class="p${other?' on':''}">${I.cal}${other ? fs(it.date) : '고르기'}<input type="date" id="i-d" value="${it.date}"></label></div></div>`}
  <div class="two"><div><label class="lab" for="i-h">시간</label><input class="f" type="time" id="i-h" value="${it.time||''}"></div><div><label class="lab" for="i-c">분류</label><select class="f" id="i-c"><option value="">분류 없음</option>${v.cats.map(c => `<option value="${esc(c.id)}"${c.id===it.cat?' selected':''}>${esc(c.name)}</option>`).join('')}</select></div></div>
  <div><label class="lab" for="i-m">메모</label><textarea class="f sm" id="i-m"${it.cut?' disabled':''}>${esc(it.memo||'')}</textarea>${it.cut ? '<p class="lab">메모가 길어서 PC에서만 고칠 수 있어요</p>' : ''}</div>
  <label class="ag"><input type="checkbox" id="i-i"${it.important?' checked':''}>중요한 일</label>
  <button class="btn pri wide" data-a="item-ok">${it.id ? '저장' : '등록'}</button>${it.fu >= 0 ? '<button class="btn del wide" data-a="fu-del">이 일 빼기</button>' : ''}</div>`);
}
function itemRead() { it.title = $('#i-t').value; it.time = $('#i-h').value; it.cat = $('#i-c').value; it.memo = $('#i-m').value; it.important = $('#i-i').checked; }
function itemSave() {
  itemRead(); const now = {title:it.title.trim(), date:it.date||'', time:it.date||it.rp ? it.time||'' : '', cat:it.cat||'', memo:it.memo||'', important:it.important};
  if (!now.title) { toast('무슨 일인지 적어 주세요'); $('#i-t').focus(); return; } if (secret(now.title) || secret(now.memo)) { toast('주민등록번호 · 카드 번호 같은 번호는 빼고 적어 주세요'); return; }
  if (it.id) { const set = {}, base = {}; for (const k in now) if ((k !== 'date' || !it.rp) && (k !== 'memo' || !it.cut) && now[k] !== it.o[k]) { set[k] = now[k]; base[k] = it.o[k]; }
    if (Object.keys(set).length && !addOps({k:'edit', id:it.id, set, base, it:{...now, id:it.id, kind:it.kind||''}})) return; }
  else if (it.fu !== undefined) { const f = {...now, kind:it.kind}; if (it.fu >= 0) mm.fu[it.fu] = f; else mm.fu.push(f); db.set('draft', mm); }
  else { if (!addOps({k:'add', it:{...now, id:uid('p'), kind:now.date ? it.kind : ''}})) return; toast('등록했어요. PC가 켜지면 들어가요'); }
  close(); draw();
}
function show(h) { sheet.innerHTML = `<div class="bs" role="dialog" aria-modal="true">${h}</div>`; sheet.hidden = false; }
function close() { sheet.hidden = true; sheet.innerHTML = ''; }

/* ── 처음 연결 · 설정 ── */
function setupHTML() {
  const has = !!db.get('key') && !st.bad;
  return `<div class="hd"><span class="logo"><img src="icon-192.png" alt=""></span><h1>PC와 연결하기</h1></div><div class="pad">
  <ul><li>PC의 할 일 · 일정과 고른 노트를 폰에서 보고, 폰에서 적은 것을 PC로 보내요</li><li>내용은 암호로 잠가서 <b>내 구글 드라이브</b>에만 둬요. 만든 사람은 볼 수 없어요</li><li>이 폰에도 내용이 남아요. 폰 화면 잠금을 꼭 켜 두세요</li></ul>
  ${has ? '<p class="lab">연결 번호를 넣었어요 ✓</p>' : `<div><label class="lab" for="c-c">연결 번호 (PC 설정 › 내 자료 › 폰 연결)</label><input class="f code" id="c-c" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="0000-0000-0000-0000"></div>`}
  <label class="ag"><input type="checkbox" id="c-ag"${db.get('agree')?' checked':''}>개인정보 안내를 읽었고, 업무 내용을 내 구글 드라이브에 둬도 되는 것을 확인했어요</label>
  ${st.err ? `<p class="err">${esc(st.err)}</p>` : ''}<button class="btn pri wide" data-a="start">구글로 로그인</button><a class="lnk" href="privacy.html">개인정보 안내 보기</a>${snap ? '<button class="lnk" data-a="go:todo">나중에 하기</button>' : ''}</div>`;
}
function setHTML() {
  return `<div class="hd"><button class="ib" data-a="go:todo" aria-label="뒤로">${I.back}</button><h1>설정</h1></div>${syncHTML()}
  <section class="card"><h2>연결</h2><p>${esc(db.get('mail') || '로그인 전')} · 이 폰 이름 ${phoneName()}</p><button class="btn" data-a="recode">연결 번호 다시 넣기</button></section>
  <section class="card"><h2>이 폰에서 지우기</h2><p>폰을 바꾸거나 다른 사람에게 줄 때 눌러 주세요. 이 폰에 있는 할 일 · 노트 · 로그인 정보를 지워요. PC에 있는 것은 그대로예요</p><button class="btn del" data-a="wipe">이 폰에서 지우기</button></section><a class="lnk" href="privacy.html">개인정보 안내</a>`;
}
async function start() {
  if (!$('#c-ag').checked) { toast('안내를 읽고 체크해 주세요'); return; } db.set('agree', true);
  const i = $('#c-c'); if (i) { const c = cleanCode(i.value); if (!goodCode(c)) { toast('연결 번호 16글자를 확인해 주세요'); i.focus(); return; } await setCode(c); }
  if (authed()) { st.v = 'todo'; draw(); sync(true); } else login();
}
let wipeAsk = 0;
document.addEventListener('click', e => {
  if (e.target === sheet) { if (!it || it.id || !($('#i-t')?.value.trim())) close(); return; }   // 적던 것이 있으면 밖을 눌러도 안 닫힘
  const b = e.target.closest('[data-a]'); if (!b) return; const [a, ...r] = b.dataset.a.split(':'), p = r.join(':'), v = view();
  switch (a) {
    case 'go': st.v = p; draw(); scrollTo(0, 0); break;
    case 'sync': sync(true); break; case 'login': login(); break; case 'start': start(); break;
    case 'recode': st.bad = true; st.v = 'setup'; draw(); break;
    case 'dn': st.dn = !st.dn; draw(); break;
    case 'plus': it = null; show(`<h3>추가하기</h3><div class="pad"><button class="pick" data-a="memo">${I.note}<span>회의 메모<small>노트에 기록하고, 생긴 할 일도 같이 적어요</small></span></button>${Object.entries(KIND).map(([k,[l,i]]) => `<button class="pick" data-a="new:${k}">${i}<span>${l}</span></button>`).join('')}</div>`); break;
    case 'memo': close(); openMemo(); break; case 'new': openItem({kind:p}); break; case 'close': close(); break;
    case 'item': { const x = v.items.find(i => i.id === p); if (x) openItem(x); break; }
    case 'done': { const x = v.items.find(i => i.id === p); if (x && addOps({k:'done', id:p, v:!x.done})) { draw(); toast(x.done ? '다시 할 일로 돌렸어요' : '끝냈어요'); } break; }
    case 'note': st.note = p; st.nf = 'all'; st.v = 'note'; draw(); scrollTo(0, 0); break; case 'nf': st.nf = p; draw(); break;
    case 'rec': { const x = v.notes.find(n => n.id === st.note)?.recs.find(i => i.id === p); if (x) openMemo({id:p, nid:st.note, t:x.t, who:x.who||'', x:x.x + (x.b ? '\n' + x.b : ''), cut:x.cut, o:{x:x.x, b:x.b||'', who:x.who||'', t:x.t}}); break; }
    case 'mt': memoRead(); mm.t = p; memoRead(); draw(); break; case 'memo-x': memoRead(); if (mm.id) mm = db.get('draft', null); st.v = st.from || 'todo'; draw(); break; case 'memo-ok': memoSave(); break;
    case 'fu+': openItem({kind:p, cat:v.notes.find(n => n.id === mm.n)?.cat || ''}, -1); break; case 'fu': openItem(mm.fu[+p], +p); break; case 'fu-del': mm.fu.splice(it.fu, 1); db.set('draft', mm); close(); draw(); break;
    case 'ik': itemRead(); it.kind = p; if (p && !it.date) it.date = today(); itemDraw(); break; case 'id': itemRead(); it.date = p; itemDraw(); break; case 'item-ok': itemSave(); break;
    case 'wipe': { const n = ops.length; show(`<h3>이 폰에서 지울까요?</h3><div class="pad"><p>${n ? `<b class="err">아직 PC로 못 보낸 것 ${n}개도 함께 없어져요.</b> 먼저 맞추기를 눌러 주세요.` : '다시 쓰려면 연결 번호를 새로 넣어야 해요.'}</p><button class="btn del wide" data-a="wipe-ok">지우기</button><button class="btn wide" data-a="close">취소</button></div>`); break; }
    case 'wipe-ok': wipe(); break;
  }
});
async function wipe() { Object.keys(localStorage).filter(k => k.startsWith('ws.')).forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k); location.replace(HOME); }
document.addEventListener('input', e => { if (e.target.id?.startsWith('m-')) memoRead(); });
document.addEventListener('change', e => {
  if (e.target.id === 'i-d') { itemRead(); it.date = e.target.value; itemDraw(); }
  if (e.target.id === 'm-n') { memoRead(); mm.n = e.target.value; memoRead(); draw(); }
  if (e.target.id === 'c-c') { const c = cleanCode(e.target.value); if (c.length === 16) e.target.value = c.match(/.{4}/g).join('-'); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) close(); if (e.key === 'Enter' && e.target.id === 'i-t' && !e.isComposing) { e.preventDefault(); itemSave(); } });

/* ── 시작 ── */
(async () => {
  const c = cleanCode(takeHash()); if (goodCode(c)) await setCode(c);
  if (!db.get('key') || !db.get('was')) st.v = 'setup';
  // 전에 로그인한 적이 있으면 열 때 한 번만 조용히 다시 로그인 (안 되면 '로그인' 버튼)
  if (st.v !== 'setup' && !authed() && navigator.onLine && !sessionStorage.getItem('ws.tried') && !mm?.x) { login(true); return; }
  draw(); if (st.v !== 'setup') sync();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.storage?.persist?.();
  addEventListener('storage', e => { if (e.key === 'ws.ops' || e.key === 'ws.snap') { ops = db.get('ops', []); snap = db.get('snap', null); draw1(); } });   // 같은 화면을 두 개 열어 둔 때: 다른 쪽에서 적은 것을 덮지 않게
  addEventListener('online', () => sync()); addEventListener('offline', () => draw1());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); else memoRead(); });
  setInterval(() => { if (!document.hidden && sheet.hidden) sync(); }, 60000);
})();
