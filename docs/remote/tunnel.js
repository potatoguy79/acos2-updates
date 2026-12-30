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
  const webFetch = window.fetch.bind(window);
  function tunnelFetch(url, opts = {}) {
    const path = typeof url === 'string' ? url : (url.url || String(url));
    if (/^https?:/.test(path)) return webFetch(url, opts);      // the wider web, not the R1
    if (/^\/(tap|key)\?/.test(path) && say('q' + path)) { if (link) link.touched = performance.now(); return Promise.resolve(new Response('ok')); }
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
    if (m && m.t === 'rtc') { onRtc(m); return; }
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
  let player = null, soundWanted = false;
  window.acTunnel = {
    ping(via) {
      const c = via === 'vid' ? vid : conn; if (!c) return Promise.resolve(-1);
      const n = ++pingN, t = performance.now();
      return new Promise(r => { pongs.set(n, () => r(Math.round(performance.now() - t))); tx(c, { t: 'ping', n }); setTimeout(() => { if (pongs.delete(n)) r(-1); }, 5000); });
    },
    // The live link: onStream(stream) when it starts, onEnd(why) when it stops.
    live(on, onStream, onEnd) { stopLive('stopped here'); if (on) startLive(onStream, onEnd); },
    // A finger, live: 'd'own, 'm'ove, 'u'p, in fractions of the screen. False: no live link right now.
    touch(kind, x, y) { if (link) link.touched = performance.now(); return say(kind + ',' + x.toFixed(4) + ',' + y.toFixed(4) + ',' + Math.round(performance.now())); },
    // Resolves once the R1 has let this browser in (again).
    async ready() { while (!(conn && conn.open && let_in)) await new Promise(r => setTimeout(r, 200)); },
    // The R1's sound along with the picture, or not.
    sound(on) { liveSound = on; return say(on ? 'a1' : 'a0'); },
    get isLive() { return !!(link && link.up); },
    // How long to hold each picture back (ms) so it lines up with its sound. Sound needs a
    // small reserve to play smoothly; pictures don't wait for it. In a game that's how it
    // should be; for a video, the lips would be ahead of the words.
    // While you're touching the R1, what your finger does matters more than the sound.
    lag() { return link && link.up && performance.now() - (link.touched || -1e9) > 2500 && liveSound && link.game === false ? link.ahead || 0 : 0; },
    // Numbers on how it's going, for the ?stats line.
    async stats() {
      if (!link) return null; const o = { made: link.made, game: link.game, held: Math.round(window.acTunnel.lag()) }; const st = await link.pc.getStats();
      let sel; st.forEach(r => { if (r.type === 'transport') sel = r.selectedCandidatePairId; });
      st.forEach(r => {
        if (r.type === 'inbound-rtp' && r.kind === 'video') Object.assign(o, { fps: r.framesPerSecond || 0, frames: r.framesDecoded, bytes: r.bytesReceived, wait: r.jitterBufferDelay, out: r.jitterBufferEmittedCount, dec: r.totalDecodeTime, lost: r.packetsLost, froze: r.freezeCount, w: r.frameWidth, h: r.frameHeight });
        if (r.type === 'inbound-rtp' && r.kind === 'audio' && (r.lastPacketReceivedTimestamp || 0) >= (o.aLast || 0)) Object.assign(o, { aLast: r.lastPacketReceivedTimestamp || 0, aBytes: r.bytesReceived, aWait: r.jitterBufferDelay, aOut: r.jitterBufferEmittedCount, aHidden: r.concealedSamples, aAll: r.totalSamplesReceived });
        if (r.type === 'candidate-pair' && r.id === sel) { const a = st.get(r.localCandidateId), b = st.get(r.remoteCandidateId); o.rtt = Math.round((r.currentRoundTripTime || 0) * 1000); o.path = (a && a.candidateType) + '-' + (b && b.candidateType); o.near = !!(b && (b.candidateType === 'host' || /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|f[de])/i.test(b.address || ''))); }
      });
      return o;
    },
    audio(on) {
      soundWanted = on;
      try { conn && conn.send({ t: 'audio', on }); } catch (e) {}
      if (!on && player) { player.pause(); player.srcObject = null; }
    },
  };
  // The live link: a connection of its own, straight to AC OS2, that carries the screen, the
  // sound (in step with it) and touches. The link above only introduces the two sides.
  let let_in = false, liveSound = false;
  let link = null, linkN = Date.now() % 1e9;
  const say = t => { if (!link || !link.dc || link.dc.readyState !== 'open') return false; try { link.dc.send(t); return true; } catch (e) { return false; } };
  const door = o => { try { conn && conn.send(Object.assign({ t: 'rtc' }, o)); } catch (e) {} };
  function startLive(onStream, onEnd) {
    const n = ++linkN;
    const pc = new RTCPeerConnection({ iceServers: ICE.iceServers, iceTransportPolicy: ICE.iceTransportPolicy || 'all', bundlePolicy: 'max-bundle' });
    const l = link = { n, pc, dc: null, up: false, onEnd, early: [], set: false, stream: null };
    pc.ontrack = e => {
      // Show each picture as soon as it's here: no waiting to smooth things out.
      try { e.receiver.playoutDelayHint = 0; } catch (x) {}
      if (e.track.kind === 'video') try { e.receiver.jitterBufferTarget = 0; } catch (x) {}
      if (!l.stream) l.stream = e.streams[0];
      else if (e.streams[0] !== l.stream) { l.stream.getAudioTracks().forEach(t => { if (e.track.kind === 'audio' && t !== e.track) l.stream.removeTrack(t); }); l.stream.addTrack(e.track); }
    };
    pc.ondatachannel = e => { l.dc = e.channel; l.dc.onmessage = m => { if (m.data === 'k1') l.game = true; else if (m.data === 'k0') l.game = false; else if (m.data[0] === 'f') l.made = +m.data.slice(1); }; const go = () => { if (link === l && liveSound) say('a1'); }; if (l.dc.readyState === 'open') go(); else l.dc.onopen = go; };
    // Addresses on the same network go first. The ones as seen from the internet wait a moment,
    // and aren't used at all if the two have met by then: two devices in one room could
    // otherwise end up talking by way of the internet provider, which loses most of it.
    l.far = c => !/ typ host /.test(c + ' ');
    l.later = f => { const w = Math.max(0, (l.t0 || performance.now()) + 1500 - performance.now()); setTimeout(() => { if (link === l && !l.up) f(); }, w); };
    pc.onicecandidate = e => {
      if (!e.candidate || !e.candidate.candidate) return;
      const go = () => door({ op: 'ice', n, mid: e.candidate.sdpMid, line: e.candidate.sdpMLineIndex, c: e.candidate.candidate });
      if (l.far(e.candidate.candidate)) l.later(go); else go();
    };
    pc.onconnectionstatechange = () => {
      if (link !== l) return;
      if (pc.connectionState === 'connected' && !l.up) { l.up = true; onStream(l.stream); }
      if (pc.connectionState === 'failed') endLive(l, 'lost');
      if (pc.connectionState === 'disconnected') setTimeout(() => { if (link === l && pc.connectionState !== 'connected') endLive(l, 'lost'); }, 5000);
    };
    door({ op: 'start', n });
    measure(l); trim(l);
  }
  // How far the picture is ahead of the sound: the browser knows when, on the R1's clock, what's
  // playing right now was made. Steadied over the last few seconds.
  async function measure(l) {
    const seen = []; let was = null, energy = null, loud = 0;
    while (link === l) {
      await new Promise(r => setTimeout(r, 500));
      if (!l.up || !liveSound || l.game !== false) { seen.length = 0; l.ahead = 0; continue; }
      let v, a; try { (await l.pc.getStats()).forEach(r => { if (r.type === 'inbound-rtp') { if (r.kind === 'video') v = r; else if (!a || (r.lastPacketReceivedTimestamp || 0) >= (a.lastPacketReceivedTimestamp || 0)) a = r; } }); } catch (e) { continue; }
      if (!v || !a) continue;
      // Nothing to line up with while it's silent: menus and the camera answer right away.
      if (a.totalAudioEnergy == null || energy == null || a.totalAudioEnergy < energy || a.totalAudioEnergy - energy > 1e-7) loud = performance.now();
      energy = a.totalAudioEnergy;
      const quiet = performance.now() - loud > 4000; if (quiet) l.ahead = 0;
      let ahead = NaN;
      if (v.estimatedPlayoutTimestamp && a.estimatedPlayoutTimestamp) ahead = v.estimatedPlayoutTimestamp - a.estimatedPlayoutTimestamp;
      else if (was) ahead = (a.jitterBufferDelay - was.jitterBufferDelay) * 1000 / Math.max(1, a.jitterBufferEmittedCount - was.jitterBufferEmittedCount);
      was = a;
      if (!(ahead > -200 && ahead < 1500)) continue;          // a stall, not a measurement
      seen.push(ahead); if (seen.length > 7) seen.shift();
      const mid = [...seen].sort((x, y) => x - y)[seen.length >> 1];
      const want = Math.max(0, Math.min(1400, mid));
      if (!quiet && Math.abs(want - (l.ahead || 0)) > 25) l.ahead = want;
    }
  }
  // After a stall the browser holds on to a big reserve of sound, so it's heard late for
  // minutes. Once the link has been fine for a while, ask the R1 for a new, empty line.
  async function trim(l) {
    let was = null, calm = 0, last = 0;
    while (link === l) {
      await new Promise(r => setTimeout(r, 1000));
      if (!l.up || !liveSound) { was = null; calm = 0; continue; }
      let v, a; try { (await l.pc.getStats()).forEach(r => { if (r.type === 'inbound-rtp') { if (r.kind === 'video') v = r; else if (!a || r.jitterBufferEmittedCount && (r.lastPacketReceivedTimestamp || 0) >= (a.lastPacketReceivedTimestamp || 0)) a = r; } }); } catch (e) { continue; }
      if (!v || !a) continue;
      if (was && was.id === a.id) {
        const heard = a.jitterBufferEmittedCount - was.n, wait = (a.jitterBufferDelay - was.d) * 1000 / Math.max(1, heard);
        const fine = v.packetsLost - was.lost <= 1 && a.packetsLost - was.alost <= 1 && heard > 24000;
        calm = fine && wait > (l.game ? 250 : 700) ? calm + 1 : 0;
        if (calm >= 6 && performance.now() - last > 30000) { last = performance.now(); calm = 0; say('r'); }
      }
      was = { id: a.id, n: a.jitterBufferEmittedCount, d: a.jitterBufferDelay, lost: v.packetsLost, alost: a.packetsLost };
    }
  }
  // Safari holds the picture back to match the sound whenever both belong to one stream, even
  // in a game. So the sound gets a stream of its own; lag() lines them up when it matters.
  const apart = sdp => sdp.split(/(?=^m=)/m).map(p => !p.startsWith('m=audio') ? p
    : p.replace(/^(a=msid:|a=ssrc:\d+ msid:)(\S+)/gm, '$1$2-sound')).join('');
  async function onRtc(m) {
    const l = link; if (!l || m.n !== l.n) return;
    if (m.op === 'end') { endLive(l, m.why); return; }
    if (m.op === 'ice') {
      const c = { candidate: m.c, sdpMid: m.mid, sdpMLineIndex: m.line };
      const add = () => { if (l.set) l.pc.addIceCandidate(c).catch(() => {}); else l.early.push(c); };
      if (l.far(m.c)) l.later(add); else add();
      return;
    }
    if (m.op !== 'offer') return;
    try {
      l.t0 = l.t0 || performance.now();
      await l.pc.setRemoteDescription({ type: 'offer', sdp: apart(m.sdp).replace(/^a=candidate:(?!.* typ host ).*\r?\n/gm, '') });
      l.set = true; l.early.forEach(c => l.pc.addIceCandidate(c).catch(() => {}));
      const a = await l.pc.createAnswer();
      // Music and games, not a voice call: stereo, at a good quality.
      const op = (a.sdp.match(/a=rtpmap:(\d+) opus\/48000/i) || [])[1];
      if (op) a.sdp = a.sdp.replace(new RegExp('(a=fmtp:' + op + ' [^\\r\\n]*)'), '$1;stereo=1;sprop-stereo=1;maxaveragebitrate=128000');
      await l.pc.setLocalDescription(a);
      door({ op: 'answer', n: l.n, sdp: l.pc.localDescription.sdp.replace(/^a=candidate:(?!.* typ host ).*\r?\n/gm, '') });
    } catch (e) { console.error('live link', e); endLive(l, String(e)); }
  }
  function endLive(l, why) { if (link !== l) return; link = null; try { l.pc.close(); } catch (e) {} l.onEnd && l.onEnd(why); }
  function stopLive() { const l = link; if (!l) return; say('x'); door({ op: 'stop', n: l.n }); link = null; setTimeout(() => { try { l.pc.close(); } catch (e) {} }, 100); }
  addEventListener('pagehide', () => say('x'));

  function takeCall(call) {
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

  // The R1 may be asleep in a pocket. It looks up every 40 seconds, so this keeps asking until it does.
  let since = 0, retry = 0;
  // Something to play with meanwhile (game.js).
  const play = g('play');
  function game() {
    if (started || asking || !window.Cable) return;
    if (Cable.plugged) Cable.stop();                 // it had plugged in, and the R1 went away again
    if (Cable.on) return;
    play.hidden = false; play.className = ''; g('gate').className = 'wait'; g('code').blur();
    Cable.start(g('game'), (n, best, played, over) => { g('score').innerHTML = over ? `Tangled up at <b>${n}</b>. Tap to go again` : played ? `<b>${n}</b> charged${best ? ` &nbsp; Best <b>${Math.max(best, n)}</b>` : ''}` : (matchMedia('(pointer: coarse)').matches ? 'Swipe to play' : 'Play with the arrow keys'); });
    requestAnimationFrame(() => play.classList.add('in'));
  }
  // Where the R1 will be on AC Remote's own page, so one fades into the other.
  const spot = () => { const w = Math.min(720, innerWidth - 28), h = w * .86; return { x: innerWidth / 2, y: 48 + h / 2, s: h / 1.18 / .905 }; };
  function found(then) {
    since = 0; clearTimeout(retry); g('other').hidden = true;
    if (!window.Cable || !Cable.on || Cable.plugged) { then(); return; }
    if (Cable.plugging) return;
    play.classList.add('found'); g('gate').classList.add('bye'); dispatchEvent(new Event('resize'));
    Cable.plug(() => { g('gate').className = ''; then(); }, spot);
  }
  // AC Remote's page is up behind: let it through.
  new MutationObserver(() => { if (g('app').hidden || play.hidden) return; play.classList.add('bye'); setTimeout(() => { Cable.stop(); play.hidden = true; }, 750); }).observe(g('app'), { attributes: true, attributeFilter: ['hidden'] });
  g('other').addEventListener('click', () => { secret = ''; since = 0; clearTimeout(retry); if (window.Cable) Cable.stop(); play.hidden = true; g('gate').className = ''; g('other').hidden = true; err(''); g('code').value = ''; g('ask').textContent = 'Type the code from AC Remote → From anywhere on your R1'; g('code').focus(); });
  const again = ms => { clearTimeout(retry); retry = setTimeout(connect, ms); };
  function waiting() {
    if (!since) since = Date.now();
    const s = (Date.now() - since) / 1000;
    if (s > .8) game();
    if (s > 5 && !started) g('other').hidden = false;
    if (started) status(s < 6 ? 'Reconnecting' : 'Waking your R1…');
    if (s < 6) { g('ask').textContent = 'Finding your R1…'; err(''); return; }
    g('ask').textContent = s < 90 ? 'Waking your R1… This can take a minute' : 'Still looking for your R1…';
    err(s < 90 ? '' : 'Check the code, and that the R1 is on, has internet, and From anywhere is on.');
  }
  setInterval(() => { if (secret && since && !asking && !(conn && conn.open)) waiting(); }, 1000);

  function connect() {
    if (!secret) return;
    waiting();
    if (!peer || peer.destroyed) {
      // A name of its own making: asking the matchmaker for one uses fetch(), which by then goes
      // to the R1 (that's how it used to get stuck on "Reconnecting" for good).
      peer = new Peer('acb-' + crypto.randomUUID(), { config: ICE, debug: 1 });
      peer.on('error', e => {
        if (e.type === 'peer-unavailable') {
          again(4000);
        } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(e.type)) {
          err('No internet connection to the matchmaker. Trying again…');
          setTimeout(() => { try { peer.destroy(); } catch (x) {} peer = null; again(0); }, 4000);
        }
      });
      peer.on('open', () => open());
      peer.on('call', takeCall);
    } else if (peer.open) open();
    else if (peer.disconnected) {                    // the matchmaker went away: go back to it, then on to the R1
      try { peer.reconnect(); } catch (e) { try { peer.destroy(); } catch (x) {} peer = null; setTimeout(connect, 2000); }
    }
  }
  // A link to the R1 that's been missing for a while: whatever got stuck, start over clean.
  let gone = 0;
  setInterval(() => {
    if (!started || (conn && conn.open)) { gone = 0; return; }
    if (++gone % 15 === 0) { try { peer && peer.destroy(); } catch (e) {} peer = null; connect(); }
  }, 5000);
  // A heartbeat: a browser can believe a link is open long after the other end is gone (the R1
  // restarted, changed Wi-Fi). Three beats missed: drop it and find the R1 again.
  let missed = 0;
  setInterval(async () => {
    const c = conn; if (!c || !c.open || !let_in) { missed = 0; return; }
    if (await beat(c)) { missed = 0; return; }
    if (conn !== c || ++missed < 3) return;
    missed = 0; conn = null; let_in = false; failAll(); status('Reconnecting');
    if (vid) { try { vid.close(); } catch (e) {} vid = null; }
    try { c.close(); } catch (e) {}
    connect();
  }, 2500);
  const beat = c => new Promise(r => { const n = ++pingN; pongs.set(n, () => r(true)); try { tx(c, { t: 'ping', n }); } catch (e) {} setTimeout(() => { if (pongs.delete(n)) r(false); }, 2400); });
  addEventListener('online', () => { if (started && !(conn && conn.open)) connect(); });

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
    if (conn && conn.open) return;                   // already there
    const c = peer.connect('acos2-' + secret, { reliable: true, serialization: 'binary', label: 'ctl' });
    // Another try every 12 seconds, with this one still open: whichever the R1 answers first is it.
    again(12000);
    const timer = setTimeout(() => { if (!c.open) { try { c.close(); } catch (e) {} } }, 60000);
    c.on('open', () => { clearTimeout(timer); if (conn && conn.open) { c.close(); return; } clearTimeout(retry); since = 0; conn = c; localStorage.setItem('acr1', secret); });
    c.on('data', m => {
      if (conn !== c) return;
      if (m && m.t === 'need') { pinLen = m.len; found(() => { if (conn !== c) return; if (!m.len) begin(); else if (pin) sendPin(); else askPin(); }); return; }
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
        conn = null; let_in = false; failAll(); status('Reconnecting');
        if (vid) { try { vid.close(); } catch (e) {} vid = null; }
        again(2000);
      }
    });
    c.on('error', () => {});
  }

  // After the R1 is found: its lock PIN, every time (kept only while this tab is open).
  let pinLen = 0, asking = false, pin = sessionStorage.getItem('acpin') || '';
  function askPin() {
    asking = true; g('gate').hidden = false;
    if (Cable.on) { const b = spot(); g('gate').className = 'pin'; g('gate').style.top = Math.min(b.y + b.s * .47, innerHeight - 150) + 'px'; }
    g('ask').textContent = "Found your R1. Type its PIN"; g('code').value = ''; g('code').maxLength = 8;
    g('code').setAttribute('inputmode', 'numeric'); g('code').type = 'password'; g('code').focus();
  }
  function sendPin() { try { conn.send({ t: 'auth', pin }); } catch (e) {} }
  function begin() {
    asking = false; err(''); let_in = true; if (Cable.on) g('gate').classList.add('bye');
    status('Connected'); setTimeout(() => conn && linkKind(conn), 1500);
    if (!vid) openVid();
    if (soundWanted) try { conn.send({ t: 'audio', on: true }); } catch (e) {}
    if (started) return;
    started = true;
    // AC Remote's page below asks for its usual 6-digit code; the R1 fills in the real one.
    sessionStorage.setItem('c', '000000');
    window.fetch = tunnelFetch;
    import('./remote.js?v=2939');
  }

  g('code').value = secret;
  g('code').addEventListener('input', e => {
    if (asking) {
      const d = e.target.value.replace(/\D/g, ''); e.target.value = d;
      if (d.length >= Math.max(4, pinLen)) { pin = d; err(''); sendPin(); }
      return;
    }
    const v = clean(e.target.value); if (v.length > 12) return;
    if (v.length === 12) { secret = v; since = 0; connect(); }
  });
  if (secret.length === 12) connect();
})();
