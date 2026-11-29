/* Lost Ground — Mejoras de jugabilidad, colisiones, hacha, materiales y evolución de refugio */
window.LGready = function (LG) {
  const { THREE, scene, P, S, inv, res, rockC, trees, bushes, mat, height, toast, updInv, sfx, save } = LG;
  const $ = id => document.getElementById(id);

  // 1. Nuevos materiales y estado de herramienta
  inv.fiber = Number.isFinite(inv.fiber) ? inv.fiber : 0;
  inv.iron = Number.isFinite(inv.iron) ? inv.iron : 0;
  inv.hasAxe = Boolean(inv.hasAxe);
  let axeEquipped = false;
  let shelterLevel = 1; // 1: Refugio básico, 2: Casa madera y piedra, 3: Casa reforzada

  const EXTRA_KEY = 'panama_save_hd_ext';

  // 2. Colisiones de arbustos (InstancedMesh bushes)
  const bushC = [];
  const m4 = new THREE.Matrix4();
  const posV = new THREE.Vector3();
  const quatQ = new THREE.Quaternion();
  const sclV = new THREE.Vector3();
  for (let i = 0; i < bushes.count; i++) {
    bushes.getMatrixAt(i, m4);
    m4.decompose(posV, quatQ, sclV);
    bushC.push({ x: posV.x, z: posV.z, r: Math.max(0.45, sclV.x * 0.85) });
  }

  // 3. Spawnear nodos recolectables de Fibra (fiber) y Hierro (iron)
  const extraNodes = [];
  const fiberGeo = new THREE.ConeGeometry(0.32, 0.75, 6).translate(0, 0.37, 0);
  const fiberMat = new THREE.MeshLambertMaterial({ color: 0x7cb342 });
  const ironGeo = new THREE.DodecahedronGeometry(0.34, 0);
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.55, roughness: 0.45, flatShading: true });

  function randLandPos(minH = 0.25, avoidDist = 6) {
    for (let k = 0; k < 60; k++) {
      const x = (Math.random() * 2 - 1) * 92;
      const z = (Math.random() * 2 - 1) * 92;
      const h = height(x, z);
      if (h >= minH && Math.hypot(x - 12, z) > avoidDist) return { x, z, h };
    }
    return { x: 18, z: 6, h: height(18, 6) };
  }

  for (let i = 0; i < 24; i++) {
    const p = randLandPos(0.25, 5);
    const g = new THREE.Group();
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(fiberGeo, fiberMat);
      blade.position.set((b - 1) * 0.14, 0, ((b % 2) - 0.5) * 0.14);
      blade.rotation.z = (b - 1) * 0.22;
      blade.castShadow = true;
      g.add(blade);
    }
    g.position.set(p.x, p.h, p.z);
    scene.add(g);
    extraNodes.push({ id: 'fiber_' + i, type: 'fiber', x: p.x, z: p.z, mesh: g, taken: false, respawn: 0 });
  }

  for (let i = 0; i < 20; i++) {
    const p = randLandPos(0.4, 7);
    const m = new THREE.Mesh(ironGeo, ironMat);
    m.position.set(p.x, p.h + 0.22, p.z);
    m.rotation.set(Math.random() * 2, Math.random() * 6, Math.random() * 2);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    extraNodes.push({ id: 'iron_' + i, type: 'iron', x: p.x, z: p.z, mesh: m, taken: false, respawn: 0 });
  }

  // 4. Árboles talables con animación de caída
  const choppable = trees.map((t, idx) => ({
    index: idx,
    x: t.x,
    z: t.z,
    h: t.h,
    s: t.s || 1,
    r: t.r || 0.75,
    hp: 3,
    falling: false,
    fallen: false,
    fallAngle: 0,
    fallDirX: 1,
    fallDirZ: 0,
    respawn: 0
  }));

  // Modelo visual de tronco cayendo cuando talas un árbol
  const fallingMeshes = [];
  function startTreeFall(tr) {
    tr.falling = true;
    tr.fallAngle = 0;
    const dx = tr.x - P.x;
    const dz = tr.z - P.z;
    const len = Math.hypot(dx, dz) || 1;
    tr.fallDirX = dx / len;
    tr.fallDirZ = dz / len;

    const grp = new THREE.Group();
    grp.position.set(tr.x, tr.h, tr.z);
    const hLen = (tr.index < 160 ? 6 * tr.s + 2 : 6.5 * tr.s);
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22 * tr.s, 0.36 * tr.s, hLen, 8).translate(0, hLen / 2, 0),
      mat.wood
    );
    log.castShadow = true;
    grp.add(log);

    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.6 * tr.s, 1),
      new THREE.MeshLambertMaterial({ color: 0x2e6f2b })
    );
    crown.position.set(0, hLen, 0);
    crown.castShadow = true;
    grp.add(crown);

    scene.add(grp);
    fallingMeshes.push({ tr, grp, hLen });
  }

  // 5. Casa/Refugio evolucionable con colisiones reales en paredes
  const shelterColliders = []; // { x, z, hw, hd, yaw }
  const shelterGroups = [];

  function addWallCollider(cx, cz, hw, hd, yaw) {
    shelterColliders.push({ x: cx, z: cz, hw, hd, yaw });
  }

  function buildEvolvedHouse(x, z, yaw, h, level) {
    const grp = new THREE.Group();
    grp.position.set(x, h, z);
    grp.rotation.y = yaw;

    const woodM = new THREE.MeshLambertMaterial({ map: mat.wood.map, color: 0xb58352 });
    const stoneWallM = new THREE.MeshStandardMaterial({ map: mat.stone.map, color: 0x8b9096, roughness: 0.85, flatShading: true });
    const roofM = new THREE.MeshLambertMaterial({ color: level >= 3 ? 0x5c2d24 : 0x3b6e34 });

    const w = level === 1 ? 3.4 : level === 2 ? 4.8 : 5.8;
    const d = level === 1 ? 3.4 : level === 2 ? 4.8 : 5.8;
    const wallH = level === 1 ? 2.2 : 2.7;

    const box = (bw, bh, bd, m, px, py, pz, rx = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m);
      mesh.position.set(px, py, pz);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      grp.add(mesh);
      return mesh;
    };

    // Piso
    box(w, 0.25, d, level >= 2 ? stoneWallM : woodM, 0, 0.1, 0);

    // Esquinas y paredes (dejando entrada frontal en +Z para poder entrar)
    const halfW = w / 2 - 0.12;
    const halfD = d / 2 - 0.12;
    box(0.24, wallH, 0.24, woodM, -halfW, wallH / 2 + 0.1, -halfD);
    box(0.24, wallH, 0.24, woodM, halfW, wallH / 2 + 0.1, -halfD);
    box(0.24, wallH, 0.24, woodM, -halfW, wallH / 2 + 0.1, halfD);
    box(0.24, wallH, 0.24, woodM, halfW, wallH / 2 + 0.1, halfD);

    // Pared trasera completa
    box(w - 0.2, wallH * 0.9, 0.2, level >= 2 ? stoneWallM : woodM, 0, wallH * 0.45 + 0.1, -halfD);

    // Paredes laterales (en nivel 1 son medias paredes/postes; en nivel 2 y 3 son muros de madera y piedra)
    if (level === 1) {
      box(0.16, wallH * 0.55, d - 0.5, woodM, -halfW, wallH * 0.28 + 0.1, 0);
      box(0.16, wallH * 0.55, d - 0.5, woodM, halfW, wallH * 0.28 + 0.1, 0);
    } else {
      box(0.22, wallH * 0.9, d - 0.5, woodM, -halfW, wallH * 0.45 + 0.1, 0);
      box(0.22, wallH * 0.9, d - 0.5, stoneWallM, halfW, wallH * 0.45 + 0.1, 0);
      // Tramo frontal izquierdo y derecho dejando hueco de puerta al centro
      const sideW = w * 0.3;
      box(sideW, wallH * 0.85, 0.2, woodM, -w / 2 + sideW / 2 + 0.1, wallH * 0.42 + 0.1, halfD);
      box(sideW, wallH * 0.85, 0.2, woodM, w / 2 - sideW / 2 - 0.1, wallH * 0.42 + 0.1, halfD);
    }

    // Techo inclinado a dos aguas
    const roofY = wallH + 0.25;
    box(w + 0.6, 0.14, d * 0.62, roofM, 0, roofY + 0.22, -d * 0.22, 0.26);
    box(w + 0.6, 0.14, d * 0.62, roofM, 0, roofY + 0.22, d * 0.22, -0.26);

    scene.add(grp);
    shelterGroups.push({ grp, x, z, yaw, h, level });

    // Registrar colisiones sólidas en mundo para las paredes (sin bloquear la entrada frontal)
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const toWorld = (lx, lz) => ({
      x: x + lx * cosY + lz * sinY,
      z: z - lx * sinY + lz * cosY
    });
    const back = toWorld(0, -halfD);
    addWallCollider(back.x, back.z, w * 0.52, 0.25, yaw);

    const left = toWorld(-halfW, 0);
    const right = toWorld(halfW, 0);
    addWallCollider(left.x, left.z, 0.25, d * 0.5, yaw);
    addWallCollider(right.x, right.z, 0.25, d * 0.5, yaw);

    if (level >= 2) {
      const sideW = w * 0.3;
      const fL = toWorld(-w / 2 + sideW / 2 + 0.1, halfD);
      const fR = toWorld(w / 2 - sideW / 2 - 0.1, halfD);
      addWallCollider(fL.x, fL.z, sideW * 0.55, 0.22, yaw);
      addWallCollider(fR.x, fR.z, sideW * 0.55, 0.22, yaw);
    }
  }

  function rebuildAllShelters() {
    for (const item of shelterGroups) scene.remove(item.grp);
    shelterGroups.length = 0;
    shelterColliders.length = 0;
    const baseList = LG.shelters || [];
    for (const s of baseList) {
      buildEvolvedHouse(s[0], s[1], s[2], s[3], shelterLevel);
    }
  }

  // 6. Craftear Hacha o Evolucionar Refugio desde el inventario o botón rápido
  function craftAxe() {
    if (inv.hasAxe) return toast('Ya tienes el Hacha equipada/lista');
    if (inv.wood < 3 || inv.stone < 2 || inv.fiber < 2) {
      return toast('Hacha requiere: 3 madera, 2 piedra, 2 fibra');
    }
    inv.wood -= 3;
    inv.stone -= 2;
    inv.fiber -= 2;
    inv.hasAxe = true;
    axeEquipped = true;
    toast('¡Fabricaste un Hacha! Úsala cerca de árboles');
    sfx('build');
    renderExtUI();
    saveExt();
  }

  function evolveShelter() {
    if (!LG.shelters || LG.shelters.length === 0) {
      return toast('Primero construye un refugio base');
    }
    if (shelterLevel >= 3) {
      return toast('Tu casa ya alcanzó el nivel máximo (Nv. 3)');
    }
    const req = shelterLevel === 1
      ? { wood: 8, stone: 6, fiber: 3, iron: 0, next: 2, label: 'Casa de Madera y Piedra' }
      : { wood: 12, stone: 10, fiber: 5, iron: 4, next: 3, label: 'Casa Fortificada' };

    if (inv.wood < req.wood || inv.stone < req.stone || inv.fiber < req.fiber || inv.iron < req.iron) {
      return toast(`Falta para ${req.label}: ${req.wood}🪵 ${req.stone}🪨 ${req.fiber}🌿${req.iron ? ' ' + req.iron + '⛏️' : ''}`);
    }

    inv.wood -= req.wood;
    inv.stone -= req.stone;
    inv.fiber -= req.fiber;
    inv.iron -= req.iron;
    shelterLevel = req.next;
    rebuildAllShelters();
    toast(`¡Refugio evolucionado a ${req.label}!`);
    sfx('build');
    renderExtUI();
    saveExt();
  }

  // 7. Interfaz extendida compacta en mochila + contador de materiales nuevos
  const extBadge = document.createElement('div');
  extBadge.id = 'extHud';
  extBadge.style.cssText = 'position:fixed;left:8px;top:116px;background:#000a;border:1px solid #fff2;border-radius:8px;padding:5px 8px;font-size:11px;line-height:1.4;z-index:3;pointer-events:none';
  document.body.appendChild(extBadge);

  const extPanel = document.createElement('div');
  extPanel.id = 'extCraft';
  extPanel.style.cssText = 'position:fixed;left:10px;bottom:72px;background:#000c;border:1px solid #fff3;border-radius:10px;padding:8px 10px;z-index:6;display:flex;gap:6px;flex-wrap:wrap;max-width:290px';
  extPanel.innerHTML =
    '<button id="btnAxe" style="padding:7px 9px;border:1px solid #fff3;border-radius:8px;background:#2a4d2a;color:#fff;font-size:11px;font-weight:700">🪓 Hacha (3🪵 2🪨 2🌿)</button>' +
    '<button id="btnEvo" style="padding:7px 9px;border:1px solid #fff3;border-radius:8px;background:#3a3558;color:#fff;font-size:11px;font-weight:700">🏡 Evolucionar Casa</button>';
  document.body.appendChild(extPanel);

  $('btnAxe').onclick = craftAxe;
  $('btnEvo').onclick = evolveShelter;

  function renderExtUI() {
    const axeTxt = inv.hasAxe ? (axeEquipped ? '🪓 Hacha [ACTIVA]' : '🪓 Hacha [LISTA]') : '🪓 Hacha (3🪵 2🪨 2🌿)';
    $('btnAxe').textContent = axeTxt;
    $('btnAxe').style.background = inv.hasAxe ? '#1f6b3a' : '#2a4d2a';

    if (shelterLevel === 1) $('btnEvo').textContent = '🏡 Casa Nv.2 (8🪵 6🪨 3🌿)';
    else if (shelterLevel === 2) $('btnEvo').textContent = '🏰 Casa Nv.3 (12🪵 10🪨 5🌿 4⛏️)';
    else $('btnEvo').textContent = '✨ Casa Máxima (Nv.3)';

    extBadge.innerHTML = `🌿 Fibra: <b>${inv.fiber}</b> · ⛏️ Hierro: <b>${inv.iron}</b> · 🏡 Casa: <b>Nv.${shelterLevel}</b>`;
    if (typeof updInv === 'function') updInv();
  }

  // 8. Guardado y carga extendida
  function saveExt() {
    try {
      localStorage.setItem(EXTRA_KEY, JSON.stringify({
        fiber: inv.fiber,
        iron: inv.iron,
        hasAxe: inv.hasAxe,
        shelterLevel,
        takenExtra: extraNodes.filter(n => n.taken).map(n => n.id),
        fallenIdx: choppable.filter(t => t.fallen).map(t => t.index)
      }));
    } catch (e) {}
  }

  try {
    const raw = localStorage.getItem(EXTRA_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (typeof d.fiber === 'number') inv.fiber = d.fiber;
      if (typeof d.iron === 'number') inv.iron = d.iron;
      if (typeof d.hasAxe === 'boolean') { inv.hasAxe = d.hasAxe; axeEquipped = d.hasAxe; }
      if (typeof d.shelterLevel === 'number') shelterLevel = Math.min(3, Math.max(1, d.shelterLevel));
      if (Array.isArray(d.takenExtra)) {
        d.takenExtra.forEach(id => {
          const node = extraNodes.find(n => n.id === id);
          if (node) { node.taken = true; node.mesh.visible = false; node.respawn = 45; }
        });
      }
      if (Array.isArray(d.fallenIdx)) {
        d.fallenIdx.forEach(idx => {
          const tr = choppable.find(t => t.index === idx);
          if (tr) { tr.fallen = true; tr.hp = 0; tr.respawn = 60; }
        });
      }
    }
  } catch (e) {}

  // Reconstruir refugios existentes con el nivel guardado
  if (LG.shelters && LG.shelters.length > 0) rebuildAllShelters();
  renderExtUI();

  // 9. Recolección de fibra/hierro y tala de árboles con tecla E / acción
  function findNearestExtra() {
    let best = null, bd = 2.6;
    for (const n of extraNodes) {
      if (n.taken) continue;
      const dist = Math.hypot(n.x - P.x, n.z - P.z);
      if (dist < bd) { bd = dist; best = n; }
    }
    return best;
  }

  function findNearestTree() {
    let best = null, bd = 3.1;
    for (const tr of choppable) {
      if (tr.falling || tr.fallen) continue;
      const dist = Math.hypot(tr.x - P.x, tr.z - P.z);
      if (dist < bd) { bd = dist; best = tr; }
    }
    return best;
  }

  addEventListener('keydown', e => {
    if (e.code === 'KeyH') {
      if (!inv.hasAxe) craftAxe();
      else { axeEquipped = !axeEquipped; toast(axeEquipped ? 'Hacha equipada' : 'Hacha guardada'); renderExtUI(); }
    }
    if (e.code === 'KeyG') evolveShelter();
    if (e.code === 'KeyE') {
      const ex = findNearestExtra();
      if (ex) {
        ex.taken = true;
        ex.mesh.visible = false;
        ex.respawn = 45;
        inv[ex.type] += 2;
        toast(`+2 ${ex.type === 'fiber' ? 'fibra' : 'hierro'}`);
        sfx(ex.type === 'iron' ? 'pickStone' : 'pickWood');
        renderExtUI();
        saveExt();
        return;
      }
      const tr = findNearestTree();
      if (tr) {
        if (!inv.hasAxe) {
          toast('Necesitas fabricar un Hacha para talar árboles');
          return;
        }
        axeEquipped = true;
        tr.hp -= 1;
        sfx('build');
        if (tr.hp <= 0) {
          startTreeFall(tr);
          const gainWood = tr.index >= 160 ? 5 : 3;
          const gainFiber = 2;
          inv.wood += gainWood;
          inv.fiber += gainFiber;
          toast(`¡Árbol derribado! +${gainWood} madera, +${gainFiber} fibra`);
          renderExtUI();
          saveExt();
        } else {
          toast(`Golpeaste el árbol (${tr.hp} golpes restantes)`);
        }
      }
    }
  });

  // 10. Bucle de actualización: colisiones extra, caída de árboles, reaparición y refugio seguro
  let extSaveTimer = 0;
  window.LGtick = function (dt, running) {
    if (!running) return;

    // Colisión contra arbustos
    for (const b of bushC) {
      const dx = P.x - b.x, dz = P.z - b.z, dd = Math.hypot(dx, dz);
      if (dd < b.r && dd > 0.0001) {
        P.x = b.x + (dx / dd) * b.r;
        P.z = b.z + (dz / dd) * b.r;
      }
    }

    // Colisión contra paredes del refugio / casa
    for (const w of shelterColliders) {
      const dx = P.x - w.x, dz = P.z - w.z;
      const cosY = Math.cos(-w.yaw), sinY = Math.sin(-w.yaw);
      const lx = dx * cosY + dz * sinY;
      const lz = -dx * sinY + dz * cosY;
      const pad = 0.45;
      if (Math.abs(lx) < w.hw + pad && Math.abs(lz) < w.hd + pad) {
        const penX = (w.hw + pad) - Math.abs(lx);
        const penZ = (w.hd + pad) - Math.abs(lz);
        let nlx = lx, nlz = lz;
        if (penX < penZ) nlx = (lx >= 0 ? 1 : -1) * (w.hw + pad);
        else nlz = (lz >= 0 ? 1 : -1) * (w.hd + pad);
        const wCos = Math.cos(w.yaw), wSin = Math.sin(w.yaw);
        P.x = w.x + nlx * wCos + nlz * wSin;
        P.z = w.z - nlx * wSin + nlz * wCos;
      }
    }

    // Animación de caída de árboles talados
    for (let i = fallingMeshes.length - 1; i >= 0; i--) {
      const fm = fallingMeshes[i];
      fm.fallAngle = Math.min(Math.PI * 0.48, fm.fallAngle + dt * 2.6);
      fm.grp.rotation.x = fm.fallDirZ * fm.fallAngle;
      fm.grp.rotation.z = -fm.fallDirX * fm.fallAngle;
      if (fm.fallAngle >= Math.PI * 0.48) {
        fm.tr.fallen = true;
        fm.tr.falling = false;
        fm.tr.respawn = 65;
        setTimeout(() => {
          scene.remove(fm.grp);
        }, 1200);
        fallingMeshes.splice(i, 1);
      }
    }

    // Reaparición gradual de nodos extra y árboles
    for (const n of extraNodes) {
      if (n.taken && n.respawn > 0) {
        n.respawn -= dt;
        if (n.respawn <= 0) {
          n.taken = false;
          n.mesh.visible = true;
        }
      }
    }
    for (const tr of choppable) {
      if (tr.fallen && tr.respawn > 0) {
        tr.respawn -= dt;
        if (tr.respawn <= 0) {
          tr.fallen = false;
          tr.hp = 3;
        }
      }
    }

    // Recuperación ligera de vida al estar cerca/dentro del refugio o casa
    for (const sh of shelterGroups) {
      if (Math.hypot(P.x - sh.x, P.z - sh.z) < 3.2) {
        S.hp = Math.min(100, S.hp + (0.6 + sh.level * 0.5) * dt);
      }
    }

    // Aviso contextual si hay fibra, hierro o árbol cerca
    const promptEl = $('prompt');
    if (promptEl && !promptEl.textContent) {
      const ex = findNearestExtra();
      if (ex) {
        promptEl.textContent = `E: recoger ${ex.type === 'fiber' ? 'fibra' : 'hierro'}`;
      } else {
        const tr = findNearestTree();
        if (tr) {
          promptEl.textContent = inv.hasAxe ? `E: talar árbol (${tr.hp}/3)` : 'Fabrica un Hacha para talar árbol';
        }
      }
    }

    extSaveTimer += dt;
    if (extSaveTimer >= 12) {
      extSaveTimer = 0;
      saveExt();
    }
  };
};
  
