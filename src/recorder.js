// Race recorder for Livelox. Runs from a bookmark on an open Livelox replay.
// It presses the same buttons in the player that a person would.
(() => {
  const old = document.getElementById('race-panel');
  if (old) { old.hidden = !old.hidden; return; }
  if (!/(^|\.)livelox\.com$/.test(location.hostname) || !/^\/Viewer/i.test(location.pathname)) { alert('Open your race on Livelox first, then click this bookmark again.'); return; }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const shown = e => !!e && e.getClientRects().length > 0;
  const clean = t => (t || '').replace(/\s+/g, ' ').trim();
  const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
  const until = async (f, ms, msg) => { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw new Error(msg); await wait(200); } };
  const file = name => [document.querySelector('#event-name')?.textContent, name].map(clean).filter(Boolean).join(' ').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim() || 'race';
  const runner = name => [...document.querySelectorAll('li.participant')].find(li => same(li.querySelector('.name')?.textContent, name));
  const icon = () => document.querySelector('#play-button i')?.className || '';
  const resize = () => window.dispatchEvent(new Event('resize'));
  const find = name => until(() => !shown(document.querySelector('#loading-screen')) && runner(name), 30000, `“${name}” was not found in this class. Check the class and the spelling.`);

  const store = (k, v) => { try { return v === undefined ? localStorage.getItem('race-' + k) : localStorage.setItem('race-' + k, v); } catch { return null; } };
  const save = (blob, name) => { const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 600000); };

  const pic = {
    async download(name, withRoute) {
      await find(name);
      const link = [...document.querySelectorAll('a')].find(a => /onDownloadMapImageLinkClicked/.test(a.dataset.bind || ''));
      if (!link) throw new Error('Livelox does not offer “Download map” for this race.');
      link.click();
      const box = await until(() => { const b = document.querySelector('#download-map-image-modal'); return shown(b) && b; }, 5000, 'The “Download map” window did not open.');
      await wait(600);
      const mode = await until(() => box.querySelector(`input[value=${withRoute ? 'MapCourseAndRoute' : 'MapAndCourse'}]`), 3000, 'This race has no “Map with route” download.');
      mode.click(); await wait(500);
      const pick = (text, msg) => {
        for (const s of box.querySelectorAll('select')) {
          const i = [...s.options].findIndex(o => same(o.text, text));
          if (i >= 0) { s.selectedIndex = i; s.dispatchEvent(new Event('change', { bubbles: true })); return; }
        }
        throw new Error(msg);
      };
      if (withRoute) { pick(name, `“${name}” has no route in this race.`); pick('Monochrome', 'The route style could not be set.'); }
      pick('PNG', 'PNG is not available.');
      await wait(300);
      const b = box.querySelector('.modal-footer .btn-primary');
      if (b.disabled) throw new Error('Livelox did not allow the download.');
      // Livelox opens the picture in a new window. The address is noted instead, so the picture can be fetched here.
      const open = window.open; let address;
      window.open = u => { address = u; return null; };
      try { b.click(); await until(() => address, 8000, 'Livelox did not make the picture.'); } finally { window.open = open; }
      const url = new URL(address, location.href);
      if (url.origin !== location.origin) throw new Error('The picture came from an unexpected address.');
      const r = await fetch(url);
      if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) throw new Error('Livelox did not send the picture.');
      (this.files ??= {})[withRoute ? 'route' : 'map'] = await r.blob();
      await until(() => !shown(box), 3000, '').catch(() => box.querySelector('[data-dismiss=modal]')?.click());
      await wait(500);
    },
    // The two maps differ only where the route is, so the route can be redrawn solid with a white edge.
    async combine(name) {
      const [r, c] = await Promise.all([createImageBitmap(this.files.route), createImageBitmap(this.files.map)]);
      if (r.width !== c.width || r.height !== c.height) throw new Error('The two maps have different sizes.');
      const W = c.width, H = c.height, S = 2;
      const canvas = (w, h) => { const x = document.createElement('canvas'); x.width = w; x.height = h; return x.getContext('2d', { willReadFrequently: true }); };
      const px = i => { const x = canvas(W, H); x.drawImage(i, 0, 0); return x.getImageData(0, 0, W, H).data; };
      const A = px(r), B = px(c), mask = canvas(W, H), M = mask.createImageData(W, H);
      let head = 0; // Livelox's dark bar at the top also differs, so it is skipped
      for (; head < H; head++) { let n = 0; for (let x = 0; x < W; x++) { const i = (head * W + x) * 4; if (Math.max(B[i], B[i + 1], B[i + 2]) < 90) n++; } if (n < W * .6) break; }
      let n = 0;
      for (let i = head * W * 4; i < A.length; i += 4)
        if (Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])) > 12) { M.data[i + 3] = 255; n++; }
      if (n < 50) throw new Error('No route was found on the map.');
      mask.putImageData(M, 0, 0);
      const line = (rad, color) => {
        const x = canvas(W * S, H * S);
        for (let k = 0; k < 24; k++) x.drawImage(mask.canvas, rad * Math.cos(k * Math.PI / 12), rad * Math.sin(k * Math.PI / 12), W * S, H * S);
        x.drawImage(mask.canvas, 0, 0, W * S, H * S);
        x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, W * S, H * S);
        return x.canvas;
      };
      const out = canvas(W * S, H * S); out.imageSmoothingQuality = 'high';
      out.drawImage(c, 0, 0, W * S, H * S); out.drawImage(line(5.5, '#fff'), 0, 0); out.drawImage(line(2, '#eb141e'), 0, 0);
      const blob = await new Promise(f => out.canvas.toBlob(f, 'image/png'));
      if (!blob) throw new Error('The picture is too large for this browser.');
      save(blob, file(name) + ' route.png');
      this.files = null;
      return { width: W * S, height: H * S };
    },
  };

  function hideMenus() {
    const st = document.createElement('style'); st.id = 'race-style';
    st.textContent = `#top-panel,#site-announcements,#player-toolbar,#attribution,#left-panel,#right-panel,.route-time-difference-panel{display:none!important}
      .zoom-in-button,.zoom-out-button,.player-viewer-banner,.center-panel-swipe-hint,#left-panel-swipe-detector,#right-panel-swipe-detector,[class*=site-popup]{visibility:hidden!important}
      html,body{overflow:hidden!important}html,body,#player{cursor:none!important}
      #race-credit{position:fixed;right:14px;bottom:8px;z-index:99999;font:12px system-ui;color:#222;background:#fffc;padding:2px 6px;border-radius:3px}`;
    const org = clean(document.querySelector('#event-organiser-and-country')?.textContent).split(',')[0];
    const c = document.createElement('div'); c.id = 'race-credit'; c.textContent = `Map © ${org || 'organiser'}. Source: Livelox`;
    document.head.append(st); document.body.append(c); resize();
  }
  function showMenus() {
    if (/fa-pause/.test(icon())) document.querySelector('#play-button').click();
    document.querySelector('#race-style')?.remove(); document.querySelector('#race-credit')?.remove(); resize();
  }

  // Shows a magenta box in the middle of a white page for a moment and looks for it in the recording.
  // That tells exactly where the map is, whatever toolbars the shared window or screen has.
  async function locate(v) {
    const cover = document.createElement('div');
    cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#fff';
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:20%;top:20%;width:60%;height:60%;background:#f0f';
    cover.append(box); document.body.append(cover);
    try {
      const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const t = Date.now();
      for (;;) {
        await wait(300);
        const W = x.canvas.width = v.videoWidth, H = x.canvas.height = v.videoHeight;
        if (W && H) {
          x.drawImage(v, 0, 0); const d = x.getImageData(0, 0, W, H).data;
          const cols = new Uint32Array(W), rows = new Uint32Array(H);
          for (let y = 0, i = 0; y < H; y++) for (let c = 0; c < W; c++, i += 4) if (d[i] > 190 && d[i + 1] < 110 && d[i + 2] > 190) { cols[c]++; rows[y]++; }
          const span = a => { const m = Math.max(...a) * .8; if (!m) return null; let s = 0, e = a.length - 1; while (a[s] < m) s++; while (a[e] < m) e--; return [s, e - s + 1]; };
          const X = span(cols), Y = span(rows);
          if (X && Y && X[1] > 100 && Y[1] > 100) {
            const w = X[1] / .6, h = Y[1] / .6;
            if (Math.abs(w / h / (innerWidth / innerHeight) - 1) < .03) {
              const r = { x: Math.max(0, Math.round(X[0] - w * .2)), y: Math.max(0, Math.round(Y[0] - h * .2)) };
              r.w = Math.min(W - r.x, Math.round(w)); r.h = Math.min(H - r.y, Math.round(h));
              return r;
            }
          }
        }
        if (Date.now() - t > 8000) throw new Error('This page was not visible in what you shared. Share this Safari window and try again.');
      }
    } finally { cover.remove(); }
  }

  // Writes the video to disk piece by piece where the browser allows it, so a long race does not fill the memory.
  async function sink() {
    try {
      const dir = await navigator.storage.getDirectory(), h = await dir.getFileHandle('race-recording', { create: true }), w = await h.createWritable();
      let chain = Promise.resolve(), bad;
      return { add: b => { chain = chain.then(() => w.write(b)).catch(e => { bad = e; }); }, end: async () => { await chain; if (bad) throw bad; await w.close(); return h.getFile(); } };
    } catch { const parts = []; return { add: b => parts.push(b), end: async type => new Blob(parts, { type }) }; }
  }

  let stopNow;
  async function video(name, speed) {
    // The browser only allows this straight from a click, so it comes first.
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('This browser cannot record the screen.');
    const time = clean(document.querySelector('.time-display')?.textContent);
    if (time && time !== '0:00') throw new Error('Reload the page first, so the replay starts from 0:00.');
    let stream;
    try { stream = await navigator.mediaDevices.getDisplayMedia({ audio: false, video: { frameRate: { ideal: 30 }, width: { ideal: Math.round(screen.width * devicePixelRatio) }, height: { ideal: Math.round(screen.height * devicePixelRatio) } } }); }
    catch { throw new Error('Nothing was shared, so nothing was recorded.'); }
    let lock, draw, rec, out;
    try {
      say('Getting the replay ready…');
      const li = await find(name);
      li.click(); await wait(800);
      const item = (sel, text) => [...document.querySelectorAll(sel)].find(a => same(a.textContent, text));
      item('#replay-speed-display-dropdown-container li a', speed)?.click();
      item('#player-toolbar-grid .dropdown-menu a', 'Follow selected participant')?.click();
      await wait(300);
      if (!same(document.querySelector('.replay-speed-display .hidden-xs')?.textContent, speed)) throw new Error('The replay speed could not be set.');
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream;
      // Safari can pause a video that is not on the page, so it sits there as one nearly invisible pixel.
      v.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:.01;pointer-events:none'; v.id = 'race-feed'; document.body.append(v); await v.play();
      panel.hidden = true; hideMenus(); await wait(1200);
      const r = await locate(v); await wait(700);
      const k = Math.min(1, 2160 / Math.max(r.w, r.h)), even = n => Math.floor(n / 2) * 2;
      const x = document.createElement('canvas').getContext('2d', { alpha: false });
      x.canvas.width = even(r.w * k); x.canvas.height = even(r.h * k);
      const paint = () => x.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, x.canvas.width, x.canvas.height);
      paint(); draw = setInterval(paint, 1000 / 30);
      const mime = ['video/mp4;codecs=avc1.640033', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9'].find(t => MediaRecorder.isTypeSupported(t)) || '';
      out = await sink();
      rec = new MediaRecorder(x.canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: 10e6 });
      rec.ondataavailable = e => { if (e.data.size) out.add(e.data); };
      try { lock = await navigator.wakeLock?.request('screen'); } catch {}
      rec.start(2000); await wait(300);
      document.querySelector('#play-button').click();
      let started = false;
      const why = await new Promise(done => {
        const esc = e => { if (e.key === 'Escape') { e.preventDefault(); end('You stopped it before the finish.'); } };
        const poll = setInterval(() => {
          if (/fa-pause/.test(icon())) started = true;
          else if (started && /fa-play/.test(icon())) setTimeout(() => end(''), 1000);
        }, 250);
        const end = stopNow = msg => { clearInterval(poll); document.removeEventListener('keydown', esc, true); done(msg); };
        document.addEventListener('keydown', esc, true);
        stream.getVideoTracks()[0].onended = () => end('The sharing was stopped, so it may be cut short.');
      });
      await new Promise(f => { rec.onstop = f; rec.stop(); });
      const type = (rec.mimeType || mime).split(';')[0], ext = type.includes('webm') ? 'webm' : 'mp4';
      const f = await out.end(type);
      save(f.type === type ? f : new Blob([f], { type }), `${file(name)}.${ext}`);
      return `Video saved in Downloads. ${why}`;
    } finally {
      clearInterval(draw); stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); lock?.release?.(); document.getElementById('race-feed')?.remove();
      showMenus(); panel.hidden = false;
    }
  }

  const panel = document.createElement('div'); panel.id = 'race-panel';
  panel.innerHTML = `<style>
    #race-panel{position:fixed;top:64px;right:16px;z-index:2147483000;width:250px;padding:16px;box-sizing:border-box;background:#fff;color:#1c1c1c;font:14px/1.4 system-ui;border:2px solid #a626a6;border-radius:8px;text-align:left}
    #race-panel[hidden]{display:none}
    #race-panel label{display:block;margin:0 0 12px;font-weight:600;color:inherit}
    #race-panel input,#race-panel select{display:block;width:100%;height:auto;box-sizing:border-box;margin-top:4px;padding:8px;font:inherit;font-weight:400;color:#1c1c1c;background:#fff;border:1px solid #888;border-radius:4px}
    #race-panel button{display:block;width:100%;margin-top:8px;padding:10px;font:inherit;font-weight:600;border:1px solid #a626a6;border-radius:6px;background:#a626a6;color:#fff;cursor:pointer}
    #race-panel button.b{background:#fff;color:#1c1c1c}#race-panel button.c{border:0;background:none;color:#555;font-weight:400;padding:4px}
    #race-panel button:disabled{opacity:.45}#race-panel p{margin:12px 0 0;color:inherit}</style>
    <label>Your name on Livelox<input data-k="name" autocomplete="off"></label>
    <label>Video speed<select data-k="speed"><option value="1x">1x, real time</option><option>2x</option><option>5x</option><option>10x</option><option>20x</option><option>30x</option></select></label>
    <button data-go="picture">Save picture</button><button data-go="video" class="b">Record video</button><button class="c" data-go="close">Close</button>
    <p role="status">For a video, choose this Safari window when asked, and leave it in front. Esc stops and saves.</p>`;
  document.body.append(panel);
  // Livelox has keyboard shortcuts, so typing in the panel stays in the panel.
  for (const e of ['keydown', 'keyup', 'keypress']) panel.addEventListener(e, x => x.stopPropagation());
  const field = k => panel.querySelector(`[data-k=${k}]`), say = t => { panel.querySelector('p').textContent = t; };
  field('name').value = store('name') || ''; field('speed').value = store('speed') || '1x';
  panel.addEventListener('click', async e => {
    const go = e.target.dataset?.go; if (!go) return;
    if (go === 'close') { panel.hidden = true; return; }
    const name = clean(field('name').value), speed = field('speed').value;
    if (!name) { say('Type your name as it appears on Livelox.'); return; }
    store('name', name); store('speed', speed);
    const all = panel.querySelectorAll('button'); all.forEach(b => { b.disabled = true; });
    try {
      if (go === 'video') say(await video(name, speed));
      else { say('Making the picture…'); await pic.download(name, true); await pic.download(name, false); await pic.combine(name); say('Picture saved in Downloads.'); }
    } catch (x) { say(x.message); }
    all.forEach(b => { b.disabled = false; });
  });
})();
