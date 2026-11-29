/* Lost Ground — mejoras v1: estabilidad, rendimiento, clima y ambiente sonoro.
   Se carga ANTES del juego. Cada módulo está aislado: si uno falla, el juego base sigue funcionando. */
(function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fin = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : d;
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  const lsDel = k => { try { localStorage.removeItem(k); } catch (e) { } };

  /* ===== 0) Guardado: se valida la partida ANTES de que el juego la lea ===== */
  (function sanitizeSave() {
    try {
      const raw = lsGet('panama_save_hd'); if (!raw) return;
      let s; try { s = JSON.parse(raw); } catch (e) { lsSet('panama_save_hd_corrupta', raw); lsDel('panama_save_hd'); return; }
      if (!s || typeof s !== 'object') { lsDel('panama_save_hd'); return; }
      const L = 97;
      s.x = clamp(fin(s.x, 12), -L, L); s.z = clamp(fin(s.z, 0), -L, L); s.yaw = fin(s.yaw, Math.PI / 2);
      const S0 = (s.S && typeof s.S === 'object') ? s.S : {};
      s.S = { hp: clamp(fin(S0.hp, 100), 1, 100), hu: clamp(fin(S0.hu, 100), 0, 100), th: clamp(fin(S0.th, 100), 0, 100) };
      const I0 = (s.inv && typeof s.inv === 'object') ? s.inv : {};
      s.inv = {}; ['wood', 'stone', 'fruit'].forEach(k => { s.inv[k] = Math.max(0, Math.floor(fin(I0[k], 0))); });
      if ('T' in s) { const tt = fin(s.T, 0.52); s.T = ((tt % 1) + 1) % 1; }
      s.taken = Array.isArray(s.taken) ? s.taken.filter(x => typeof x === 'string').slice(0, 300) : [];
      s.sh = Array.isArray(s.sh) ? s.sh.filter(q => Array.isArray(q) && q.length >= 4 && q.slice(0, 4).every(v => typeof v === 'number' && isFinite(v))).slice(0, 80) : [];
      lsSet('panama_save_hd_copia', raw);
      lsSet('panama_save_hd', JSON.stringify(s));
    } catch (e) { }
  })();

  /* ===== 1) Configuración (se guarda aparte de la partida) ===== */
  const CFG = { gfx: 'auto', fps: 60, weather: true };
  try { Object.assign(CFG, JSON.parse(lsGet('lg_cfg_v1') || '{}')); } catch (e) { }
  if (['auto', 'low', 'med', 'high'].indexOf(CFG.gfx) < 0) CFG.gfx = 'auto';
  CFG.fps = CFG.fps === 30 ? 30 : 60; CFG.weather = CFG.weather !== false;
  const saveCfg = () => lsSet('lg_cfg_v1', JSON.stringify(CFG));

  /* ===== 2) Límite de FPS (30 / 60) sin tocar el bucle del juego ===== */
  const _raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (cb) {
    const t0 = performance.now();
    return _raf(function w(t) { if (CFG.fps === 30 && performance.now() - t0 < 28) _raf(w); else cb(t); });
  };

  window.LGready = function (LG) {
    const THREE = LG.THREE, scene = LG.scene, renderer = LG.renderer, camera = LG.camera, P = LG.P, S = LG.S;
    const fails = {};
    const safe = (name, fn) => function () {
      if ((fails[name] || 0) > 5) return;
      try { return fn.apply(this, arguments); } catch (e) { fails[name] = (fails[name] || 0) + 1; try { console.error('[mejoras:' + name + ']', e); } catch (e2) { } }
    };
    function msg(text, ms) {
      try {
        let d = document.getElementById('lgMsg');
        if (!d) { d = document.createElement('div'); d.id = 'lgMsg'; d.style.cssText = 'position:fixed;top:48px;left:50%;transform:translateX(-50%);background:#000c;color:#fff;padding:8px 14px;border-radius:8px;z-index:60;font:13px system-ui;pointer-events:none;transition:opacity .3s'; document.body.appendChild(d); }
        d.textContent = text; d.style.opacity = 1; clearTimeout(d._t); d._t = setTimeout(() => { d.style.opacity = 0; }, ms || 2500);
      } catch (e) { }
    }

    /* ---- Búsqueda de piezas del juego (heurística; si no se encuentra algo, se omite) ---- */
    const F = {};
    const scan = safe('scan', () => {
      scene.traverse(o => {
        if (o.isDirectionalLight && !F.sun) F.sun = o;
        else if (o.isHemisphereLight && !F.hemi) F.hemi = o;
        else if (o.isInstancedMesh) {
          if (o.customDepthMaterial) F.fronds = o;
          else if (o.count === 2500 || o.count === 5000) F.grass = o;
          else if (o.count === 400 || o.count === 900) F.flowers = o;
        } else if (o.isPoints && o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.position.count === 500) F.stars = o;
        else if (o.isMesh && o.geometry && o.geometry.type === 'SphereGeometry' && o.geometry.parameters && o.geometry.parameters.radius === 250) F.sky = o;
        else if (o.isGroup && o.children.length === 16 && o.children[0] && o.children[0].isSprite) F.clouds = o;
      });
      [F.grass, F.flowers].forEach(m => { if (m && !m.userData.lgMax) m.userData.lgMax = m.count; });
    });
    scan();

    /* ===== 3) Gráficos: Auto / Bajo / Medio / Alto + resolución dinámica ===== */
    const PRESET = {
      low: { pr: 0.85, max: 1.0, shadow: 0, veg: 0.35, rain: 300 },
      med: { pr: 1.1, max: 1.25, shadow: 1024, veg: 0.7, rain: 700 },
      high: { pr: 1.5, max: 1.75, shadow: 2048, veg: 1, rain: 1400 }
    };
    let eff = CFG.gfx === 'auto' ? 'med' : CFG.gfx, ratio = 1, maxRatio = 1.25, rainMax = 700;
    const dpr = () => window.devicePixelRatio || 1;
    const applyGfx = safe('gfx', () => {
      const p = PRESET[eff];
      maxRatio = Math.min(dpr(), p.max); ratio = Math.min(dpr(), p.pr);
      renderer.setPixelRatio(ratio);
      const s = F.sun;
      if (s) {
        s.castShadow = p.shadow > 0;
        if (p.shadow > 0 && s.shadow.mapSize.x !== p.shadow) {
          s.shadow.mapSize.set(p.shadow, p.shadow);
          if (s.shadow.map) { s.shadow.map.dispose(); s.shadow.map = null; }
        }
      }
      [F.grass, F.flowers].forEach(m => { if (m && m.userData.lgMax) m.count = Math.max(1, Math.floor(m.userData.lgMax * p.veg)); });
      rainMax = p.rain;
    });
    applyGfx();

    let fpsNow = 0, accT = 0, accN = 0, lowStreak = 0, okStreak = 0, lastT = performance.now();
    const perf = safe('perf', running => {
      const now = performance.now(), fdt = (now - lastT) / 1000; lastT = now;
      if (fdt > 0.5 || !running) { accT = 0; accN = 0; return; }
      accT += fdt; accN++;
      if (accT < 1.5) return;
      const fps = accN / accT; accT = 0; accN = 0; fpsNow = fps;
      const tgt = CFG.fps === 30 ? 30 : 55;
      if (fps < tgt * 0.85) {
        lowStreak++; okStreak = 0;
        if (ratio > 0.62) { ratio = Math.max(0.62, ratio - 0.12); renderer.setPixelRatio(ratio); }
        else if (CFG.gfx === 'auto' && lowStreak >= 3 && eff !== 'low') { eff = eff === 'high' ? 'med' : 'low'; applyGfx(); ratio = Math.min(ratio, 0.8); renderer.setPixelRatio(ratio); lowStreak = 0; }
      } else if (fps >= tgt * 0.97) {
        okStreak++; lowStreak = 0;
        if (okStreak >= 8 && ratio < maxRatio) { ratio = Math.min(maxRatio, ratio + 0.06); renderer.setPixelRatio(ratio); okStreak = 0; }
      } else { lowStreak = 0; okStreak = 0; }
      const el = document.getElementById('lgFps'); if (el) el.textContent = 'Ahora: ' + Math.round(fps) + ' FPS · calidad ' + eff + ' · resolución ' + ratio.toFixed(2);
    });

    /* ===== 4) Clima: nubes, niebla, lluvia, tormenta con relámpagos, suelo mojado ===== */
    const TYPES = {
      clear: { rain: 0, fog: 0, dark: 0, storm: 0 },
      cloudy: { rain: 0, fog: 0.15, dark: 0.35, storm: 0 },
      fog: { rain: 0, fog: 1, dark: 0.25, storm: 0 },
      rain: { rain: 0.7, fog: 0.35, dark: 0.55, storm: 0 },
      storm: { rain: 1, fog: 0.45, dark: 0.8, storm: 1 }
    };
    const NEXT = { clear: [['clear', 2], ['cloudy', 3], ['fog', 1]], cloudy: [['clear', 2], ['cloudy', 1], ['rain', 3], ['fog', 1]], fog: [['clear', 3], ['cloudy', 2]], rain: [['cloudy', 3], ['storm', 2], ['clear', 1]], storm: [['rain', 3], ['cloudy', 2]] };
    const W = { type: 'clear', t: 45, cur: { rain: 0, fog: 0, dark: 0, storm: 0 }, wet: 0, flash: 0, bolt: 8 };
    function pickNext() {
      const opts = NEXT[W.type] || NEXT.clear; let tot = 0; opts.forEach(o => { tot += o[1]; });
      let r = Math.random() * tot; for (const o of opts) { r -= o[1]; if (r <= 0) return o[0]; }
      return opts[0][0];
    }
    function setWeather(type, dur) { if (!TYPES[type]) return; W.type = type; W.t = dur || (70 + Math.random() * 90); }
    const baseDensity = (scene.fog && scene.fog.density) || 0.016;

    // Lluvia: líneas ancladas al mundo, alrededor de la cámara
    const RN = 1400, rox = new Float32Array(RN), roy = new Float32Array(RN), roz = new Float32Array(RN), rsp = new Float32Array(RN), rpos = new Float32Array(RN * 6);
    for (let i = 0; i < RN; i++) { rox[i] = Math.random() * 1000; roz[i] = Math.random() * 1000; roy[i] = Math.random() * 1000; rsp[i] = 20 + Math.random() * 10; }
    const rgeo = new THREE.BufferGeometry();
    const rattr = new THREE.BufferAttribute(rpos, 3); rgeo.setAttribute('position', rattr);
    const rmat = new THREE.LineBasicMaterial({ color: 0xaec4d6, transparent: true, opacity: 0.3, depthWrite: false });
    const rain = new THREE.LineSegments(rgeo, rmat); rain.frustumCulled = false; rain.visible = false; scene.add(rain);
    const wrap = (v, s) => ((v % s) + s) % s - s / 2;
    function updRain(dt) {
      const r = W.cur.rain * (CFG.weather ? 1 : 0);
      if (r < 0.02) { rain.visible = false; return; }
      rain.visible = true; rmat.opacity = 0.16 + 0.3 * r;
      const n = Math.floor(rainMax * r), cx = camera.position.x, cy = camera.position.y + 2, cz = camera.position.z;
      for (let i = 0; i < n; i++) {
        roy[i] -= rsp[i] * dt;
        const X = cx + wrap(rox[i] - cx, 26), Y = cy + wrap(roy[i] - cy, 18), Z = cz + wrap(roz[i] - cz, 26), k = i * 6;
        rpos[k] = X; rpos[k + 1] = Y; rpos[k + 2] = Z; rpos[k + 3] = X + 0.12; rpos[k + 4] = Y + 0.6; rpos[k + 5] = Z + 0.04;
      }
      rgeo.setDrawRange(0, n * 2); rattr.needsUpdate = true;
    }

    // Audio del clima y música ambiental (cuando el audio del juego ya existe)
    const A = { ok: false };
    function noiseBuf(AC) { const b = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
    function audioInit() {
      const AC = LG.AC, mg = LG.mg; if (!AC || !mg || A.ok) return;
      A.nb = noiseBuf(AC);
      const src = AC.createBufferSource(); src.buffer = A.nb; src.loop = true;
      const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.4;
      A.rainG = AC.createGain(); A.rainG.gain.value = 0; src.connect(bp); bp.connect(A.rainG); A.rainG.connect(mg); src.start();
      // eco suave para la música
      A.mus = AC.createGain(); A.mus.gain.value = 1;
      const dly = AC.createDelay(1.0); dly.delayTime.value = 0.47; const fb = AC.createGain(); fb.gain.value = 0.38; const wet = AC.createGain(); wet.gain.value = 0.5;
      A.mus.connect(mg); A.mus.connect(dly); dly.connect(fb); fb.connect(dly); dly.connect(wet); wet.connect(mg);
      A.musT = 3; A.ok = true;
    }
    function thunder() {
      const AC = LG.AC, mg = LG.mg; if (!A.ok || !AC || AC.state !== 'running') return;
      const t = AC.currentTime, d = 2.5 + Math.random() * 2.5;
      const s = AC.createBufferSource(); s.buffer = A.nb; s.loop = true;
      const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(380, t); lp.frequency.exponentialRampToValueAtTime(70, t + d);
      const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.08); g.gain.exponentialRampToValueAtTime(0.35, t + d * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(lp); lp.connect(g);
      if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; g.connect(p); p.connect(mg); } else g.connect(mg);
      s.start(t); s.stop(t + d + 0.1);
    }
    function isDay() { const b = scene.background; return !b || ((b.r + b.g + b.b) / 3 > 0.35); }
    const CALM = [261.6, 293.7, 329.6, 392, 440, 523.3], DARK = [110, 130.8, 146.8, 164.8, 196, 220];
    function note() {
      const AC = LG.AC; if (!A.ok || !AC || AC.state !== 'running') return;
      const dark = !isDay() || W.cur.dark > 0.6, sc = dark ? DARK : CALM, f = sc[(Math.random() * sc.length) | 0], t = AC.currentTime;
      const o1 = AC.createOscillator(), o2 = AC.createOscillator(), lp = AC.createBiquadFilter(), g = AC.createGain();
      o1.type = 'sine'; o2.type = 'triangle'; o1.frequency.value = f; o2.frequency.value = f * (dark ? 1.0595 : 1.003);
      lp.type = 'lowpass'; lp.frequency.value = dark ? 520 : 1100;
      const pk = dark ? 0.05 : 0.04;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(pk, t + 1.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 7);
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(A.mus); o1.start(t); o2.start(t); o1.stop(t + 7.2); o2.stop(t + 7.2);
    }
    function trigger() {
      W.flash = 1; setTimeout(() => { W.flash = Math.max(W.flash, 0.8); }, 110);
      setTimeout(safe('thunder', thunder), 400 + Math.random() * 3500);
    }
    const GREY = new THREE.Color(0x6d7478), SKYG = new THREE.Color(0x70777c);
    const tickWeather = safe('clima', (dt, running) => {
      const sdt = running ? dt : 0, tg = CFG.weather ? TYPES[W.type] : TYPES.clear, c = W.cur;
      W.t -= sdt; if (W.t <= 0) setWeather(pickNext());
      const k = Math.min(1, sdt * 0.15), kr = Math.min(1, sdt * 0.25);
      c.dark += (tg.dark - c.dark) * k; c.fog += (tg.fog - c.fog) * k; c.storm += (tg.storm - c.storm) * k; c.rain += (tg.rain - c.rain) * kr;
      W.wet = clamp(W.wet + (c.rain > 0.2 ? 0.04 * c.rain : -0.012) * sdt, 0, 1);
      if (c.storm > 0.55 && CFG.weather) { W.bolt -= sdt; if (W.bolt <= 0) { trigger(); W.bolt = 5 + Math.random() * 14; } }
      W.flash *= Math.exp(-9 * dt);
      updRain(dt);
      audioInit();
      if (A.ok && LG.AC) {
        A.rainG.gain.setTargetAtTime(0.26 * c.rain * (CFG.weather ? 1 : 0), LG.AC.currentTime, 0.4);
        if (running) { A.musT -= dt; if (A.musT <= 0) { A.musT = 4 + Math.random() * 5; note(); } }
      }
    });
    const tint = (m, v) => { if (m && m.material && m.material.color) m.material.color.setScalar(v); };
    scene.onBeforeRender = safe('visual', () => {
      const c = W.cur, d = c.dark, f = W.flash;
      if (F.sun) F.sun.intensity *= (1 - 0.55 * d);
      if (F.hemi) F.hemi.intensity = F.hemi.intensity * (1 - 0.3 * d) + f * 3;
      if (scene.fog) { scene.fog.density = baseDensity + 0.035 * c.fog + 0.012 * c.rain; scene.fog.color.lerp(GREY, clamp(0.55 * d + 0.3 * c.fog, 0, 1)); }
      if (scene.background && scene.background.lerp) scene.background.lerp(GREY, clamp(0.55 * d + 0.3 * c.fog, 0, 1));
      if (F.sky && F.sky.material) F.sky.material.color.setRGB(clamp(1 - 0.5 * d + f * 0.6, 0, 2), clamp(1 - 0.47 * d + f * 0.6, 0, 2), clamp(1 - 0.42 * d + f * 0.7, 0, 2));
      if (F.clouds && F.clouds.children[0] && F.clouds.children[0].material) F.clouds.children[0].material.color.lerp(SKYG, clamp(d, 0, 1));
      if (F.stars && F.stars.material) F.stars.material.opacity *= (1 - clamp(d + c.fog * 0.5, 0, 1));
      const wt = 1 - 0.3 * W.wet, wr = 1 - 0.22 * W.wet;
      tint(LG.terrain, wt); tint(LG.rocks, wr); tint(LG.trunk, wr); tint(LG.bt, wr);
    });

    /* ===== 5) Colisión con refugios (paredes y postes) ===== */
    let shelters = [], scanN = 0;
    const isShelter = o => o.isGroup && o.children.length === 7 && o.children[0].geometry && o.children[0].geometry.type === 'BoxGeometry' && o.children[0].geometry.parameters && o.children[0].geometry.parameters.width === 3 && o.children[0].geometry.parameters.height === 0.3;
    const POSTS = [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]], R = 0.35;
    const collide = safe('refugios', () => {
      if (scanN-- <= 0) { scanN = 120; shelters = scene.children.filter(isShelter); }
      for (const g of shelters) {
        const dx = P.x - g.position.x, dz = P.z - g.position.z; if (dx * dx + dz * dz > 16) continue;
        const th = g.rotation.y, c = Math.cos(th), s = Math.sin(th); let lx = dx * c - dz * s, lz = dx * s + dz * c, moved = false;
        if (lx > -1.5 - R && lx < 1.5 + R && lz > -1.51 - R && lz < -1.39 + R) {
          const a = lx - (-1.5 - R), b = (1.5 + R) - lx, d1 = lz - (-1.51 - R), d2 = (-1.39 + R) - lz, m = Math.min(a, b, d1, d2);
          if (m === d1) lz = -1.51 - R; else if (m === d2) lz = -1.39 + R; else if (m === a) lx = -1.5 - R; else lx = 1.5 + R;
          moved = true;
        }
        for (const q of POSTS) { const ex = lx - q[0], ez = lz - q[1], dd = Math.hypot(ex, ez), rr = 0.15 + R; if (dd < rr && dd > 1e-4) { lx = q[0] + ex / dd * rr; lz = q[1] + ez / dd * rr; moved = true; } }
        if (moved) { P.x = g.position.x + lx * c + lz * s; P.z = g.position.z - lx * s + lz * c; }
      }
    });

    /* ===== 6) Estabilidad: valores inválidos, pérdida de contexto gráfico ===== */
    const guard = safe('guard', () => {
      if (!isFinite(P.x) || !isFinite(P.z)) { P.x = 12; P.z = 0; }
      if (!isFinite(P.yaw)) P.yaw = Math.PI / 2; if (!isFinite(P.pitch)) P.pitch = 0;
      ['hp', 'hu', 'th'].forEach(k => { if (!isFinite(S[k])) S[k] = 100; });
    });
    try {
      renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); msg('Se perdió el contexto gráfico. Reiniciando…', 4000); }, false);
      renderer.domElement.addEventListener('webglcontextrestored', () => { location.reload(); }, false);
    } catch (e) { }

    /* ===== 7) Panel de Ajustes: Gráficos, FPS y Clima ===== */
    const injectUI = safe('ui', () => {
      const card = document.querySelector('#set .card'), anchor = document.getElementById('sSave'); if (!card || !anchor) return;
      const box = document.createElement('div'); box.id = 'lgOpts'; box.style.cssText = 'display:grid;gap:6px';
      const row = (title, key, opts, cols) => '<div>' + title + '</div><div style="display:grid;grid-template-columns:repeat(' + cols + ',1fr);gap:6px">' +
        opts.map(o => '<button data-k="' + key + '" data-v="' + o[0] + '" style="padding:9px 2px;font-size:13px">' + o[1] + '</button>').join('') + '</div>';
      box.innerHTML = row('🎮 Gráficos', 'gfx', [['auto', 'Auto'], ['low', 'Bajo'], ['med', 'Medio'], ['high', 'Alto']], 4) +
        row('⏱ Fotogramas por segundo', 'fps', [['30', '30 FPS'], ['60', '60 FPS']], 2) +
        row('🌧 Clima (lluvia y tormentas)', 'weather', [['1', 'Activado'], ['0', 'Desactivado']], 2) + '<div id="lgFps" style="font-size:12px;opacity:.8"></div>';
      card.insertBefore(box, anchor);
      const paint = () => box.querySelectorAll('button').forEach(b => { const k = b.dataset.k, v = b.dataset.v; b.classList.toggle('on', k === 'gfx' ? CFG.gfx === v : k === 'fps' ? String(CFG.fps) === v : String(CFG.weather ? 1 : 0) === v); });
      box.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k, v = b.dataset.v;
        if (k === 'gfx') { CFG.gfx = v; eff = v === 'auto' ? 'med' : v; applyGfx(); } else if (k === 'fps') CFG.fps = v === '30' ? 30 : 60; else CFG.weather = v === '1';
        saveCfg(); paint();
      });
      paint();
    });
    injectUI();

    /* ===== Bucle ===== */
    let frame = 0;
    window.LGtick = function (dt, running) {
      guard(); perf(running); tickWeather(dt, running);
      if (running) collide();
      if ((++frame & 255) === 0 && !F.sun) { scan(); applyGfx(); }
    };
    window.LGplus = { CFG: CFG, W: W, setWeather: setWeather, msg: msg, F: F };
  };
})();
