// AC Remote from anywhere, the browser's side. It finds your R1 on the internet by its
// secret code (through the free PeerJS matchmaker), connects straight to it (WebRTC,
// encrypted), and then carries AC Remote's normal requests over that link: the AC Remote
// page below doesn't know it isn't on the R1's Wi-Fi.
(() => {
  const ICE = { iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  ] };
  // ?relay forces the slow path (as if both networks blocked direct links): for testing.
  if (new URLSearchParams(location.search).has('relay')) ICE.iceTransportPolicy = 'relay';
  const g = id => document.getElementById(id);
  const clean = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  let secret = clean(decodeURIComponent(location.hash.slice(1))) || localStorage.getItem('acr1') || '';
  if (location.hash) history.replaceState(null, '', location.pathname);   // the code doesn't stay in the address bar

  // Two links to the R1: "ctl" for taps, keys and other small requests, "vid" for the
  // screen and uploads, so a tap never waits behind a picture.
  let peer = null, conn = null, vid = null, nextId = 1, started = false;
  const pend = new Map();
  const bulk = path => /^\/(stream|frame)/.test(path);
  // The screen's link carries pictures as plain bytes and everything else as text.
  const tx = (c, o) => c.serialization === 'raw' ? c.send(JSON.stringify(o)) : c.send(o);
  let vidTarget = 0;

  // fetch() for AC Remote, over the link. Answers come back as a stream, like a real fetch.
  function tunnelFetch(url, opts = {}) {
    const path = typeof url === 'string' ? url : url.url;
    return new Promise((resolve, reject) => {
      if (!conn || !conn.open) return reject(new TypeError('Not connected to the R1'));
      const via = bulk(path) && vid && vid.open ? vid : conn;
      const id = nextId++;
      let ctl;
      const body = new ReadableStream({ start(c) { ctl = c; }, cancel() { try { tx(via, { t: 'cancel', id }); } catch (e) {} pend.delete(id); } });
      const p = { resolve, reject, get ctl() { return ctl; }, body, headed: false, via };
      pend.set(id, p);
      if (opts.signal) {
        const stop = () => {
          try { tx(via, { t: 'cancel', id }); } catch (e) {}
          const e = new DOMException('Aborted', 'AbortError');
          if (!p.headed) reject(e); else { try { ctl.error(e); } catch (x) {} }
          pend.delete(id);
        };
        if (opts.signal.aborted) return stop();
        opts.signal.addEventListener('abort', stop, { once: true });
      }
      const send = b => tx(via, { t: 'req', id, path, method: opts.method || 'GET', body: b });
      if (opts.body instanceof Blob) opts.body.arrayBuffer().then(b => send(new Uint8Array(b)));
      else send(opts.body == null ? null : opts.body);
    });
  }

  // How long the link itself takes there and back (no work on the R1): acTunnel.ping().
  const pongs = new Map(); let pingN = 0;
  function onData(m) {
    if (m && m.t === 'pong') { const f = pongs.get(m.n); if (f) { pongs.delete(m.n); f(); } return; }
    const p = m && pend.get(m.id); if (!p) return;
    if (m.t === 'head') {
      p.headed = true;
      const h = new Headers({ 'content-type': m.type || '' }); if (m.frame) h.set('x-frame', m.frame);
      p.resolve(new Response(p.body, { status: m.status, headers: h }));
    } else if (m.t === 'data') { try { p.ctl.enqueue(m.c instanceof Uint8Array ? m.c : new Uint8Array(m.c)); } catch (e) {} }
    else if (m.t === 'end') { try { p.ctl.close(); } catch (e) {} pend.delete(m.id); }
    else if (m.t === 'err') { const e = new TypeError(m.msg || 'Failed'); if (!p.headed) p.reject(e); else { try { p.ctl.error(e); } catch (x) {} } pend.delete(m.id); }
  }

  function failAll(only) {
    for (const [id, p] of pend) {
      if (only && p.via !== only) continue;
      const e = new TypeError('Connection to the R1 dropped'); if (!p.headed) p.reject(e); else { try { p.ctl.error(e); } catch (x) {} }
      pend.delete(id);
    }
  }

  // The R1's sound comes as a call: compressed and timed by the browser, like a video call.
  let player = null, soundWanted = false, videoWanted = null;
  window.acTunnel = {
    ping(via) {
      const c = via === 'vid' ? vid : conn; if (!c) return Promise.resolve(-1);
      const n = ++pingN, t = performance.now();
      return new Promise(r => { pongs.set(n, () => r(Math.round(performance.now() - t))); tx(c, { t: 'ping', n }); setTimeout(() => { if (pongs.delete(n)) r(-1); }, 5000); });
    },
    // The screen as live video: onStream(stream) when it starts, onEnd() if it stops.
    video(on, onStream, onEnd) {
      videoWanted = on ? { onStream, onEnd, call: null } : null;
      try { conn && conn.send({ t: 'video', on }); } catch (e) {}
    },
    audio(on) {
      soundWanted = on;
      try { conn && conn.send({ t: 'audio', on }); } catch (e) {}
      if (!on && player) { player.pause(); player.srcObject = null; }
    },
  };
  function takeCall(call) {
    if (call.metadata && call.metadata.kind === 'video') {
      const w = videoWanted; if (!w) { call.close(); return; }
      if (w.call) { try { w.call.close(); } catch (e) {} }
      w.call = call; call.answer(); window.__acVideoCall = call;
      call.on('stream', s => {
        // Show each picture as soon as it arrives: no waiting to smooth things out.
        try { call.peerConnection.getReceivers().forEach(r => { try { r.playoutDelayHint = 0; } catch (e) {} try { r.jitterBufferTarget = 0; } catch (e) {} }); } catch (e) {}
        w.onStream(s);
      });
      call.on('close', () => { if (videoWanted === w && w.call === call) { videoWanted = null; w.onEnd && w.onEnd(); } });
      call.on('error', () => {});
      return;
    }
    call.answer();
    call.on('stream', s => {
      if (!soundWanted) { call.close(); return; }
      player = player || Object.assign(document.createElement('audio'), { autoplay: true });
      player.srcObject = s; player.play().catch(() => {});
    });
  }

  // Say whether the link is direct, or going through a relay (slower: both networks block direct links).
  async function linkKind(c) {
    try {
      const st = await c.peerConnection.getStats();
      let pair = null; st.forEach(r => { if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.selected)) pair = pair || r; });
      const rc = pair && st.get(pair.remoteCandidateId), lc = pair && st.get(pair.localCandidateId);
      const relayed = (rc && rc.candidateType === 'relay') || (lc && lc.candidateType === 'relay');
      status(relayed ? 'Connected through a relay (slower)' : 'Connected directly');
    } catch (e) { status('Connected'); }
  }

  const status = t => { const st = g('st'); if (st) st.textContent = t; };
  const err = t => { g('err').textContent = t; };

  function connect() {
    if (!secret) return;
    err(''); g('ask').textContent = 'Finding your R1…';
    if (!peer || peer.destroyed) {
      peer = new Peer({ config: ICE, debug: 1 });
      peer.on('error', e => {
        if (e.type === 'peer-unavailable') {
          g('ask').textContent = 'Type the code from AC Remote → From anywhere on your R1';
          err(started ? 'Lost the R1. Trying again…' : "Can't find that R1. Check the code, and that From anywhere is on and the R1 has internet.");
          if (started) setTimeout(connect, 4000);
        } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(e.type)) {
          err('No internet connection to the matchmaker. Trying again…');
          setTimeout(() => { try { peer.destroy(); } catch (x) {} peer = null; connect(); }, 4000);
        }
      });
      peer.on('open', () => open());
      peer.on('call', takeCall);
    } else if (peer.open) open();
  }

  // The second link, for the screen and uploads: opened once the first one is let in.
  function openVid() {
    if (!peer || peer.destroyed || !conn) return;
    const c = peer.connect('acos2-' + secret, { reliable: true, serialization: 'raw', label: 'vid' });
    c.on('data', m => {
      if (typeof m !== 'string') {                     // picture bytes, for the screen's request
        const p = pend.get(vidTarget); if (p) { try { p.ctl.enqueue(new Uint8Array(m)); } catch (e) {} }
        return;
      }
      try { m = JSON.parse(m); } catch (e) { return; }
      if (m.t === 'need') { if (!m.len) vid = c; else try { tx(c, { t: 'auth', pin }); } catch (e) {} return; }
      if (m.t === 'auth') { if (m.ok) vid = c; return; }
      if (m.t === 'head') vidTarget = m.id;
      onData(m);
      if (m.t === 'end' && m.id === vidTarget) vidTarget = 0;
    });
    c.on('close', () => { if (vid === c) { vid = null; failAll(c); } if (conn) setTimeout(openVid, 2000); });
    c.on('error', () => {});
  }

  function open() {
    const c = peer.connect('acos2-' + secret, { reliable: true, serialization: 'binary', label: 'ctl' });
    const timer = setTimeout(() => { if (!c.open) { try { c.close(); } catch (e) {} err("The R1 isn't answering. Its internet may be blocking direct links."); if (started) setTimeout(connect, 4000); } }, 20000);
    c.on('open', () => { clearTimeout(timer); conn = c; localStorage.setItem('acr1', secret); });
    c.on('data', m => {
      if (m && m.t === 'need') { pinLen = m.len; if (!m.len) begin(); else if (pin) sendPin(); else askPin(); return; }
      if (m && m.t === 'auth') {
        if (m.ok) { sessionStorage.setItem('acpin', pin); begin(); return; }
        pin = ''; sessionStorage.removeItem('acpin'); askPin();
        err(m.wait ? 'Too many wrong PINs. Try again in ' + Math.ceil(m.wait / 60) + ' min.' : "That PIN isn't right.");
        return;
      }
      onData(m);
    });
    c.on('close', () => {
      if (conn === c) {
        conn = null; failAll(); status('Reconnecting');
        if (videoWanted) { const w = videoWanted; videoWanted = null; try { w.call && w.call.close(); } catch (e) {} w.onEnd && w.onEnd(); }
        if (vid) { try { vid.close(); } catch (e) {} vid = null; }
        setTimeout(connect, 2000);
      }
    });
    c.on('error', () => {});
  }

  // After the R1 is found: its lock PIN, every time (kept only while this tab is open).
  let pinLen = 0, asking = false, pin = sessionStorage.getItem('acpin') || '';
  function askPin() {
    asking = true; g('gate').hidden = false;
    g('ask').textContent = "Found your R1. Type its PIN"; g('code').value = ''; g('code').maxLength = 8;
    g('code').setAttribute('inputmode', 'numeric'); g('code').type = 'password'; g('code').focus();
  }
  function sendPin() { try { conn.send({ t: 'auth', pin }); } catch (e) {} }
  function begin() {
    asking = false; err('');
    status('Connected'); setTimeout(() => conn && linkKind(conn), 1500);
    if (!vid) openVid();
    if (soundWanted) try { conn.send({ t: 'audio', on: true }); } catch (e) {}
    if (started) return;
    started = true;
    // AC Remote's page below asks for its usual 6-digit code; the R1 fills in the real one.
    sessionStorage.setItem('c', '000000');
    window.fetch = tunnelFetch;
    import('./remote.js?v=2412b');
  }

  g('code').value = secret;
  g('code').addEventListener('input', e => {
    if (asking) {
      const d = e.target.value.replace(/\D/g, ''); e.target.value = d;
      if (d.length >= Math.max(4, pinLen)) { pin = d; err(''); sendPin(); }
      return;
    }
    const v = clean(e.target.value); if (v.length > 12) return;
    if (v.length === 12) { secret = v; connect(); }
  });
  if (secret.length === 12) connect();
})();
