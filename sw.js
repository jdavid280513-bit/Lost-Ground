/* Lost Ground — service worker (modo sin conexión). Sube VERSION cada vez que cambies archivos. */
const VERSION='lg-v4';
const PRECACHE=["./","index-hd3.html","manifest.webmanifest","mejoras.js","hud/hud.js","hud/hud.css","assets/Axe_Wood_Hit_1.wav","assets/Axe_Wood_Hit_2.wav","assets/Axe_Wood_Hit_3.wav","assets/Footsteps_Grass.wav","assets/Footsteps_Gravel.wav","assets/Stone_Pickup.wav","assets/Wood_Pickup.wav","assets/cotton_shirt.webp","assets/hair_dark.webp","assets/icon-192.png","assets/icon-512.png","assets/maskable-512.png","assets/skin_light.webp","assets/amb_arroyo.wav","assets/amb_brisa.wav","assets/amb_noche.wav","assets/amb_pajaros.wav","assets/gta_bark.webp","assets/gta_foliage.webp","assets/gta_grass.webp","assets/gta_rock.webp"];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>Promise.all(PRECACHE.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==VERSION).map(n=>caches.delete(n)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request; if(r.method!=='GET') return;
  const nav=r.mode==='navigate'||r.destination==='document';
  e.respondWith(nav
    ? fetch(r).then(res=>{const c=res.clone();caches.open(VERSION).then(x=>x.put(r,c));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('index-hd3.html')))
    : caches.match(r).then(m=>m||fetch(r).then(res=>{if(res.ok&&(res.type==='basic'||res.type==='cors')){const c=res.clone();caches.open(VERSION).then(x=>x.put(r,c))}return res})));
});
