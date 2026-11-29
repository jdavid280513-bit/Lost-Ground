/* Lost Ground — service worker (modo sin conexión). Sube VERSION cada vez que cambies archivos. */
const VERSION='lg-v2';
const PRECACHE=['./','index-hd3.html','manifest.webmanifest','hud/hud.js','hud/hud.css','icon-192.png','icon-512.png','maskable-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>Promise.all(PRECACHE.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==VERSION).map(n=>caches.delete(n)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request; if(r.method!=='GET') return;
  const nav=r.mode==='navigate'||r.destination==='document';
  e.respondWith(nav
    ? fetch(r).then(res=>{const c=res.clone();caches.open(VERSION).then(x=>x.put(r,c));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('index-hd3.html')))
    : caches.match(r).then(m=>m||fetch(r).then(res=>{if(res.ok&&(res.type==='basic'||res.type==='cors')){const c=res.clone();caches.open(VERSION).then(x=>x.put(r,c))}return res})));
});
