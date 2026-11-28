/* Lost Ground — HUD táctil (sin dependencias). Uso: LostGroundHUD.init({...}) */
(function(){
const KEY='lg_hud_v1',DEF={move:{},run:{},use:{},attack:{},jump:{},crouch:{},switchWeapon:{},hotbar:{},status:{},menu:{}};
const NAV=['inventario','mapa','opciones','pausa','tienda','misiones','chat','construir'];
const BTN=[['attack','Atacar','big'],['jump','Saltar',''],['use','Usar',''],['run','Correr',''],['crouch','Agachar','sm'],['switchWeapon','Arma','sm']];
const H={input:{moveX:0,moveY:0,lookDX:0,lookDY:0,held:{}},_o:{},_cfg:{},_el:{}};
const $=(t,c,p)=>{const e=document.createElement(t);if(c)e.className=c;if(p)p.appendChild(e);return e};
function load(){try{return Object.assign({},DEF,JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){return JSON.parse(JSON.stringify(DEF))}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(H._cfg))}catch(e){}}
function apply(id){const e=H._el[id],c=H._cfg[id]||{};if(!e)return;
 e.style.setProperty('--tx',(c.x||0)*innerWidth+'px');e.style.setProperty('--ty',(c.y||0)*innerHeight+'px');
 e.style.setProperty('--sc',c.s||1);e.style.setProperty('--op',c.o==null?1:c.o);e.hidden=!!c.h}
function emit(name,detail){const f=H._o.on&&H._o.on[name];if(f)f(detail);document.dispatchEvent(new CustomEvent('lg-hud',{detail:Object.assign({name},detail)}))}
function buzz(){if(H._cfg.haptic!==false&&navigator.vibrate)navigator.vibrate(8)}
H.init=function(o){H._o=o||{};H._cfg=load();const root=$('div');root.id='lg-hud';(o.root||document.body).appendChild(root);H.root=root;
 /* cámara: arrastrar en zona libre */
 const look=$('div','',root);look.id='lg-look';let lp=null,lx=0,ly=0;
 look.addEventListener('pointerdown',e=>{if(lp!==null||H.editing)return;lp=e.pointerId;lx=e.clientX;ly=e.clientY;look.setPointerCapture(lp)});
 look.addEventListener('pointermove',e=>{if(e.pointerId!==lp)return;const s=H._cfg.lookSens||1,dx=(e.clientX-lx)*s,dy=(e.clientY-ly)*s;lx=e.clientX;ly=e.clientY;
  H.input.lookDX+=dx;H.input.lookDY+=dy;if(o.onLook)o.onLook(dx,dy)});
 const up=e=>{if(e.pointerId===lp)lp=null};look.addEventListener('pointerup',up);look.addEventListener('pointercancel',up);
 /* estado */
 if(o.status!==false){ const st=$('div','lg-c',root);st.id='lg-status';H._el.status=st;
 ['salud','hambre','sed'].forEach(k=>{const b=$('div','lg-bar',st);b.dataset.k=k;b.title=k;$('i','',b)});H._lvl=$('div','',st);H._lvl.id='lg-lvl';H._lvl.textContent='Nivel 1';
}
 /* joystick */
 const mv=$('div','lg-c',root);mv.id='lg-move';H._el.move=mv;const kn=$('div','',mv);kn.id='lg-knob';let mp=null;
 const setK=(x,y)=>{H.input.moveX=x;H.input.moveY=y;const r=mv.getBoundingClientRect().width*.29;kn.style.setProperty('--kx',x*r+'px');kn.style.setProperty('--kx2',y*r+'px');if(o.onMove)o.onMove(x,y)};
 const calc=e=>{const r=mv.getBoundingClientRect(),R=r.width/2,dx=e.clientX-(r.left+R),dy=e.clientY-(r.top+R),d=Math.hypot(dx,dy),k=Math.min(1,d/R),dz=.12;
  if(k<dz)return setK(0,0);const a=Math.atan2(dy,dx),m=(k-dz)/(1-dz);setK(Math.cos(a)*m,Math.sin(a)*m)};
 mv.addEventListener('pointerdown',e=>{if(H.editing||mp!==null)return;mp=e.pointerId;mv.setPointerCapture(mp);mv.classList.add('on');calc(e)});
 mv.addEventListener('pointermove',e=>{if(e.pointerId===mp)calc(e)});
 const mu=e=>{if(e.pointerId!==mp)return;mp=null;mv.classList.remove('on');setK(0,0)};mv.addEventListener('pointerup',mu);mv.addEventListener('pointercancel',mu);
 /* botones de acción */
 BTN.filter(b=>!o.buttons||o.buttons.includes(b[0])).forEach(([id,label,cls0])=>{const cls=o.big?(o.big.includes(id)?'big':''):cls0;const b=$('button','lg-c lg-b '+cls,root);b.id='lg-'+id;b.textContent=label;b.style.fontSize=cls==='sm'?'10px':'12px';H._el[id]=b;let pid=null;
  const set=v=>{H.input.held[id]=v;b.classList.toggle('on',v);emit(id,{down:v});if(v)buzz()};
  b.addEventListener('pointerdown',e=>{if(H.editing||pid!==null)return;pid=e.pointerId;b.setPointerCapture(pid);
   if(id==='run'&&H._cfg.runToggle!==false)set(!H.input.held.run);else set(true)});
  const end=e=>{if(e.pointerId!==pid)return;pid=null;if(!(id==='run'&&H._cfg.runToggle!==false))set(false)};b.addEventListener('pointerup',end);b.addEventListener('pointercancel',end)});
 /* barra rápida */
 const hb=$('div','lg-c',root);hb.id='lg-hotbar';H._el.hotbar=hb;H.slots=[];const n=o.hotbarSlots||6;
 for(let i=0;i<n;i++){const s=$('div','lg-slot'+(i||o.hotbarSticky===false?'':' sel'),hb);s.textContent=i+1;H.slots.push(s);
  s.addEventListener('pointerdown',()=>{if(H.editing)return;if(o.hotbarSticky===false){emit('hotbar',{index:i});buzz()}else H.select(i)})}
 /* menú */
 const mb=$('button','lg-c',root);mb.id='lg-menu';mb.textContent='☰';H._el.menu=mb;const nav=$('div','',root);nav.id='lg-nav';
 (o.nav||NAV).forEach(it=>{const k=Array.isArray(it)?it[0]:it,lb=Array.isArray(it)?it[1]:it[0].toUpperCase()+it.slice(1);const b=$('button','',nav);b.textContent=lb;b.addEventListener('click',()=>{nav.classList.remove('open');if(k==='opciones'||k==='controles'){H.edit(true)}else emit('menu',{item:k})})});
 mb.addEventListener('click',()=>{if(!H.editing)nav.classList.toggle('open')});
 /* panel de edición */
 const pn=$('div','',root);pn.id='lg-panel';H._pn=pn;pn.innerHTML='<b id="lg-sel">Toca un control</b><label>Tamaño<input id="lg-s" type="range" min="60" max="160" value="100"></label><label>Opacidad<input id="lg-o" type="range" min="25" max="100" value="100"></label><label><input id="lg-h" type="checkbox">Ocultar</label><label>Sens. cámara<input id="lg-ls" type="range" min="40" max="250" value="100"></label><button id="lg-reset">Restablecer</button><button id="lg-done">Listo</button>';
 const q=i=>pn.querySelector(i);
 q('#lg-s').oninput=e=>upd({s:e.target.value/100});q('#lg-o').oninput=e=>upd({o:e.target.value/100});q('#lg-h').onchange=e=>upd({h:e.target.checked});
 q('#lg-ls').oninput=e=>{H._cfg.lookSens=e.target.value/100;save()};
 q('#lg-reset').onclick=()=>{H._cfg=JSON.parse(JSON.stringify(DEF));save();Object.keys(H._el).forEach(apply);pick(null)};q('#lg-done').onclick=()=>H.edit(false);
 let cur=null;const upd=p=>{if(!cur)return;H._cfg[cur]=Object.assign(H._cfg[cur]||{},p);apply(cur);save()};
 const pick=id=>{cur=id;Object.entries(H._el).forEach(([k,e])=>e.classList.toggle('pick',k===id));const c=H._cfg[id]||{};
  q('#lg-sel').textContent=id?'Editando: '+id:'Toca un control';q('#lg-s').value=(c.s||1)*100;q('#lg-o').value=(c.o==null?1:c.o)*100;q('#lg-h').checked=!!c.h};
 /* arrastrar en modo edición */
 Object.entries(H._el).forEach(([id,e])=>{let d=null;e.addEventListener('pointerdown',ev=>{if(!H.editing)return;ev.stopPropagation();pick(id);const c=H._cfg[id]||(H._cfg[id]={});d={x:ev.clientX,y:ev.clientY,ox:c.x||0,oy:c.y||0,id:ev.pointerId};e.setPointerCapture(d.id)},true);
  e.addEventListener('pointermove',ev=>{if(!H.editing||!d||ev.pointerId!==d.id)return;const c=H._cfg[id];c.x=d.ox+(ev.clientX-d.x)/innerWidth;c.y=d.oy+(ev.clientY-d.y)/innerHeight;apply(id)});
  e.addEventListener('pointerup',()=>{if(d){d=null;save()}})});
 root.addEventListener('contextmenu',e=>e.preventDefault());
 Object.keys(H._el).forEach(apply);addEventListener('resize',()=>Object.keys(H._el).forEach(apply));return H};
H.edit=function(on){H.editing=on;H.root.classList.toggle('lg-edit',on);H._pn.classList.toggle('open',on);emit('edit',{on})};
H.select=function(i){H.slots.forEach((s,j)=>s.classList.toggle('sel',i===j));emit('hotbar',{index:i});buzz()};
H.mark=function(i,on){if(H.slots[i])H.slots[i].classList.toggle('sel',!!on)};
H.setHotbar=function(i,txt){if(H.slots[i])H.slots[i].textContent=txt==null||txt===''?i+1:txt};
H.setStatus=function(s){if(!H._lvl)return;['salud','hambre','sed'].forEach(k=>{if(s[k]!=null){const b=H.root.querySelector('.lg-bar[data-k='+k+'] i');b.style.setProperty('--v',Math.max(0,Math.min(1,s[k]))*100+'%')}});if(s.nivel!=null)H._lvl.textContent='Nivel '+s.nivel};
/* leer-y-limpiar el giro acumulado de cámara dentro del bucle del juego */
H.consumeLook=function(){const i=H.input,r=[i.lookDX,i.lookDY];i.lookDX=i.lookDY=0;return r};
window.LostGroundHUD=H})();
