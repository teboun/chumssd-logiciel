/* Chumssd Gestion — connexion à la base Supabase.
   Gère la connexion des comptes (administrateur / employé), les données en temps réel
   et l’enregistrement des fichiers. Fournit window.claude.use(...) attendu par l’application :
   'db', 'downloads', 'user', 'desktop'. */
(()=>{'use strict';
const CFG=window.CHUMSSD_CONFIG||{};
const sb=window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'chumssd-auth'}});
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ROLE={admin:'Administrateur',employee:'Employé'};
let profile=null,readyRes,entered=false;
const ready=new Promise(r=>readyRes=r);

function note(m,bad){const t=document.getElementById('toast');if(!t)return;t.textContent=m;t.className=bad?'bad':'';t.hidden=false;clearTimeout(note.t);note.t=setTimeout(()=>t.hidden=true,bad?5000:3200)}
function wrap(e){const x=new Error((e&&e.message)||'Erreur');const c=e&&e.code;
 x.code=c==='42501'||/row-level security|permission denied|forbidden/i.test(x.message)?'invalid_argument':c==='P0002'?'not_found':/fetch|network|load failed/i.test(x.message)?'unavailable':c||'unknown';return x}

/* ---------- données (collections de documents, comme l’ancienne base) ---------- */
const COLS_SORT={ts:'ts',name:'name'};
const clean=d=>JSON.parse(JSON.stringify(d??{}));
const AL='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const newId=()=>{const a=new Uint8Array(20);crypto.getRandomValues(a);return Array.from(a,b=>AL[b%62]).join('')};
const L=new Set();

async function fetchRows(col,o){const page=1000,cap=o.lim||Infinity,out=[];
 for(let from=0;from<cap;from+=page){let q=sb.from('docs').select('id,data').eq('col',col);
  for(const[f,op,v]of o.wh||[]){const c=COLS_SORT[f];if(!c)throw new Error('Filtre non pris en charge : '+f);q=op==='>='?q.gte(c,v):op==='>'?q.gt(c,v):op==='<'?q.lt(c,v):op==='<='?q.lte(c,v):q.eq(c,v)}
  if(o.ord)q=q.order(COLS_SORT[o.ord[0]]||'id',{ascending:o.ord[1]!=='desc',nullsFirst:false});
  const to=Math.min(from+page,cap)-1;const{data,error}=await q.order('id').range(from,to);if(error)throw wrap(error);
  out.push(...data);if(data.length<to-from+1)break}
 return out}
async function fetchDoc(col,id){const{data,error}=await sb.from('docs').select('data').eq('col',col).eq('id',id).maybeSingle();if(error)throw wrap(error);return data?data.data:undefined}
function cmp(o){if(!o.ord)return null;const[f,d]=o.ord,k=d==='desc'?-1:1;
 return(a,b)=>{const x=a[1][f],y=b[1][f];if(x==null&&y==null)return 0;if(x==null)return 1;if(y==null)return-1;return(typeof x==='string'?String(x).localeCompare(String(y),'fr',{sensitivity:'base'}):x-y)*k}}
function emit(l){try{if(l.id){const d=l.rows.get(l.id);l.cb({id:l.id,exists:d!==undefined,data:()=>d,metadata:{fromCache:false}});return}
 let a=[...l.rows.entries()];const c=cmp(l.o);if(c)a.sort(c);if(l.o.lim)a=a.slice(0,l.o.lim);
 l.cb({docs:a.map(([id,d])=>({id,exists:true,data:()=>d})),size:a.length,metadata:{fromCache:false}})}catch(e){console.warn(e)}}
async function load(l){try{l.rows=new Map();if(l.id){const d=await fetchDoc(l.col,l.id);if(d!==undefined)l.rows.set(l.id,d)}else for(const r of await fetchRows(l.col,l.o))l.rows.set(r.id,r.data);emit(l)}catch(e){console.warn(e);l.ko&&l.ko(e)}}
function apply(col,id,data,merge){for(const l of L){if(l.col!==col||(l.id&&l.id!==id))continue;
 if(data===null)l.rows.delete(id);else if(merge){const o=l.rows.get(id);if(!o)continue;l.rows.set(id,{...o,...data})}else l.rows.set(id,data);emit(l)}}
function listen(col,id,o,cb,ko){const l={col,id,o,cb,ko,rows:new Map()};L.add(l);load(l);return()=>L.delete(l)}
let lastReload=0;function reloadAll(force){if(!force&&Date.now()-lastReload<15000)return;lastReload=Date.now();for(const l of L)load(l)}

class Ref{constructor(col,id){this.col=col;this.id=id}
 async get(){const d=await fetchDoc(this.col,this.id);return{id:this.id,exists:d!==undefined,data:()=>d}}
 async set(d){const v=clean(d);const{error}=await sb.from('docs').upsert({col:this.col,id:this.id,data:v,updated_at:new Date().toISOString()});if(error)throw wrap(error);apply(this.col,this.id,v)}
 async update(p){const v=clean(p);const{error}=await sb.rpc('doc_merge',{p_col:this.col,p_id:this.id,p_patch:v});if(error)throw wrap(error);apply(this.col,this.id,v,true)}
 async delete(){const{error}=await sb.from('docs').delete().eq('col',this.col).eq('id',this.id);if(error)throw wrap(error);apply(this.col,this.id,null)}
 onSnapshot(ok,ko){return listen(this.col,this.id,{},ok,ko)}}
class Query{constructor(col,o={}){this.col=col;this.o=o}
 orderBy(f,d='asc'){return new Query(this.col,{...this.o,ord:[f,d]})}
 limit(n){return new Query(this.col,{...this.o,lim:n})}
 where(f,op,v){return new Query(this.col,{...this.o,wh:[...(this.o.wh||[]),[f,op,v]]})}
 doc(id){return new Ref(this.col,id||newId())}
 async get(){const rows=await fetchRows(this.col,this.o);return{docs:rows.map(r=>({id:r.id,exists:true,data:()=>r.data})),size:rows.length}}
 onSnapshot(ok,ko){return listen(this.col,null,this.o,ok,ko)}}
const db={collection:c=>new Query(c),
 doc:p=>{const i=String(p).indexOf('/');return new Ref(p.slice(0,i),p.slice(i+1))},
 nextNo:async(key,min)=>{const{data,error}=await sb.rpc('next_no',{p_key:key,p_min:min|0});if(error)throw wrap(error);return data}};

let chan=null,subOnce=false;
function realtime(){if(chan)return;chan=sb.channel('docs-all').on('postgres_changes',{event:'*',schema:'public',table:'docs'},p=>{
  const del=p.eventType==='DELETE',r=del?p.old:p.new;if(!r||!r.col||!r.id)return;apply(r.col,r.id,del?null:r.data)})
 .subscribe(st=>{if(st==='SUBSCRIBED'){if(subOnce)reloadAll(true);subOnce=true}});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reloadAll()});
 addEventListener('online',()=>reloadAll(true))}

/* ---------- fichiers (factures PDF, sauvegardes, exports) ---------- */
const MIME={pdf:'application/pdf',html:'text/html',csv:'text/csv',json:'application/json'};
const declined=()=>{const e=new Error('declined');e.code='declined';return e};
const downloads={async save({filename,data}){const name=String(filename||'fichier').replace(/[\\/:*?"<>|]+/g,'-'),ext=name.split('.').pop().toLowerCase();
 const blob=data instanceof Blob?data:new Blob([data],{type:(MIME[ext]||'application/octet-stream')+(typeof data==='string'?';charset=utf-8':'')});
 const dk=window.chumssdDesktop;
 if(dk&&dk.save){const r=await dk.save(name,new Uint8Array(await blob.arrayBuffer()));if(r==='cancel')throw declined();return}
 const file=new File([blob],name,{type:blob.type});
 if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:name});return}catch(e){if(e&&e.name==='AbortError')throw declined()}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},5000)}};

/* ---------- installation sur téléphone / navigateur ---------- */
let bip=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();bip=e});
const desktop=window.chumssdDesktop?null:{install:{state:async()=>bip?'available':'unavailable',request:async()=>{if(!bip)return;bip.prompt();try{await bip.userChoice}catch(e){}bip=null}}};

/* ---------- comptes ---------- */
async function fn(body){const{data,error}=await sb.functions.invoke('admin-users',{body});
 if(error){let m='Opération impossible. Vérifiez la connexion internet.';try{const j=await error.context.json();if(j&&j.error)m=j.error}catch(e){}throw new Error(m)}return data}
async function loadProfile(){const{data:{user}}=await sb.auth.getUser();if(!user)return'none';
 const{data,error}=await sb.from('profiles').select('id,name,email,role,active').eq('id',user.id).maybeSingle();if(error)throw wrap(error);
 if(!data||!data.active){profile=null;return'denied'}profile=data;return'ok'}

const LOGO='<svg viewBox="0 0 38 20" aria-hidden="true"><circle cx="9" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="29" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M16 8.6q3-2.4 6 0" fill="none" stroke="#e0115f" stroke-width="2.2" stroke-linecap="round"/></svg>';
function gate(inner){let g=document.getElementById('gate');if(!g){g=document.createElement('div');g.id='gate';document.body.appendChild(g)}
 g.hidden=false;g.innerHTML=`<div class="gcard" role="dialog" aria-modal="true" aria-labelledby="gt"><div class="glogo" style="color:var(--pri)">${LOGO}<div><b>Chumssd Gestion</b><small>Gestion de la boutique d’optique</small></div></div>${inner}</div>`;
 const f=g.querySelector('input');if(f)f.focus();return g}
const err=(g,m)=>{const e=g.querySelector('.gerr');if(e)e.textContent=m||''};
function busy(g,on,label){const b=g.querySelector('button[type=submit]');if(b){b.disabled=on;if(label)b.textContent=label}}

function showOffline(){const g=gate(`<h2 id="gt">Connexion impossible</h2><p>Le logiciel n’arrive pas à joindre la base de données. Vérifiez la connexion internet.</p><button class="btn big pri" id="gRetry">Réessayer</button>`);g.querySelector('#gRetry').onclick=boot}
async function showLogin(msg){let hasAdmin=true;try{const{data,error}=await sb.rpc('has_admin');if(error)throw error;hasAdmin=!!data}catch(e){return showOffline()}
 if(!hasAdmin)return showSetup();
 const g=gate(`<h2 id="gt">Connexion</h2><p>Entrez l’e-mail et le mot de passe de votre compte.</p><form class="form" id="gF"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><button type="submit" class="btn big acc">Se connecter</button><p class="gerr" role="alert"></p></form><p class="sm-t" style="margin:4px 0 0">Mot de passe oublié ? L’administrateur peut le changer dans Réglages, carte « Employés et accès ».</p>`);
 if(msg)err(g,msg);
 g.querySelector('#gF').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);err(g,'');busy(g,true,'Connexion…');
  try{const{error}=await sb.auth.signInWithPassword({email:String(f.get('email')).trim(),password:String(f.get('password'))});
   if(error){busy(g,false,'Se connecter');return err(g,/invalid/i.test(error.message)?'E-mail ou mot de passe incorrect.':/banned/i.test(error.message)?'Ce compte est désactivé.':'Connexion impossible : '+error.message)}
   const st=await loadProfile();if(st!=='ok'){await sb.auth.signOut();busy(g,false,'Se connecter');return err(g,'Ce compte est désactivé ou n’a pas accès au logiciel.')}
   enter()}catch(x){busy(g,false,'Se connecter');err(g,'Connexion impossible. Vérifiez internet.')}}}
function showSetup(){const g=gate(`<h2 id="gt">Première utilisation</h2><p>Créez le compte <b>administrateur</b> (le gérant). Vous ajouterez ensuite vos employés dans Réglages.</p><form class="form" id="gS"><label>Code d’installation (donné au gérant)<input name="code" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX"></label><label>Nom et prénom<input name="name" required autocomplete="name"></label><label>E-mail<input name="email" type="email" required autocomplete="username"></label><label>Mot de passe (8 caractères minimum)<input name="password" type="password" minlength="8" required autocomplete="new-password"></label><label>Confirmer le mot de passe<input name="password2" type="password" minlength="8" required autocomplete="new-password"></label><button type="submit" class="btn big acc">Créer le compte administrateur</button><p class="gerr" role="alert"></p></form>`);
 g.querySelector('#gS').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),email=String(f.get('email')).trim(),password=String(f.get('password'));err(g,'');
  if(password!==String(f.get('password2')))return err(g,'Les deux mots de passe ne sont pas identiques.');busy(g,true,'Création…');
  try{await fn({action:'bootstrap',code:String(f.get('code')).trim(),name:String(f.get('name')).trim(),email,password});const{error}=await sb.auth.signInWithPassword({email,password});if(error)throw error;
   if(await loadProfile()!=='ok')throw new Error('Compte créé, mais la connexion a échoué. Reconnectez-vous.');enter()}
  catch(x){busy(g,false,'Créer le compte administrateur');err(g,x.message)}}}

function userChip(){const side=document.querySelector('.side');if(!side||document.querySelector('.who'))return;
 const w=document.createElement('div');w.className='who';
 w.innerHTML=`<div class="who-t"><b>${esc(profile.name||profile.email)}</b><small>${esc(ROLE[profile.role]||'')}</small></div><button class="who-out" type="button" title="Se déconnecter" aria-label="Se déconnecter"><svg viewBox="0 0 24 24"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/></svg></button>`;
 side.insertBefore(w,side.querySelector('.foot'));
 w.querySelector('.who-out').onclick=async()=>{if(!confirm('Se déconnecter de Chumssd Gestion ?'))return;try{localStorage.removeItem('chumssd-cart')}catch(e){}await sb.auth.signOut();location.reload()}}
function enter(){if(entered)return;entered=true;const g=document.getElementById('gate');if(g)g.hidden=true;userChip();realtime();readyRes(db)}
async function boot(){try{const{data:{session}}=await sb.auth.getSession();if(session){const st=await loadProfile();if(st==='ok')return enter();if(st==='denied'){await sb.auth.signOut();return showLogin('Ce compte est désactivé ou n’a pas accès au logiciel.')}}showLogin()}catch(e){console.warn(e);showOffline()}}
sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT'&&entered)location.reload()});

/* ---------- Réglages : employés et accès (administrateur) ---------- */
window.chumssdTeam=async el=>{if(!el)return;if(!profile||profile.role!=='admin'){el.hidden=true;return}el.hidden=false;
 el.innerHTML=`<h2>Employés et accès</h2><p class="sm-t mute" style="margin-top:-4px">Chaque personne se connecte avec son e-mail et son mot de passe, sur Mac, Windows ou téléphone. Un <b>employé</b> vend, gère le stock et les clients. Un <b>administrateur</b> voit aussi les bénéfices, les rapports, les dépenses, les achats, les fournisseurs et les réglages.</p><div id="tmL"><p class="empty">Chargement…</p></div>
 <details class="rxd" style="margin-top:10px"><summary>+ Ajouter un compte</summary><form id="tmF" class="form" style="margin-top:10px"><div class="g2"><label>Nom et prénom<input name="name" required></label><label>E-mail (identifiant)<input name="email" type="email" required autocomplete="off"></label><label>Mot de passe (8 caractères min.)<input name="password" minlength="8" required autocomplete="new-password"></label><label>Rôle<select name="role"><option value="employee">Employé</option><option value="admin">Administrateur</option></select></label></div><div class="acts"><span class="sp"></span><button class="btn pri">Créer le compte</button></div></form></details>`;
 const list=async()=>{const box=el.querySelector('#tmL');if(!box)return;const{data,error}=await sb.from('profiles').select('id,name,email,role,active,created_at').order('created_at');
  if(error){box.innerHTML='<p class="empty">Liste indisponible.</p>';return}
  box.innerHTML=data.map(p=>`<details class="rxd tm-row" data-id="${esc(p.id)}"><summary><b>${esc(p.name||p.email)}</b><span class="tag ${p.role==='admin'?'acc':''}">${esc(ROLE[p.role])}</span>${p.active?'':'<span class="tag bad">Désactivé</span>'}${p.id===profile.id?'<span class="tag ok">Vous</span>':''}</summary>
   <form class="form tm-e" style="margin-top:10px"><p class="sm-t mute" style="margin:0">${esc(p.email)}</p><div class="g2"><label>Nom<input name="name" value="${esc(p.name)}"></label><label>Rôle<select name="role"><option value="employee"${p.role==='employee'?' selected':''}>Employé</option><option value="admin"${p.role==='admin'?' selected':''}>Administrateur</option></select></label><label>Nouveau mot de passe<input name="password" minlength="8" placeholder="Laisser vide pour ne pas changer" autocomplete="new-password"></label></div>
   ${p.id===profile.id?'':`<label class="chk"><input type="checkbox" name="active"${p.active?' checked':''}> Compte actif (décochez pour bloquer l’accès)</label>`}
   <div class="acts">${p.id===profile.id?'':'<button type="button" class="btn danger" data-del>Supprimer le compte</button>'}<span class="sp"></span><button class="btn pri">Enregistrer</button></div></form></details>`).join('')||'<p class="empty">Aucun compte.</p>'};
 el.querySelector('#tmF').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),b=e.target.querySelector('button');b.disabled=true;
  try{await fn({action:'create',name:f.get('name'),email:f.get('email'),password:f.get('password'),role:f.get('role')});e.target.reset();e.target.closest('details').open=false;note('Compte créé. Donnez l’e-mail et le mot de passe à la personne.');list()}catch(x){note(x.message,1)}finally{b.disabled=false}};
 el.querySelector('#tmL').addEventListener('submit',async e=>{e.preventDefault();const fm=e.target,id=fm.closest('[data-id]').dataset.id,f=new FormData(fm),b=fm.querySelector('button:not([type=button])');
  const body={action:'update',id,name:String(f.get('name')||''),role:f.get('role')};if(fm.querySelector('[name=active]'))body.active=f.get('active')==='on';const pw=String(f.get('password')||'');if(pw)body.password=pw;
  b.disabled=true;try{await fn(body);note('Compte enregistré');if(id===profile.id&&body.role!==profile.role){location.reload();return}list()}catch(x){note(x.message,1)}finally{b.disabled=false}});
 el.querySelector('#tmL').addEventListener('click',async e=>{const d=e.target.closest('[data-del]');if(!d)return;const id=d.closest('[data-id]').dataset.id;
  if(!confirm('Supprimer définitivement ce compte ? Les ventes déjà enregistrées restent.'))return;try{await fn({action:'delete',id});note('Compte supprimé');list()}catch(x){note(x.message,1)}});
 list()};

window.claude={use:async n=>{if(n==='db')return ready;if(n==='downloads')return downloads;
 if(n==='user'){await ready;return{can:async()=>true,canEdit:async()=>!!profile&&profile.role==='admin'}}
 if(n==='desktop')return desktop;return null}};
boot();
})();
