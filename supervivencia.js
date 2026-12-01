/* Lost Ground — supervivencia v1: manzanas, carne, botella de agua, lanza y animales, animaciones y refugios evolutivos.
   Se carga después de mejoras.js. Está aislado: si algo falla, el juego base sigue funcionando. */
(function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };

  window.LGready2 = function (LG) {
    const THREE = LG.THREE, scene = LG.scene, P = LG.P, S = LG.S, inv = LG.inv, height = LG.height, WATER = LG.WATER, HALF = LG.HALF;
    const fails = {};
    const safe = (n, fn) => function () { if ((fails[n] || 0) > 5) return; try { return fn.apply(this, arguments); } catch (e) { fails[n] = (fails[n] || 0) + 1; try { console.error('[surv:' + n + ']', e); } catch (e2) { } } };
    const lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const mesh = (g, m) => new THREE.Mesh(g, m);
    const toast = m => { try { LG.toast(m); } catch (e) { } };
    const sfxG = n => { try { LG.sfx(n); } catch (e) { } };
    const $ = id => document.getElementById(id);

    /* ===== Estado propio (se reinicia con la partida: Nueva partida o muerte) ===== */
    const KEY = 'lg_plus_v1', ST = { meat: 0, bottle: 0, water: 0, taken: [], sh: [] };
    (function () {
      try {
        if (!lsGet('panama_save_hd')) return;
        const o = JSON.parse(lsGet(KEY) || '{}');
        ST.meat = Math.max(0, o.meat | 0); ST.bottle = o.bottle ? 1 : 0; ST.water = clamp(o.water | 0, 0, 3);
        ST.taken = Array.isArray(o.taken) ? o.taken.filter(Number.isInteger).slice(0, 50) : [];
        ST.sh = Array.isArray(o.sh) ? o.sh.filter(q => q && isFinite(q.x) && isFinite(q.z) && (q.t === 2 || q.t === 3)).slice(0, 80) : [];
      } catch (e) { }
    })();
    const persist = () => lsSet(KEY, JSON.stringify(ST));
    document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
    addEventListener('pagehide', persist);

    /* ===== Colisiones sólidas: arbustos, plantas de fruta y rocas ===== */
    const solids = [];
    try {
      const bm = LG.bushes.instanceMatrix.array;
      for (let i = 0; i < LG.bushes.count; i++) {
        const o = i * 16, x = bm[o + 12], z = bm[o + 14], sx = Math.hypot(bm[o], bm[o + 1], bm[o + 2]), sy = Math.hypot(bm[o + 4], bm[o + 5], bm[o + 6]);
        solids.push({ x: x, z: z, r: sx * 0.78 + 0.3, top: (bm[o + 13] - height(x, z)) + sy * 0.9 });
      }
    } catch (e) { }
    const pushOut = (x, z, r, top) => {
      if (top !== undefined && (LG.jy || 0) > top) return;
      const dx = P.x - x, dz = P.z - z, d = Math.hypot(dx, dz);
      if (d < r && d > 1e-4) { P.x = x + dx / d * r; P.z = z + dz / d * r; }
    };
    const collideSolids = safe('solidos', () => {
      for (const s of solids) { const dx = P.x - s.x; if (dx > 3 || dx < -3) continue; pushOut(s.x, s.z, s.r, s.top); }
      for (const q of LG.res) { if (q.type === 'fruit' && !q.taken) pushOut(q.x, q.z, 0.95); }
      if (LG.rockC) for (const k of LG.rockC) pushOut(k.x, k.z, k.r + 0.25, k.top);
    });

    /* ===== Objetos: botellas de agua repartidas por el mapa ===== */
    let sd = 7771; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    const botM = lam(0x58b6e8, { transparent: true, opacity: 0.75 }), capM = lam(0x2a2a2a), woodM = lam(0x6b4a2b);
    const bottles = [], bgeo = new THREE.CylinderGeometry(0.05, 0.05, 0.26, 10), cgeo = new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8);
    for (let i = 0; i < 8; i++) {
      let x = 0, z = 0, t = 0;
      do { if (i < 2) { x = 12 + (rnd() - 0.5) * 30; z = (rnd() - 0.5) * 30; } else { x = (rnd() * 2 - 1) * (HALF - 8); z = (rnd() * 2 - 1) * (HALF - 8); } } while (height(x, z) < 0.4 && ++t < 80);
      const g = new THREE.Group(); const b = mesh(bgeo, botM); b.position.y = 0.13; const c = mesh(cgeo, capM); c.position.y = 0.29; g.add(b); g.add(c);
      g.position.set(x, height(x, z), z); scene.add(g);
      const o = { i: i, x: x, z: z, g: g, taken: ST.taken.indexOf(i) >= 0 }; if (o.taken) g.visible = false; bottles.push(o);
    }
    const nearBottle = r => { let b = null, bd = r; for (const o of bottles) { if (o.taken) continue; const d = Math.hypot(o.x - P.x, o.z - P.z); if (d < bd) { bd = d; b = o; } } return b; };
    const nearWater = () => height(P.x, P.z) < WATER + 0.6;

    /* ===== Animaciones del personaje (se mezclan sobre las del juego) ===== */
    const ease = x => x * x * (3 - 2 * x), lerp = (a, b, t) => a + (b - a) * t;
    const anim = { k: null, t: 0, d: 1, prop: null }, DUR = { eat: 1.7, drink: 1.9, pick: 0.55, stab: 0.5, fill: 1.3 };
    window.LGanim = function (k, prop) { anim.k = k; anim.t = 0; anim.d = DUR[k] || 1; anim.prop = prop || null; };
    const mkProp = k => {
      const g = new THREE.Group();
      if (k === 'apple') { g.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), lam(0xd8261c))); const s = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 4), woodM); s.position.y = 0.065; g.add(s); }
      else if (k === 'meat') { g.add(mesh(new THREE.BoxGeometry(0.1, 0.07, 0.16), lam(0x9b3b3b))); const b = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 6), lam(0xeeeeee)); b.rotation.x = Math.PI / 2; b.position.z = -0.1; g.add(b); }
      else { g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10), botM)); const c = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.035, 8), capM); c.position.y = 0.115; g.add(c); }
      g.visible = false; return g;
    };
    const tp = { apple: mkProp('apple'), meat: mkProp('meat'), bottle: mkProp('bottle') }, fp = { apple: mkProp('apple'), meat: mkProp('meat'), bottle: mkProp('bottle') };
    try { for (const k in tp) { tp[k].position.set(0, -0.64, 0.06); LG.armR.add(tp[k]); LG.camera.add(fp[k]); } } catch (e) { }
    // lanza en la mano (2ª y 3ª persona)
    const spearTP = new THREE.Group();
    { const pole = mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.3, 6), lam(0x6b4a2b)); pole.position.y = 0.3; const tip = mesh(new THREE.ConeGeometry(0.04, 0.16, 5), lam(0x8a8d90)); tip.position.y = 1.03; spearTP.add(pole); spearTP.add(tip); spearTP.position.set(0.02, -0.6, 0.05); spearTP.rotation.x = -1.02; try { LG.armR.add(spearTP); } catch (e) { } }
    const sp0 = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 };
    try { const s = LG.spear; sp0.px = s.position.x; sp0.py = s.position.y; sp0.pz = s.position.z; sp0.rx = s.rotation.x; sp0.ry = s.rotation.y; sp0.rz = s.rotation.z; } catch (e) { }
    let prevJy = 0, landT = -1, landAmp = 0, spearWas = true, fpAnim = false;
    window.LGpose = safe('pose', function (now, dt) {
      const av = LG.av, tpv = av.visible, jy = LG.jy || 0, armR = LG.armR, armL = LG.armL, spear = LG.spear;
      if (prevJy > 0.15 && jy <= 0.001) { landT = 0; landAmp = clamp(prevJy / 1.2, 0.35, 1); } prevJy = jy;
      let lean = 0, dip = 0;
      if (landT >= 0) { landT += dt; const u = landT / 0.28; if (u >= 1) landT = -1; else { const e = Math.sin(Math.PI * u); dip = 0.13 * landAmp * e; lean = 0.14 * landAmp * e; armL.rotation.x -= 0.5 * e; armR.rotation.x -= 0.5 * e; } }
      armL.rotation.x += Math.sin(now * 0.0021) * 0.025; armR.rotation.x += Math.sin(now * 0.0021 + 1) * 0.025;
      for (const k in tp) { tp[k].visible = false; fp[k].visible = false; }
      let env = 0, p = 0;
      if (anim.k) { anim.t += dt; if (anim.t >= anim.d) { anim.k = null; } else { p = anim.t / anim.d; env = ease(clamp(Math.min(anim.t / 0.22, (anim.d - anim.t) / 0.22), 0, 1)); } }
      const k = anim.k, pr = anim.prop;
      if (k && tpv) {
        if (k === 'eat' || k === 'drink' || k === 'fill') {
          const target = k === 'drink' ? 2.5 : k === 'eat' ? 2.25 : 1.0, wob = k === 'eat' && p > 0.4 ? Math.sin(anim.t * 15) * 0.07 : 0;
          armR.rotation.x = lerp(armR.rotation.x, target + wob, env); armR.rotation.z = lerp(armR.rotation.z, k === 'fill' ? 0 : -0.3, env);
          lean += (k === 'fill' ? 0.3 : k === 'drink' ? -0.1 : 0.06) * env; dip += (k === 'fill' ? 0.08 : 0) * env;
          if (pr && tp[pr]) tp[pr].visible = true;
        } else if (k === 'pick') { armR.rotation.x = lerp(armR.rotation.x, 1.2, env); armL.rotation.x = lerp(armL.rotation.x, 0.8, env); lean += 0.32 * env; dip += 0.05 * env; }
        else if (k === 'stab') {
          const x = p < 0.3 ? lerp(0, -0.7, ease(p / 0.3)) : p < 0.55 ? lerp(-0.7, 1.7, ease((p - 0.3) / 0.25)) : lerp(1.7, 0, ease((p - 0.55) / 0.45));
          const e2 = clamp(Math.min(anim.t / 0.08, (anim.d - anim.t) / 0.12), 0, 1);
          armR.rotation.x = lerp(armR.rotation.x, x, e2); lean += (p > 0.3 && p < 0.7 ? 0.2 : 0.05) * e2;
        }
      }
      av.rotation.x = lean; av.position.y -= dip;
      let fa = false;
      if (k && !tpv) {
        if (k === 'eat' || k === 'drink' || k === 'fill') {
          fa = true; const o = pr && fp[pr]; if (o) {
            o.visible = true; const e = env;
            o.position.set(lerp(0.30, 0.04, e), lerp(-0.5, -0.14, e), lerp(-0.55, -0.3, e)); o.rotation.set(0, 0, k === 'drink' && e > 0.5 ? -1.2 * (e - 0.5) * 2 : 0);
            const bite = k === 'eat' ? 1 - 0.55 * ease(clamp((p - 0.45) / 0.4, 0, 1)) : 1; o.scale.set(bite, bite, bite);
          }
        } else if (k === 'stab') {
          const x = p < 0.3 ? 0 : p < 0.55 ? ease((p - 0.3) / 0.25) : 1 - ease((p - 0.55) / 0.45);
          spear.position.set(sp0.px, sp0.py + 0.1 * x, sp0.pz - 0.6 * x); spear.rotation.set(sp0.rx - 0.45 * x, sp0.ry, sp0.rz); fa = true;
        }
      }
      if (fa && spear && (k === 'eat' || k === 'drink' || k === 'fill')) { if (!fpAnim) { spearWas = spear.visible; fpAnim = true; } spear.visible = false; }
      else if (fpAnim) { spear.visible = spearWas; fpAnim = false; }
      if (!k) { spear.position.set(sp0.px, sp0.py, sp0.pz); spear.rotation.set(sp0.rx, sp0.ry, sp0.rz); }
      spearTP.visible = tpv && !LG.flashOn && !(k === 'eat' || k === 'drink' || k === 'fill');
    });

    /* ===== Sonido espacial de animales ===== */
    const setPos = (n, x, y, z) => { if (n.positionX) { n.positionX.value = x; n.positionY.value = y; n.positionZ.value = z; } else if (n.setPosition) n.setPosition(x, y, z); };
    const snd = safe('snd', (kind, x, z) => {
      const AC = LG.AC, mg = LG.mg; if (!AC || !mg || AC.state !== 'running') return;
      const t = AC.currentTime, pn = AC.createPanner ? AC.createPanner() : null;
      if (pn) { pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = 2; pn.rolloffFactor = 1.2; setPos(pn, x, height(x, z) + 0.5, z); pn.connect(mg); }
      const out = pn || mg, o = AC.createOscillator(), g = AC.createGain(); let d = 0.2, v = 0.12;
      if (kind === 'rabbit') { o.type = 'sine'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.18); }
      else if (kind === 'deer') { o.type = 'triangle'; o.frequency.setValueAtTime(340, t); o.frequency.exponentialRampToValueAtTime(220, t + 0.45); d = 0.45; }
      else if (kind === 'boar') { o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.4); d = 0.4; v = 0.09; }
      else { o.type = 'square'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.12); d = 0.12; v = 0.1; }
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.05);
    });

    /* ===== Animales ===== */
    const SP = {
      rabbit: { n: 'conejo', hp: 1, w: 2.0, run: 6.8, fl: 12, meat: 1, cnt: 8 },
      deer: { n: 'venado', hp: 3, w: 1.5, run: 8.2, fl: 17, meat: 3, cnt: 5 },
      boar: { n: 'jabalí', hp: 4, w: 1.3, run: 5.6, fl: 7, meat: 2, cnt: 3, aggr: true }
    };
    const C = { tan: lam(0xb79a6e), brown: lam(0x6f4e2f), dark: lam(0x4a3a2c), pink: lam(0xc98f86), white: lam(0xeeeeee) };
    function buildAnimal(k) {
      const g = new THREE.Group(), legs = []; let head = null;
      const add = (geo, m, x, y, z, par) => { const o = mesh(geo, m); o.position.set(x, y, z); (par || g).add(o); return o; };
      const leg = (x, y, z, len, w, m) => { const p = new THREE.Group(); p.position.set(x, y, z); add(new THREE.BoxGeometry(w, len, w), m, 0, -len / 2, 0, p); g.add(p); legs.push(p); };
      if (k === 'rabbit') {
        add(new THREE.SphereGeometry(0.2, 10, 8), C.tan, 0, 0.22, 0).scale.set(1, 0.85, 1.5);
        head = new THREE.Group(); head.position.set(0, 0.34, -0.3); g.add(head);
        add(new THREE.SphereGeometry(0.12, 8, 6), C.tan, 0, 0, 0, head); add(new THREE.BoxGeometry(0.1, 0.2, 0.03), C.brown, 0, 0.16, 0.04, head);
        add(new THREE.SphereGeometry(0.05, 6, 5), C.white, 0, 0.26, 0.3);
      } else if (k === 'deer') {
        add(new THREE.BoxGeometry(0.42, 0.4, 1.0), C.tan, 0, 0.95, 0);
        add(new THREE.BoxGeometry(0.14, 0.5, 0.14), C.tan, 0, 1.25, -0.5).rotation.x = 0.5;
        head = new THREE.Group(); head.position.set(0, 1.45, -0.7); g.add(head);
        add(new THREE.BoxGeometry(0.16, 0.18, 0.34), C.tan, 0, 0, -0.08, head); add(new THREE.BoxGeometry(0.05, 0.05, 0.05), C.dark, 0, -0.02, -0.26, head);
        [[-0.15, -0.38], [0.15, -0.38], [-0.15, 0.38], [0.15, 0.38]].forEach(q => leg(q[0], 0.75, q[1], 0.75, 0.08, C.brown));
      } else {
        add(new THREE.BoxGeometry(0.55, 0.5, 1.0), C.dark, 0, 0.62, 0);
        head = new THREE.Group(); head.position.set(0, 0.62, -0.62); g.add(head);
        add(new THREE.BoxGeometry(0.38, 0.36, 0.45), C.dark, 0, 0, -0.1, head); add(new THREE.BoxGeometry(0.18, 0.16, 0.2), C.pink, 0, -0.08, -0.4, head);
        [[-0.2, -0.35], [0.2, -0.35], [-0.2, 0.35], [0.2, 0.35]].forEach(q => leg(q[0], 0.4, q[1], 0.4, 0.1, C.brown));
      }
      return { g: g, legs: legs, head: head };
    }
    const animals = [];
    function spawnPos() { for (let i = 0; i < 80; i++) { const x = (Math.random() * 2 - 1) * (HALF - 8), z = (Math.random() * 2 - 1) * (HALF - 8); if (height(x, z) > 0.5 && Math.hypot(x - P.x, z - P.z) > 22) return [x, z]; } return [35, 35]; }
    function addAnimal(k) {
      const b = buildAnimal(k), p = spawnPos();
      const a = { k: k, hp: SP[k].hp, x: p[0], z: p[1], h: Math.random() * 6.28, st: 'idle', tm: 1 + Math.random() * 3, cd: 0, ph: Math.random() * 6, g: b.g, legs: b.legs, head: b.head, hurt: false, dt: 0, fleeT: 0, tx: p[0], tz: p[1], rs: 0 };
      b.g.position.set(a.x, height(a.x, a.z), a.z); scene.add(b.g); animals.push(a);
    }
    for (const k in SP) for (let i = 0; i < SP[k].cnt; i++) addAnimal(k);
    function respawn(a) { const p = spawnPos(); a.x = p[0]; a.z = p[1]; a.hp = SP[a.k].hp; a.hurt = false; a.st = 'idle'; a.tm = 2; a.g.rotation.z = 0; a.g.visible = true; }
    const wrapA = x => { while (x > Math.PI) x -= 6.2832; while (x < -Math.PI) x += 6.2832; return x; };
    function move(a, dt, speed) {
      let nx = a.x - Math.sin(a.h) * speed * dt, nz = a.z - Math.cos(a.h) * speed * dt;
      if (Math.abs(nx) > HALF - 5 || Math.abs(nz) > HALF - 5 || height(nx, nz) < WATER + 0.35) { a.h += 1.6 + Math.random(); return false; }
      for (const t of LG.trees) { const ex = nx - t.x, ez = nz - t.z, rr = (t.r || 0.7) + 0.3; if (ex * ex + ez * ez < rr * rr) { const d = Math.hypot(ex, ez) || 1; nx = t.x + ex / d * rr; nz = t.z + ez / d * rr; } }
      if (LG.rockC) for (const k of LG.rockC) { const ex = nx - k.x, ez = nz - k.z, rr = k.r + 0.3; if (ex * ex + ez * ez < rr * rr) { const d = Math.hypot(ex, ez) || 1; nx = k.x + ex / d * rr; nz = k.z + ez / d * rr; } }
      a.x = nx; a.z = nz; return true;
    }
    let curTier = 0, pvx = P.x, pvz = P.z, pv = 0;
    const stepAnimal = (a, dt, t) => {
      const sp = SP[a.k], dx = P.x - a.x, dz = P.z - a.z, d = Math.hypot(dx, dz);
      if (a.st === 'gone') { a.rs -= dt; if (a.rs <= 0) respawn(a); return; }
      if (a.st === 'dead') { a.dt += dt; const u = Math.min(1, a.dt / 0.5); a.g.rotation.z = u * 1.5; if (a.dt > 70) { a.g.visible = false; a.st = 'gone'; a.rs = 90; } return; }
      if (d > 85) { a.g.visible = false; return; } a.g.visible = d < 75; if (d > 62) return;
      a.cd -= dt; a.tm -= dt;
      const noisy = pv > 5 ? 1.3 : 1, prot = curTier >= 2;
      if (a.hurt && sp.aggr && d < 16 && !prot) { if (a.st !== 'charge') snd('boar', a.x, a.z); a.st = 'charge'; }
      else if (a.st === 'charge' && (prot || d > 22)) { a.st = 'flee'; a.fleeT = 3; }
      else if (a.st !== 'charge' && d < sp.fl * noisy) { if (a.st !== 'flee') snd(a.k, a.x, a.z); a.st = 'flee'; a.fleeT = 2.5; }
      else if (a.st === 'flee') { a.fleeT -= dt; if (a.fleeT <= 0) { a.st = 'idle'; a.tm = 2 + Math.random() * 3; } }
      let speed = 0, th = a.h;
      if (a.st === 'flee') { th = Math.atan2(dx, dz) + (Math.sin(t * 1.3 + a.ph) * 0.5); speed = sp.run; }
      else if (a.st === 'charge') {
        th = Math.atan2(-dx, -dz); speed = sp.run;
        if (d < 1.5 && a.cd <= 0) { a.cd = 1.3; S.hp -= 9; const nx = -dx / (d || 1), nz = -dz / (d || 1); P.x += nx * 0.7; P.z += nz * 0.7; toast('¡El jabalí te embistió!'); snd('hit', P.x, P.z); }
        if (d < 1.2) speed = 0;
      } else if (a.st === 'idle') { if (a.tm <= 0) { a.st = 'walk'; a.tm = 3 + Math.random() * 4; const ang = Math.random() * 6.28; a.tx = a.x + Math.cos(ang) * (6 + Math.random() * 8); a.tz = a.z + Math.sin(ang) * (6 + Math.random() * 8); } }
      else if (a.st === 'walk') { th = Math.atan2(a.x - a.tx, a.z - a.tz); speed = sp.w; if (a.tm <= 0 || Math.hypot(a.tx - a.x, a.tz - a.z) < 1) { a.st = 'idle'; a.tm = 2 + Math.random() * 4; } }
      if (speed > 0) { a.h += wrapA((a.st === 'flee' || a.st === 'charge' || a.st === 'walk' ? th : a.h) - a.h) * Math.min(1, dt * 6); move(a, dt, speed); }
      const mvg = speed > 0; a.ph += dt * (mvg ? speed * 1.6 : 0);
      const hop = a.k === 'rabbit' && mvg ? Math.abs(Math.sin(a.ph * 1.6)) * 0.22 : 0;
      a.g.position.set(a.x, height(a.x, a.z) + hop, a.z); a.g.rotation.y = a.h;
      for (let i = 0; i < a.legs.length; i++) a.legs[i].rotation.x = mvg ? Math.sin(a.ph + (i % 2 ? 0 : Math.PI) + (i > 1 ? 1.2 : 0)) * 0.8 : 0;
      if (a.head) a.head.rotation.x = a.st === 'idle' && a.k !== 'rabbit' ? 0.5 + Math.sin(t * 2 + a.ph) * 0.08 : a.st === 'charge' ? 0.25 : 0;
    };

    /* ===== Combate con lanza y acciones del botón Usar ===== */
    const stepSafe = safe('animal', stepAnimal);
    let atkCD = 0;
    const fwdX = () => -Math.sin(P.yaw), fwdZ = () => -Math.cos(P.yaw);
    function target(range, dead) {
      let best = null, bd = range; const fx = fwdX(), fz = fwdZ();
      for (const a of animals) {
        if (dead ? a.st !== 'dead' : (a.st === 'dead' || a.st === 'gone')) continue;
        const dx = a.x - P.x, dz = a.z - P.z, d = Math.hypot(dx, dz); if (d > bd) continue;
        if (!dead && (dx * fx + dz * fz) / (d || 1) < 0.35 && d > 1.3) continue; bd = d; best = a;
      }
      return best;
    }
    function hit(a) {
      if (a.st === 'dead' || a.st === 'gone') return;
      const dx = a.x - P.x, dz = a.z - P.z, d = Math.hypot(dx, dz); if (d > 3.6) return;
      const sneak = a.st === 'idle' || a.st === 'walk'; a.hp -= sneak ? 2 : 1; a.hurt = true;
      a.x += dx / (d || 1) * 0.4; a.z += dz / (d || 1) * 0.4; snd('hit', a.x, a.z);
      if (a.hp <= 0) { a.st = 'dead'; a.dt = 0; snd(a.k, a.x, a.z); toast('Cazaste un ' + SP[a.k].n + '. Usa ✋ para recoger la carne'); }
      else { a.st = SP[a.k].aggr ? 'charge' : 'flee'; a.fleeT = 3; snd(a.k, a.x, a.z); }
    }
    function loot(a) {
      const m = SP[a.k].meat; ST.meat += m; a.st = 'gone'; a.rs = 120; a.g.visible = false;
      toast('+' + m + ' carne'); sfxG('pick'); window.LGanim('pick'); LG.updInv(); persist();
    }
    window.LGact = safe('act', function () {
      if (!LG.running) return false;
      const dd = target(2.4, true); if (dd) { loot(dd); return true; }
      const a = target(3.0, false);
      if (a) { if (atkCD > 0) return true; atkCD = 0.55; window.LGanim('stab'); setTimeout(() => { try { hit(a); } catch (e) { } }, 240); return true; }
      const b = nearBottle(2.3);
      if (b && !ST.bottle) { ST.bottle = 1; ST.water = 0; b.taken = true; b.g.visible = false; ST.taken.push(b.i); toast('+1 botella (vacía). Llénala en el río'); sfxG('pick'); window.LGanim('pick'); LG.updInv(); persist(); return true; }
      if (nearWater() && ST.bottle && ST.water < 3) { ST.water = 3; window.LGanim('fill', 'bottle'); sfxG('drink'); toast('Llenaste la botella'); LG.updInv(); persist(); return true; }
      return false;
    });
    function eatMeat() {
      if (!LG.running) return; if (ST.meat < 1) return toast('No tienes carne');
      ST.meat--; S.hu = Math.min(100, S.hu + 28); window.LGanim('eat', 'meat'); sfxG('eat'); toast('Comiste carne'); LG.updInv(); persist();
    }
    function drinkBottle() {
      if (!LG.running) return; if (!ST.bottle) return toast('No tienes botella'); if (ST.water < 1) return toast('La botella está vacía');
      ST.water--; S.th = Math.min(100, S.th + 35); window.LGanim('drink', 'bottle'); sfxG('drink'); toast('Bebiste de la botella'); LG.updInv(); persist();
    }

    /* ===== Inventario: carne, botella y lanza (se añade debajo de lo del juego) ===== */
    let invBound = false;
    window.LGinv = safe('inv', function (el) {
      const bot = ST.bottle ? (ST.water > 0 ? 'Botella (' + ST.water + '/3 de agua)' : 'Botella vacía') : 'sin botella';
      const g = nearestSh(5.2), shTxt = g ? 'Refugio cercano: Nv ' + (g.userData.tier || 1) : '';
      const ex = document.createElement('div'); ex.style.cssText = 'margin-top:6px';
      ex.innerHTML = 'Carne: ' + ST.meat + '<br>' + bot + '<br>Lanza: equipada' + (shTxt ? '<br><span style="font-size:11px;opacity:.8">' + shTxt + '</span>' : '') +
        '<button data-lg="meat">Comer carne</button><button data-lg="drink">Beber de la botella</button>';
      el.appendChild(ex);
      if (!invBound) { invBound = true; el.addEventListener('click', e => { const a = e.target && e.target.dataset && e.target.dataset.lg; if (a === 'meat') eatMeat(); else if (a === 'drink') drinkBottle(); }); }
    });

    /* ===== Refugios evolutivos: Nv1 cobertizo → Nv2 cabaña → Nv3 refugio reforzado ===== */
    const COST = { 2: { wood: 12, stone: 6 }, 3: { wood: 18, stone: 12 } }, NAMES = { 1: 'cobertizo', 2: 'cabaña', 3: 'refugio reforzado' };
    const isSh = o => o.isGroup && o.children[0] && o.children[0].geometry && o.children[0].geometry.type === 'BoxGeometry' && o.children[0].geometry.parameters && o.children[0].geometry.parameters.width === 3 && o.children[0].geometry.parameters.height === 0.3;
    let shList = [], shScan = 0;
    function buildTier(g, t) {
      const wm = LG.shelterMat(), ex = new THREE.Group(); g.add(ex);
      const bx = (w, h, d, m, x, y, z) => { const b = mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; ex.add(b); return b; };
      if (t === 2) {
        bx(0.12, 1.9, 3, wm, -1.45, 1.0, 0); bx(0.12, 1.9, 3, wm, 1.45, 1.0, 0); bx(1.0, 1.9, 0.12, wm, -1.0, 1.0, 1.45); bx(1.0, 1.9, 0.12, wm, 1.0, 1.0, 1.45);
        bx(1.0, 0.5, 0.12, wm, 0, 1.65, 1.45); bx(0.9, 0.18, 0.5, lam(0x6a7fa8), -0.8, 0.25, -1.0); bx(0.4, 0.4, 0.4, wm, 1.0, 0.35, -1.0);
      } else {
        const st = lam(0x8a8d90), rf = lam(0x3f8a3a);
        bx(3.2, 0.5, 0.2, st, 0, 0.35, -1.55); bx(0.2, 0.5, 3.2, st, -1.55, 0.35, 0); bx(0.2, 0.5, 3.2, st, 1.55, 0.35, 0); bx(1.2, 0.5, 0.2, st, -1.0, 0.35, 1.55); bx(1.2, 0.5, 0.2, st, 1.0, 0.35, 1.55);
        bx(3.9, 0.14, 3.9, rf, 0, 2.42, 0).rotation.x = -0.18;
        const pivot = new THREE.Group(); pivot.position.set(-0.5, 0, 1.45); ex.add(pivot); const door = mesh(new THREE.BoxGeometry(1.0, 1.4, 0.1), wm); door.position.set(0.5, 0.7, 0); pivot.add(door);
        g.userData.door = { pivot: pivot, ang: 0 };
        const fire = mesh(new THREE.ConeGeometry(0.16, 0.4, 6), new THREE.MeshBasicMaterial({ color: 0xff8a2a })); fire.position.set(0.9, 0.25, 0.9); ex.add(fire); g.userData.fire = fire;
        bx(0.5, 0.12, 0.5, st, 0.9, 0.06, 0.9);
      }
      g.userData.tier = t;
    }
    function scanSh() {
      shList = scene.children.filter(isSh);
      shList.forEach(g => {
        if (g.userData.tier === undefined) {
          g.userData.tier = 1; const r = ST.sh.find(q => Math.hypot(q.x - g.position.x, q.z - g.position.z) < 0.05);
          if (r) { buildTier(g, 2); if (r.t >= 3) buildTier(g, 3); }
        }
      });
    }
    function nearestSh(r) { let b = null, bd = r; for (const g of shList) { const d = Math.hypot(g.position.x - P.x, g.position.z - P.z); if (d < bd) { bd = d; b = g; } } return b; }
    window.LGbuild = safe('build', function () {
      if (!LG.running) return false; scanSh();
      const g = nearestSh(5.2); if (!g) return false;
      const t = g.userData.tier || 1;
      if (t >= 3) { toast('Este refugio ya está al máximo'); return true; }
      const c = COST[t + 1];
      if (inv.wood < c.wood || inv.stone < c.stone) { toast('Mejorar a ' + NAMES[t + 1] + ': ' + c.wood + ' madera + ' + c.stone + ' piedra'); return true; }
      inv.wood -= c.wood; inv.stone -= c.stone; buildTier(g, t + 1);
      const r = ST.sh.find(q => Math.hypot(q.x - g.position.x, q.z - g.position.z) < 0.05); if (r) r.t = t + 1; else ST.sh.push({ x: g.position.x, z: g.position.z, t: t + 1 });
      LG.updInv(); sfxG('build'); window.LGanim('pick'); toast('¡Refugio mejorado: ' + NAMES[t + 1] + '!'); persist(); try { LG.save(); } catch (e) { } return true;
    });
    const WALLS = [[-1.5, 1.5, -1.51, -1.39], [-1.51, -1.39, -1.5, 1.5], [1.39, 1.51, -1.5, 1.5], [-1.5, -0.5, 1.39, 1.51], [0.5, 1.5, 1.39, 1.51]], R = 0.35;
    const wallsPush = (g, rects) => {
      const dx = P.x - g.position.x, dz = P.z - g.position.z, th = g.rotation.y, c = Math.cos(th), s = Math.sin(th); let lx = dx * c - dz * s, lz = dx * s + dz * c, moved = false;
      for (const r of rects) {
        if (lx > r[0] - R && lx < r[1] + R && lz > r[2] - R && lz < r[3] + R) {
          const a = lx - (r[0] - R), b = (r[1] + R) - lx, d1 = lz - (r[2] - R), d2 = (r[3] + R) - lz, m = Math.min(a, b, d1, d2);
          if (m === a) lx = r[0] - R; else if (m === b) lx = r[1] + R; else if (m === d1) lz = r[2] - R; else lz = r[3] + R; moved = true;
        }
      }
      if (moved) { P.x = g.position.x + lx * c + lz * s; P.z = g.position.z - lx * s + lz * c; }
    };
    const shTick = safe('refugios2', dt => {
      if (shScan-- <= 0) { shScan = 90; scanSh(); }
      curTier = 0;
      for (const g of shList) {
        const dx = P.x - g.position.x, dz = P.z - g.position.z; if (dx * dx + dz * dz > 25) { if (g.userData.fire) g.userData.fire.scale.y = 1; continue; }
        const t = g.userData.tier || 1, th = g.rotation.y, c = Math.cos(th), s = Math.sin(th), lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (t >= 2) {
          let rects = WALLS; const dr = g.userData.door;
          if (dr) {
            const target = (Math.abs(lx) < 1.6 && lz > 0.4 && lz < 3.2) ? 1.6 : 0; dr.ang += (target - dr.ang) * Math.min(1, dt * 5); dr.pivot.rotation.y = -dr.ang;
            if (dr.ang < 0.5) rects = WALLS.concat([[-0.5, 0.5, 1.39, 1.51]]);
          }
          wallsPush(g, rects);
        }
        if (g.userData.fire) g.userData.fire.scale.y = 0.85 + Math.sin(performance.now() * 0.012) * 0.2;
        const lx2 = (P.x - g.position.x) * c - (P.z - g.position.z) * s, lz2 = (P.x - g.position.x) * s + (P.z - g.position.z) * c;
        if (Math.abs(lx2) < 1.45 && Math.abs(lz2) < 1.45) curTier = Math.max(curTier, t);
      }
    });

    /* ===== Bucle ===== */
    let lastTier = 0, shTimer = 0, perT = 0, tAcc = 0;
    const sheltered = safe('proteccion', dt => {
      if (curTier !== lastTier) { if (curTier > 0) toast(['', 'Cobertizo: te cubre de la lluvia', 'Cabaña: te cubres, descansas y los animales no te atacan', 'Refugio reforzado: máxima protección y descanso'][curTier]); lastTier = curTier; }
      if (curTier === 0) return;
      const k = [0, 0.4, 1.0, 1.8][curTier];
      if (S.hu > 15 && S.th > 15) S.hp = Math.min(100, S.hp + k * dt);
      const slow = [0, 0.15, 0.4, 0.6][curTier]; S.hu = Math.min(100, S.hu + 0.12 * slow * dt); S.th = Math.min(100, S.th + 0.2 * slow * dt);
      try { if (window.LGplus) window.LGplus.W.wet = Math.max(0, window.LGplus.W.wet - 0.05 * dt); scene.children.forEach(o => { if (o.isLineSegments) o.visible = false; }); } catch (e) { }
    });
    const hintEl = () => $('prompt');
    window.LGtick2 = function (dt, running) {
      try {
        if (!running) return;
        tAcc += dt; atkCD -= dt; pv = Math.hypot(P.x - pvx, P.z - pvz) / Math.max(dt, 0.001); pvx = P.x; pvz = P.z; if (pv > 30) pv = 0;
        collideSolids(); shTick(dt); sheltered(dt);
        for (const a of animals) stepSafe(a, dt, tAcc);
        try {
          const AC = LG.AC; if (AC && AC.listener) { const L = AC.listener; if (L.positionX) { L.positionX.value = P.x; L.positionY.value = 1.6; L.positionZ.value = P.z; L.forwardX.value = fwdX(); L.forwardY.value = 0; L.forwardZ.value = fwdZ(); L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; } }
        } catch (e) { }
        perT += dt; if (perT > 10) { perT = 0; persist(); }
        // textos de ayuda sobre el botón Usar
        const pr = hintEl(); if (pr) {
          const dd = target(2.4, true), a = target(3.0, false), b = nearBottle(2.3), g = nearestSh(5.2);
          if (dd) pr.textContent = '✋: recoger carne de ' + SP[dd.k].n;
          else if (a) pr.textContent = '✋: atacar ' + SP[a.k].n + ' con la lanza';
          else if (b && !ST.bottle) pr.textContent = '✋: recoger botella';
          else if (nearWater() && ST.bottle && ST.water < 3) pr.textContent = '✋: llenar la botella';
          else if (g && !pr.textContent) { const t = g.userData.tier || 1; pr.textContent = t >= 3 ? '🏠 Refugio al máximo' : '🏠 Construir: mejorar a ' + NAMES[t + 1] + ' (' + COST[t + 1].wood + ' madera, ' + COST[t + 1].stone + ' piedra)'; }
        }
      } catch (e) { fails.tick2 = (fails.tick2 || 0) + 1; if (fails.tick2 < 4) try { console.error('[surv:tick2]', e); } catch (e2) { } }
    };
    scanSh(); LG.updInv();
    window.LGsurv = { ST: ST, animals: animals, bottles: bottles, SP: SP };
  };
})();
