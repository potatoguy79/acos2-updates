// AC Remote: the R1's photos and files. Look through them here and download any of them.
// The same on the R1's Wi-Fi and from anywhere: every request goes through fetch(), which
// from anywhere is the encrypted link to the R1.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = '<path d="' + d + '"/>'; return s; };
const I = { down: 'M12 4v11M7 10.5l5 5 5-5M5 20h14', folder: 'M3 6.5h6l2 2.5h10v10H3z', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4', video: 'M4 6h11v12H4zM15 10l5-3v10l-5-3', audio: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-2.5-2.5M19 16a2.5 2.5 0 1 1-2.5-2.5', file: 'M6 3h8l4 4v14H6zM14 3v4h4' };
const size = n => n < 1000 ? n + ' B' : n < 1e6 ? Math.round(n / 1e3) + ' KB' : n < 1e9 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB' : (n / 1e9).toFixed(1) + ' GB';
const day = t => { const d = new Date(t), n = new Date(); return d.toLocaleDateString(undefined, d.getFullYear() === n.getFullYear() ? { weekday: 'long', month: 'long', day: 'numeric' } : { year: 'numeric', month: 'long', day: 'numeric' }); };
const mins = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

const CSS = `
.type{gap:8px}
#filesbtn{flex:none;height:44px;padding:0 16px;border-radius:14px;border:1px solid var(--line);background:#151514;color:var(--ink);font:inherit;font-weight:500;display:flex;align-items:center;gap:9px;cursor:pointer}
#filesbtn:hover{background:#1e1e1c}
#filesbtn svg,#fx svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
@media (max-width:520px){.type{flex-wrap:wrap}.type input{flex:1 1 100%}#filesbtn{flex:1;justify-content:center}}
#fx{position:fixed;inset:0;z-index:20;background:var(--bg);display:flex;flex-direction:column;padding-top:env(safe-area-inset-top)}
:where(#fx) button{appearance:none;border:0;background:none;color:inherit;font:inherit;cursor:pointer;padding:0;text-align:left}
#fx button:focus-visible{outline:2px solid var(--orange);outline-offset:2px}
.fxtop{display:flex;align-items:center;gap:6px;padding:12px max(16px,calc((100vw - 1100px)/2));border-bottom:1px solid var(--line)}
.fxtop .tab{padding:9px 14px;border-radius:11px;color:var(--mute);font-weight:600;font-size:17px}.fxtop .tab.on{color:var(--ink);background:#1c1c1a}
.fxtop .sp{flex:1}.fxtop .act{height:40px;padding:0 13px;border-radius:11px;font-weight:500}.fxtop .act:hover{background:#1c1c1a}
.fxtop .go{background:var(--orange);color:#160702}.fxtop .go:hover{background:#ff6a3a}.fxtop .go[disabled]{opacity:.4;cursor:default}
.fxtop .x{width:40px;height:40px;display:flex;align-items:center;justify-content:center;border-radius:11px}
.fxbody{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px max(16px,calc((100vw - 1100px)/2)) calc(90px + env(safe-area-inset-bottom))}
.fxday{font-weight:600;margin:20px 0 9px}
.fxgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:4px}
@media (min-width:700px){.fxgrid{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}}
#fx .ph{position:relative;aspect-ratio:1;background:#171716;overflow:hidden;border-radius:5px}
.ph img{width:100%;height:100%;object-fit:cover;display:block}.ph span{position:absolute;right:6px;bottom:4px;font-size:12px;font-weight:600;text-shadow:0 0 4px #000,0 0 2px #000}
.ph em{position:absolute;inset:auto 6px 5px;font-style:normal;font-size:12px;color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ph.sel::after,.fr.sel .pic::after{content:"";position:absolute;inset:0;border:4px solid var(--orange);border-radius:5px;background:rgba(255,79,23,.22)}
.fxpath{display:flex;flex-wrap:wrap;align-items:center;gap:2px;margin:14px 0 8px;color:var(--mute)}#fx .fxpath button{padding:5px 7px;border-radius:8px}#fx .fxpath button:hover{background:#1c1c1a}.fxpath button:last-child{color:var(--ink);font-weight:600}
.fr{display:flex;align-items:center;border-bottom:1px solid var(--line)}#fx .fr .main{flex:1;min-width:0;display:flex;align-items:center;gap:13px;padding:9px 0}
.pic{position:relative;flex:none;width:44px;height:44px;border-radius:5px;background:#171716;display:flex;align-items:center;justify-content:center;color:var(--mute);overflow:hidden}.pic img{width:100%;height:100%;object-fit:cover}
.fr .nm{min-width:0;flex:1}.fr .nm b{display:block;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fr .nm i{font-style:normal;color:var(--mute);font-size:13px}
#fx .fr .dl{width:46px;height:46px;display:flex;align-items:center;justify-content:center;border-radius:11px;color:var(--mute)}#fx .fr .dl:hover{background:#1c1c1a;color:var(--ink)}
.fxmsg{margin:18vh auto 0;max-width:340px;text-align:center;color:var(--mute)}.fxmsg b{display:block;color:var(--ink);font-size:19px;margin-bottom:6px;font-weight:600}
#fx .fxmsg button{margin-top:16px;padding:11px 18px;border-radius:12px;background:#1c1c1a;color:var(--ink);font-weight:500}
.fxone{position:absolute;inset:0;background:#000;display:flex;flex-direction:column;z-index:2;padding-top:env(safe-area-inset-top)}
.fxone .fxtop{border:0;padding-inline:14px}.fxone .t{min-width:0;flex:1}.fxone .t b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fxone .t i{font-style:normal;color:var(--mute);font-size:13px}
.fxone .mid{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;position:relative;padding-bottom:env(safe-area-inset-bottom)}
.fxone .mid img,.fxone .mid video{max-width:100%;max-height:100%;object-fit:contain}.fxone .mid img.small{filter:blur(6px);height:100%}
#fx .side{position:absolute;top:50%;margin-top:-28px;width:52px;height:56px;display:flex;align-items:center;justify-content:center;border-radius:14px;background:rgba(20,20,19,.72)}.side.l{left:12px}.side.r{right:12px}
.fxbar{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(18px + env(safe-area-inset-bottom));width:min(420px,calc(100% - 32px));background:#1e1e1c;border-radius:15px;padding:12px 14px;z-index:3;font-size:14px}
.fxbar p{margin:0;display:flex;gap:10px;align-items:center}.fxbar p b{flex:1;min-width:0;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#fx .fxbar button{color:var(--orange);font-weight:600}
.fxbar u{display:block;height:5px;border-radius:3px;background:#33332f;margin-top:10px;overflow:hidden}.fxbar u s{display:block;height:100%;width:0;background:var(--orange)}
`;

export function addFiles({ q, note }) {
  document.head.append(el('style', '', CSS));
  const b = el('button'); b.id = 'filesbtn'; b.append(icon(I.folder), 'Photos and files');
  document.querySelector('.type').append(b);
  let box = null, tab = 'photos', body, top, one = null, path = '', picking = false, chosen = new Map(), last = [], turn = 0;
  const away = !!window.acTunnel;                                  // from anywhere, not on the R1's Wi-Fi
  const get = (u, o) => fetch(u + (u.includes('?') ? '&' : '?') + q(), o);
  const fileUrl = (it, view) => '/files/get?path=' + encodeURIComponent(it.p) + (view ? '&view=1' : '') + '&' + q();

  // Small pictures: only the ones you can see, six at a time, and kept once fetched.
  const thumbs = new Map(), wait = []; let busy = 0;
  const eye = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { eye.unobserve(e.target); wait.push(e.target); pump(); } }), { rootMargin: '300px' });
  async function pump() {
    while (busy < 6 && wait.length) {
      const h = wait.pop(); if (!h.isConnected) continue;
      busy++;
      thumb(h.it).then(u => { if (u) { const i = el('img'); i.alt = ''; i.src = u; h.replaceChildren(i, ...[...h.children].filter(x => x.tagName === 'SPAN')); } else if (h.classList.contains('ph')) h.append(el('em', '', h.it.n)); }).finally(() => { busy--; pump(); });
    }
  }
  function thumb(it) {
    if (!thumbs.has(it.p)) thumbs.set(it.p, get('/files/thumb?' + (it.id != null ? 'id=' + it.id + '&k=' + it.k : 'path=' + encodeURIComponent(it.p)))
      .then(r => r.ok ? r.blob() : null).then(x => x && URL.createObjectURL(x)).catch(() => { thumbs.delete(it.p); return null; }));
    return thumbs.get(it.p);
  }

  function open() {
    box = el('div'); box.id = 'fx'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Photos and files');
    top = el('div', 'fxtop'); body = el('div', 'fxbody'); box.append(top, body); document.body.append(box);
    load();
  }
  function close() { turn++; shut(); box && box.remove(); box = null; picking = false; chosen.clear(); }
  function head() {
    top.replaceChildren();
    if (picking) {
      const n = chosen.size, sum = [...chosen.values()].reduce((a, i) => a + i.s, 0);
      const x = el('button', 'act', 'Cancel'); x.onclick = () => { picking = false; chosen.clear(); head(); marks(); };
      const all = el('button', 'act', 'All'); all.onclick = () => { last.forEach(i => chosen.set(i.p, i)); head(); marks(); };
      const go = el('button', 'act go', n ? 'Download ' + n + ' (' + size(sum) + ')' : 'Download'); go.disabled = !n;
      go.onclick = () => { const l = [...chosen.values()]; picking = false; chosen.clear(); head(); marks(); download(l); };
      top.append(x, all, el('div', 'sp'), go); return;
    }
    for (const [k, t] of [['photos', 'Photos'], ['files', 'Files']]) { const x = el('button', 'tab' + (tab === k ? ' on' : ''), t); x.onclick = () => { tab = k; load(); }; top.append(x); }
    const s = el('button', 'act', 'Select'); s.onclick = () => { picking = true; head(); }; if (!last.length) s.hidden = true;
    const x = el('button', 'x'); x.title = 'Close'; x.setAttribute('aria-label', 'Close'); x.append(icon(I.close)); x.onclick = close;
    top.append(el('div', 'sp'), s, x);
  }
  const marks = () => body.querySelectorAll('[data-p]').forEach(e => e.classList.toggle('sel', chosen.has(e.dataset.p)));
  function choose(it) { chosen.has(it.p) ? chosen.delete(it.p) : chosen.set(it.p, it); head(); marks(); }
  function message(t, d, again) { const m = el('div', 'fxmsg'); m.append(el('b', '', t), d || ''); if (again) { const x = el('button', '', again); x.onclick = load; m.append(el('br'), x); } body.replaceChildren(m); }

  async function load() {
    const mine = ++turn; last = []; head(); body.scrollTop = 0; message('Loading');
    let j;
    try {
      const r = await get(tab === 'photos' ? '/files/photos' : '/files/list?path=' + encodeURIComponent(path));
      if (r.status === 404 && tab === 'photos') throw 0;
      if (r.status === 404) { path = ''; return load(); }
      if (!r.ok) throw 0; j = await r.json();
    } catch (e) { if (mine === turn) message("Couldn't reach the R1", 'Check that AC Remote is still on, and that the R1 has the newest AC OS2.', 'Try again'); return; }
    if (mine !== turn || !box) return;
    if (j.need) return message('One thing to allow first', 'Your R1 is showing a page about file access. Turn it on there for AC Home, then come back here.', 'Done, show them');
    tab === 'photos' ? photos(j.items) : files(j);
    head();
  }

  function photos(items) {
    last = items; body.replaceChildren();
    if (!items.length) return message('No photos yet', 'Pictures and videos you take on the R1 show up here.');
    let d = '', grid;
    items.forEach((it, i) => {
      const n = day(it.t); if (n !== d) { d = n; body.append(el('div', 'fxday', n)); grid = el('div', 'fxgrid'); body.append(grid); }
      const h = el('button', 'ph'); h.it = it; h.dataset.p = it.p; h.setAttribute('aria-label', it.n); if (it.k === 'video') h.append(el('span', '', mins(it.len || 0)));
      h.onclick = () => picking ? choose(it) : show(items, i); grid.append(h); eye.observe(h);
    });
  }

  function files(j) {
    path = j.path; body.replaceChildren();
    const at = el('div', 'fxpath'), parts = path ? path.split('/') : [];
    ['R1', ...parts].forEach((n, i) => { if (i) at.append('/'); const x = el('button', '', n); x.onclick = () => { path = parts.slice(0, i).join('/'); load(); }; at.append(x); });
    body.append(at);
    const items = j.items.map(i => Object.assign(i, { p: (path ? path + '/' : '') + i.n })); last = items.filter(i => i.d == null);
    const seen = last.filter(i => i.k === 'image' || i.k === 'video');
    if (!items.length) { const m = el('div', 'fxmsg'); m.append(el('b', '', 'This folder is empty')); body.append(m); return; }
    items.forEach(it => {
      const row = el('div', 'fr'), main = el('button', 'main'), pic = el('span', 'pic'), nm = el('span', 'nm'), dir = it.d != null;
      pic.append(icon(dir ? I.folder : I[it.k] || I.file));
      nm.append(el('b', '', it.n), el('i', '', dir ? it.d + (it.d === 1 ? ' item' : ' items') : size(it.s) + ', ' + new Date(it.t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })));
      main.append(pic, nm); row.append(main);
      if (!dir) {
        row.dataset.p = it.p;
        const x = el('button', 'dl'); x.title = 'Download'; x.setAttribute('aria-label', 'Download ' + it.n); x.append(icon(I.down)); x.onclick = () => download([it]); row.append(x);
        if (it.k === 'image' || it.k === 'video') { pic.it = it; eye.observe(pic); }
      }
      main.onclick = () => dir ? (picking || (path = it.p, load())) : picking ? choose(it) : seen.includes(it) ? show(seen, seen.indexOf(it)) : download([it]);
      body.append(row);
    });
  }

  // One photo or video, large.
  function shut() { if (!one) return; one.stop.abort(); if (one.url) URL.revokeObjectURL(one.url); one.box.remove(); one = null; }
  function show(items, i) {
    shut(); const it = items[i], o = one = { box: el('div', 'fxone'), stop: new AbortController(), items, i };
    const bar = el('div', 'fxtop'), t = el('div', 't'), mid = el('div', 'mid');
    const x = el('button', 'x'); x.setAttribute('aria-label', 'Back'); x.append(icon(I.back)); x.onclick = shut;
    t.append(el('b', '', it.n), el('i', '', new Date(it.t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) + ', ' + size(it.s)));
    const dl = el('button', 'act go', 'Download'); dl.onclick = () => download([it]);
    bar.append(x, t, dl); o.box.append(bar, mid); box.append(o.box);
    if (i > 0) { const l = el('button', 'side l'); l.setAttribute('aria-label', 'Newer'); l.append(icon(I.back)); l.onclick = () => show(items, i - 1); o.box.append(l); }
    if (i < items.length - 1) { const r = el('button', 'side r'); r.setAttribute('aria-label', 'Older'); r.append(icon(I.next)); r.onclick = () => show(items, i + 1); o.box.append(r); }
    // The small one stands in until the real one is here.
    thumb(it).then(u => { if (u && one === o && !mid.firstChild) { const p = el('img', 'small'); p.src = u; p.alt = ''; mid.append(p); } });
    if (it.k === 'video' && !away) { const v = el('video'); v.controls = true; v.playsInline = true; v.src = fileUrl(it, true); mid.replaceChildren(v); return; }
    if (it.k === 'video' && it.s > 60e6) { mid.append(el('p', '', 'Download it to watch it')); return; }
    get('/files/get?view=1&path=' + encodeURIComponent(it.p), { signal: o.stop.signal }).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(bl => {
      if (one !== o) return; o.url = URL.createObjectURL(bl);
      const m = el(it.k === 'video' ? 'video' : 'img'); if (it.k === 'video') { m.controls = true; m.playsInline = true; } else m.alt = it.n;
      m[it.k === 'video' ? 'onloadedmetadata' : 'onload'] = () => { if (one === o) mid.replaceChildren(m); }; m.src = o.url;
    }).catch(() => {});
  }

  // Downloads. On the R1's Wi-Fi the browser fetches them itself; from anywhere they come
  // over the link, one after another, and are saved once they're whole.
  const save = (href, name) => { const a = el('a'); a.href = href; a.download = name; document.body.append(a); a.click(); a.remove(); };
  let queue = [], going = false;
  function download(list) { queue.push(...list); if (!going) run(); }
  async function run() {
    going = true; let done = 0, bad = 0, stopped = false;
    const bar = el('div', 'fxbar'), p = el('p'), name = el('b'), pc = el('span'), x = el('button', '', 'Stop'), u = el('u'), s = el('s'); u.append(s); p.append(name, pc, x); bar.append(p, u);
    let ac = new AbortController(); x.onclick = () => { stopped = true; queue = []; ac.abort(); };
    (box || document.body).append(bar);
    while (queue.length && !stopped) {
      const it = queue.shift(); name.textContent = it.n + (queue.length ? ', ' + queue.length + ' more' : ''); pc.textContent = ''; s.style.width = '0';
      if (!away) { save(fileUrl(it), it.n); done++; await new Promise(r => setTimeout(r, 700)); continue; }
      try {
        const r = await get('/files/get?path=' + encodeURIComponent(it.p), { signal: ac.signal }); if (!r.ok) throw 0;
        const rd = r.body.getReader(), parts = []; let n = 0;
        for (;;) { const { done: end, value } = await rd.read(); if (end) break; parts.push(value); n += value.length; const k = it.s ? Math.min(1, n / it.s) : 0; s.style.width = k * 100 + '%'; pc.textContent = Math.floor(k * 100) + '%'; }
        if (it.s && n < it.s) throw 0;                             // cut off: never save half a file
        const url = URL.createObjectURL(new Blob(parts, { type: r.headers.get('content-type') || '' })); save(url, it.n); setTimeout(() => URL.revokeObjectURL(url), 60000); done++;
        await new Promise(r => setTimeout(r, 300));
      } catch (e) { if (!stopped) bad++; ac = new AbortController(); }
    }
    going = false; x.remove(); u.remove(); pc.textContent = '';
    name.textContent = stopped ? 'Stopped' : bad ? "Couldn't download " + bad + (bad === 1 ? ' file' : ' files') : away ? (done === 1 ? 'Downloaded' : 'Downloaded ' + done + ' files') : 'Your browser is downloading ' + (done === 1 ? 'it' : done + ' files');
    setTimeout(() => bar.remove(), 3500);
  }

  b.onclick = open;
  addEventListener('keydown', e => {
    if (!box) return;
    if (e.key === 'Escape') { e.stopPropagation(); one ? shut() : close(); }
    else if (one && e.key === 'ArrowLeft' && one.i > 0) show(one.items, one.i - 1);
    else if (one && e.key === 'ArrowRight' && one.i < one.items.length - 1) show(one.items, one.i + 1);
  }, true);
}
