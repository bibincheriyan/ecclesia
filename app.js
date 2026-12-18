"use strict";
const API='https://uxbvhyujzyoforjnoibn.supabase.co';
const KEY='sb_publishable_j7Byxt3b2iknaBtZV-HRkg_njYHHrLZ';
const SESSION_KEY='ecclesia-auth-v1';
const menu=$('menu'),modal=$('modal'),dialog=$('dialog');
let session=null,user=null,rows=[],refreshFlight=null,noticeTimer,modalPreviousFocus=null,mediaUrls=[],pendingAction=null;
try{session=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null')}catch{}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
const https=(v,host)=>{try{const u=new URL(v);return u.protocol==='https:'&&(!host||u.hostname===host)?u.href:''}catch{return ''}};
// Linked photographs are loaded by the viewer, never fetched by our backend.
function photoURL(value){
 const v=String(value||'').trim();
 if(v.length>2000||/[\\\s\u0000-\u001f\u007f]/.test(v))return '';
 try{const u=new URL(v),h=u.hostname;
 if(u.protocol!=='https:'||u.username||u.password||u.port||!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(h)||/\.(local|localhost|lan|home|internal|test|invalid|example|onion)$/i.test(h))return '';
 return u.href.length<=2000?u.href:''
 }catch{return ''}
}
const titleCase=s=>String(s||'').replace(/^./,c=>c.toUpperCase());
function notice(message,sticky=false){clearTimeout(noticeTimer);$('status').textContent=message;if(!sticky)noticeTimer=setTimeout(()=>{$('status').textContent=''},6500)}
function setSession(s){session=s?.access_token?s:null;try{if(session)sessionStorage.setItem(SESSION_KEY,JSON.stringify(session));else sessionStorage.removeItem(SESSION_KEY)}catch{}}
async function request(path,opt={},useSession=true,retry=true){
 if(useSession&&session?.expires_at&&session.expires_at*1000<Date.now()+45000&&!path.startsWith('/auth/v1/token'))await refreshSession();
 const headers=new Headers(opt.headers||{});headers.set('apikey',KEY);if(useSession&&session?.access_token)headers.set('Authorization','Bearer '+session.access_token);
 if(opt.body&&typeof opt.body==='string'&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
 const response=await fetch(API+path,{...opt,headers,cache:'no-store',referrerPolicy:'no-referrer'});
 if(response.status===401&&useSession&&session&&retry&&!path.startsWith('/auth/')){await refreshSession();return request(path,opt,useSession,false)}
 if(!response.ok){const err=await response.json().catch(()=>({}));throw Error(err.msg||err.message||err.error_description||err.error||('Request failed ('+response.status+')'))}
 if(opt.raw)return response;
 if(response.status===204)return null;let t=await response.text();return t?JSON.parse(t):null
}
const auth=(path,body,opt={})=>request('/auth/v1/'+path,{method:opt.method||'POST',body:body===undefined?undefined:JSON.stringify(body)},!!opt.signed,false);
const rpc=(name,args={})=>request('/rest/v1/rpc/ecclesia_'+name,{method:'POST',body:JSON.stringify(args)});
async function refreshSession(){
 if(!session?.refresh_token)throw Error('Please sign in again.');
 if(!refreshFlight)refreshFlight=(async()=>{try{let s=await auth('token?grant_type=refresh_token',{refresh_token:session.refresh_token});setSession(s);return s}catch(e){setSession(null);admin=false;user=null;throw Error('Session expired. Please sign in again.')}finally{refreshFlight=null}})();
 return refreshFlight
}
function redirectURL(){return location.origin+location.pathname}
async function establishIdentity(){
 if(!session){user=null;admin=false;return}
 try{user=await auth('user',undefined,{method:'GET',signed:true});admin=!!(await rpc('is_admin'))}
 catch(e){user=null;admin=false;setSession(null);notice('Please sign in again.')}
 $('account').setAttribute('aria-label',user?'Account and settings':'Sign in or create account');
}
async function list(table,query=''){
 const all=[];for(let offset=0;offset<100000;offset+=500){
  const result=await request('/rest/v1/ecclesia_'+table+'?select=*'+query+'&limit=500&offset='+offset);
  all.push(...result);if(result.length<500)return all
 }throw Error('Too many records to load in a single view')
}
function normalize(row){
 const d=row.details||{};
 return {id:row.id,type:row.kind,title:row.title,date:row.date_label,year:Number(d.year??row.sort_year),description:row.description||'',status:row.evidence,sourceList:row.sources||[],sources:(row.sources||[]).join('\n'),branch:d.branch||'root',layer:d.layer==='world'?'world':'',major:d.major!==false,rank:row.kind==='schism'?1:d.major!==false?2:7,office:d.office||'',born:d.born||'',death:d.death||'',life:d.life||[],media:d.media||[],children:d.children||[],associations:d.associations||[],revision:row.revision,archived:row.archived,raw:row}
}
function rebuild(){
 data.branches=[{id:'root',name:'Christian history',x:0,start:-10000}];
 data.records=rows.filter(r=>!r.archived).map(normalize);
 for(let r of data.records.filter(r=>r.type==='schism').sort((a,b)=>a.year-b.year)){
  const parent=data.branches.find(b=>b.id===r.branch);if(!parent)continue;
  r.children.forEach((name,i)=>data.branches.push({id:r.id+':'+(i+1),name,parent:parent.id,start:r.year,x:parent.x+(i-(r.children.length-1)/2)*250}))
 }
 if(!data.branches.some(b=>b.id===focusBranch))focusBranch=null;render()
}
async function loadRecords({quiet=false}={}){
 try{rows=await list('records','&order=sort_year.asc,id.asc'+(admin?'':'&archived=eq.false'));rebuild();if(!quiet&&rows.length===0)notice('Timeline is empty. Sign in to contribute.')}
 catch(e){notice('Could not load timeline: '+e.message,true)}
}
function closeMenu(){menu.hidden=true;$('add').setAttribute('aria-expanded','false')}
function closePanel(){panel.hidden=true;for(let url of mediaUrls)URL.revokeObjectURL(url);mediaUrls=[]}
function closeModal(){modal.hidden=true;dialog.replaceChildren();modalPreviousFocus?.focus?.();modalPreviousFocus=null}
function openForm(html){closePanel();if(modal.hidden)modalPreviousFocus=document.activeElement;dialog.innerHTML='<button type="button" class="close" aria-label="Close dialogue">×</button>'+html;dialog.firstElementChild.onclick=closeModal;modal.hidden=false;dialog.setAttribute('aria-labelledby','dialogTitle');let h=dialog.querySelector('h1');if(h)h.id='dialogTitle';requestAnimationFrame(()=>dialog.querySelector('input:not([type=file]),button:not(.close)')?.focus())}
function error(msg){const out=$('formError');if(out)out.textContent=msg;else notice(msg,true)}
function busy(button,fn){return async e=>{e?.preventDefault?.();if(button.disabled)return;button.disabled=true;try{await fn(e)}catch(err){error(err.message||String(err))}finally{button.disabled=false}}}
function requireUser(action){if(user){action();return}pendingAction=action;authDialog('login')}
$('add').onclick=()=>{menu.hidden=!menu.hidden;$('add').setAttribute('aria-expanded',String(!menu.hidden))};
menu.onclick=e=>{let t=e.target.closest('[data-type]')?.dataset.type;if(t){closeMenu();requireUser(()=>form(t))}};
$('account').onclick=()=>user?account():authDialog('login');
modal.onclick=e=>{if(e.target===modal)closeModal()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();if(!modal.hidden)closeModal();else closePanel()}if(e.key==='Tab'&&!modal.hidden){const fs=[...dialog.querySelectorAll('button,input,select,textarea,a[href]')].filter(v=>!v.disabled&&v.offsetParent!==null);const first=fs[0],last=fs.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}});
document.addEventListener('click',e=>{if(!$('tools').contains(e.target))closeMenu();if(!panel.hidden&&!panel.contains(e.target)&&!e.target.closest('[cursor="pointer"]')&&!modal.contains(e.target))closePanel();if(!$('explore').contains(e.target))$('results').hidden=true});
function authDialog(mode='login'){
 const title={login:'Sign in',signup:'Create account',recover:'Reset password',newPassword:'Choose a new password'}[mode];
 openForm(`<h1>${title}</h1><p class="muted">${mode==='signup'?'Create an account to contribute to the shared timeline. Verify your email before submitting.':mode==='recover'?'We will send a password reset link to your registered email.':mode==='newPassword'?'Use at least 12 characters.':'Sign in to contribute or manage your submissions.'}</p><form id="authForm">
 ${mode!=='newPassword'?'<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254">':''}
 ${mode==='signup'?'<label for="display">Display name</label><input id="display" name="display" autocomplete="name" maxlength="100" required>':''}
 ${mode!=='recover'?'<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="'+(mode==='login'?'current-password':'new-password')+'" minlength="'+(mode==='login'?1:12)+'" maxlength="128" required>':''}
 <p id="formError" class="error" role="alert"></p><div class="actions"><button type="submit" id="authSubmit">${title}</button></div></form><div class="row">${mode==='login'?'<button id="signup" class="secondary">Create account</button><button id="forgot" class="secondary">Forgot password?</button>':mode==='newPassword'?'':'<button id="backLogin" class="secondary">Back to sign in</button>'}</div>`);
 $('signup')?.addEventListener('click',()=>authDialog('signup'));$('forgot')?.addEventListener('click',()=>authDialog('recover'));$('backLogin')?.addEventListener('click',()=>authDialog('login'));
 $('authForm').onsubmit=busy($('authSubmit'),async()=>{
  error('');let f=Object.fromEntries(new FormData($('authForm')));
  if(mode==='signup'){const result=await auth('signup?redirect_to='+encodeURIComponent(redirectURL()),{email:f.email,password:f.password,data:{display_name:f.display.trim()}});if(result.access_token){setSession(result);await establishIdentity();if(!user)throw Error('Please confirm your email and sign in.');await loadRecords({quiet:true});closeModal();notice('Account created.');if(pendingAction){let a=pendingAction;pendingAction=null;a()}}else{authDialog('login');notice('Check your email for the confirmation link before signing in.',true)}}
  else if(mode==='recover'){await auth('recover?redirect_to='+encodeURIComponent(redirectURL()),{email:f.email});authDialog('login');notice('If the account exists, check your email for a reset link.',true)}
  else if(mode==='newPassword'){await request('/auth/v1/user',{method:'PUT',body:JSON.stringify({password:f.password})});closeModal();notice('Password updated.')}
  else{setSession(await auth('token?grant_type=password',{email:f.email,password:f.password}));await establishIdentity();if(!user)throw Error('Unable to verify account.');await loadRecords({quiet:true});closeModal();notice('Signed in.');if(pendingAction){let a=pendingAction;pendingAction=null;a()}}
 });
}
function parseDate(input){
 const s=String(input).trim();let m=s.match(/^(\d{1,5})\s*(BCE|BC|CE|AD)$/i);
 if(m){let n=Number(m[1]);if(n===0)throw Error('Use a non-zero BCE or CE year');return /BCE|BC/i.test(m[2])?1-n:n}
 m=s.match(/^(-?\d{1,5})(?:-(\d{2})(?:-(\d{2}))?)?$/);
 if(!m)throw Error('Use a year (325, 44 BCE) or date (2026-12-19).');
 let y=Number(m[1]);if(y<-10000||y>10000)throw Error('Choose a year from 10001 BCE to 10000 CE.');
 if(!m[2])return y;
 let mo=Number(m[2]),day=Number(m[3]||1),d=new Date(0),start=new Date(0),next=new Date(0);
 d.setUTCFullYear(y,mo-1,day);d.setUTCHours(0,0,0,0);start.setUTCFullYear(y,0,1);start.setUTCHours(0,0,0,0);next.setUTCFullYear(y+1,0,1);next.setUTCHours(0,0,0,0);
 if(d.getUTCFullYear()!==y||d.getUTCMonth()!==mo-1||d.getUTCDate()!==day)throw Error('Invalid calendar date.');
 return y+(d-start)/(next-start)
}
function branchOptions(selected='root'){return data.branches.map(b=>`<option value="${esc(b.id)}" ${b.id===selected?'selected':''}>${esc(b.name)}</option>`).join('')}
function payloadFrom(r){return {kind:r.type,title:r.title,date_label:r.date,sort_year:Math.floor(r.year),description:r.description||'',evidence:r.status||'unverified',sources:r.sourceList||[],details:{year:r.year,branch:r.branch||'root',layer:r.layer==='world'?'world':'church',major:r.major!==false,office:r.office||'',born:r.born||'',death:r.death||'',life:r.life||[],media:r.media||[],children:r.children||[],associations:r.associations||[]},...(r.revision?{expected_revision:r.revision}:{})}}
function branchActive(id,year){const b=data.branches.find(b=>b.id===id);return b&&(b.id==='root'||b.start<=year)&&!data.branches.some(c=>c.parent===id&&c.start<year)}
function form(type,r={},reviewSubmission=null){
 let immutable=type==='schism'&&r.raw&&r.id;let oldMedia=[...(r.media||[])];
 openForm(`<h1>${reviewSubmission?'Review and edit':r.id?'Edit':'Add'} ${type==='person'?'profile':type}</h1><p class="muted">${admin?'Editorial publication requires valid sources and branch dates.':'Your submission will be reviewed before it appears publicly.'}</p>
 <form id="recordForm"><label for="title">${type==='person'?'Full name':'Title'}</label><input id="title" name="title" maxlength="250" required value="${esc(r.title)}">
 <div class="formrow"><div><label for="date">${type==='person'?'Assuming office / consecration date':'Date'}</label><input id="date" name="date" required maxlength="100" placeholder="325 or 2026-12-19" value="${esc(r.date||'')}" ${immutable?'readonly':''}></div><div><label for="major">Importance</label><select id="major" name="major"><option value="yes" ${r.major!==false?'selected':''}>Major</option><option value="no" ${r.major===false?'selected':''}>Minor</option></select></div></div>
 ${type==='event'?'<label for="layer">Timeline layer</label><select id="layer" name="layer"><option value="church">Christian history</option><option value="world" '+(r.layer==='world'?'selected':'')+'>World history</option></select>':''}
 <div id="branchField"><label for="branch">${type==='schism'?'Parent branch':'Church branch'}</label><select id="branch" name="branch" ${immutable?'disabled':''}>${branchOptions(r.branch)}</select></div>
 ${type==='person'?`<label for="office">Office / title</label><input id="office" name="office" value="${esc(r.office)}" maxlength="250"><div class="formrow"><div><label for="born">Born</label><input id="born" name="born" value="${esc(r.born)}" placeholder="Year or date"></div><div><label for="death">Death</label><input id="death" name="death" value="${esc(r.death)}" placeholder="Year or date"></div></div><label>Life events</label><div id="life"></div><button type="button" id="moreLife">+ Life event</button>`:''}
 ${type==='schism'?`<label for="children">Resulting branches (one per line)</label><textarea id="children" name="children" required rows="4" placeholder="Branch name&#10;Branch name">${esc((r.children||[]).join('\n'))}</textarea><p class="small">Every child receives an equal share of the parent ribbon. ${immutable?'Published divisions retain their existing date, parent and child count.':''}</p>`:''}
 <label for="description">Description</label><textarea id="description" name="description" maxlength="20000" rows="5">${esc(r.description)}</textarea>
 <label for="sources">Sources (one HTTPS link per line)</label><textarea id="sources" name="sources" rows="3" placeholder="https://…">${esc((r.sourceList||[]).join('\n'))}</textarea>
 <label for="evidence">Evidence</label><select id="evidence" name="evidence">${['unverified','traditional','disputed',...(admin?['verified']:[])].map(v=>`<option ${v===r.status?'selected':''} value="${v}">${titleCase(v)}</option>`).join('')}</select>
 <fieldset class="photo-editor"><legend>Photos <span id="photoCount" class="muted"></span></legend><div id="existingMedia"></div>
 <div class="photo-upload"><label for="photoFiles">Upload photos</label><input id="photoFiles" type="file" accept="image/jpeg,image/png,image/webp" multiple aria-label="Upload photos"><p class="small">JPEG, PNG or WebP · 2 MB per photo.</p><label for="photoCredit">Credit and license for uploads</label><input id="photoCredit" maxlength="500" placeholder="Photographer / source, license"></div>
 <button type="button" class="secondary" id="togglePhotoLink" aria-expanded="false" aria-controls="photoLinkEditor">+ Add photo URL</button>
 <div id="photoLinkEditor" hidden>
 <label for="photoURL">Direct image URL</label><input id="photoURL" type="text" inputmode="url" autocomplete="off" maxlength="2000" placeholder="https://example.org/photo.jpg">
 <label for="photoPage">Source page URL (optional)</label><input id="photoPage" type="text" inputmode="url" autocomplete="off" maxlength="2000" placeholder="https://example.org/archive">
 <label for="linkCaption">Caption (optional)</label><input id="linkCaption" maxlength="500" placeholder="Describe the photograph">
 <label for="linkCredit">Photographer / source and license</label><input id="linkCredit" maxlength="500" placeholder="Author, archive, license or permission">
 <p class="small">Linked images stay on their original website. Use a public HTTPS image link you have permission to display.</p>
 <div class="row"><button type="button" id="savePhotoLink">Add linked photo</button><button type="button" class="secondary" id="cancelPhotoLink">Cancel link</button></div><p class="error" id="linkError" role="alert"></p></div></fieldset>
 <p id="formError" class="error" role="alert"></p><div class="actions"><button type="button" id="cancelForm">Cancel</button><button id="submitRecord" type="submit">${admin?'Publish':'Submit for review'}</button></div></form>`);
 function mediaList(){
  const box=$('existingMedia');box.replaceChildren();$('photoCount').textContent=(oldMedia.length+$('photoFiles').files.length)+' / 10';
  oldMedia.forEach((m,i)=>{let line=document.createElement('div');line.className='photo-item';let label=document.createElement('div'),name=document.createElement('span'),kind=document.createElement('small');name.textContent=m.caption||m.credit||'Photograph';kind.textContent=m.path?'Uploaded':'Linked · '+(photoURL(m.url)?new URL(photoURL(m.url)).hostname:'Image URL');label.append(name,kind);let b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Remove';b.setAttribute('aria-label','Remove photo '+(i+1));b.onclick=()=>{oldMedia.splice(i,1);mediaList()};line.append(label,b);box.append(line)})
 }
 const linkFields=['photoURL','photoPage','linkCaption','linkCredit'];
 function closeLink(){for(let id of linkFields)$(id).value='';$('linkError').textContent='';$('photoLinkEditor').hidden=true;$('togglePhotoLink').setAttribute('aria-expanded','false')}
 function addLink(){
  let url=photoURL($('photoURL').value),page=$('photoPage').value.trim()?photoURL($('photoPage').value):url,caption=$('linkCaption').value.trim(),credit=$('linkCredit').value.trim();
  if(!url||!page)throw Error('Use a public HTTPS image and source link, without login credentials, IP addresses or special ports.');
  if(!credit)throw Error('Enter the photographer, source and license or permission.');
  if(oldMedia.some(m=>m.url===url))throw Error('This image is already linked.');
  if(oldMedia.length+$('photoFiles').files.length>=10)throw Error('Maximum 10 photographs per record.');
  oldMedia.push({url,page,credit,caption});closeLink();mediaList();
 }
 $('photoFiles').onchange=mediaList;
 $('togglePhotoLink').onclick=()=>{$('photoLinkEditor').hidden=false;$('togglePhotoLink').setAttribute('aria-expanded','true');$('photoURL').focus()};
 $('cancelPhotoLink').onclick=closeLink;
 $('savePhotoLink').onclick=()=>{try{addLink()}catch(e){$('linkError').textContent=e.message}};
 mediaList();
 const layer=$('layer');if(layer){const change=()=>{$('branchField').hidden=layer.value==='world'};layer.onchange=change;change()}
 if(type==='person'){
  const addLife=(l={})=>{let div=document.createElement('div');div.className='life';div.innerHTML=`<input aria-label="Life event date" class="ld" value="${esc(l.date)}" placeholder="Date" maxlength="100"><input aria-label="Life event title" class="lt" value="${esc(l.title)}" placeholder="Event" maxlength="250"><button type="button" aria-label="Remove life event">×</button>`;div.querySelector('button').onclick=()=>div.remove();$('life').append(div)};
  $('moreLife').onclick=()=>addLife();(r.life||[]).forEach(addLife)
 }
 $('cancelForm').onclick=()=>reviewSubmission?adminPage('queue'):closeModal();
 $('recordForm').onsubmit=busy($('submitRecord'),async()=>{
  error('');const v=Object.fromEntries(new FormData($('recordForm'))),year=parseDate(v.date),branch=immutable?r.branch:v.branch;
  if(!v.title.trim())throw Error('Title is required.');if(v.layer!=='world'&&!branchActive(branch,year))throw Error('Select a branch that exists on this date.');
  if(type==='person'){if(v.born&&parseDate(v.born)>year)throw Error('Birth must precede office date.');if(v.death&&parseDate(v.death)<year)throw Error('Death must follow office date.')}
  let children=type==='schism'?v.children.split('\n').map(s=>s.trim()).filter(Boolean):[];
  if(type==='schism'&&(children.length<2||children.length>8||new Set(children.map(s=>s.toLowerCase())).size!==children.length))throw Error('Enter 2–8 distinct resulting branch names.');
  if(immutable&&children.length!==r.children.length)throw Error('Changing the child count would invalidate existing branch references.');
  if(type==='schism'&&!r.id&&data.branches.some(b=>b.parent===branch))throw Error('This parent already divides. Choose a descendant.');
  let sources=v.sources.split('\n').map(x=>x.trim()).filter(Boolean);if(sources.length>20||sources.some(x=>!https(x)))throw Error('Use up to 20 HTTPS source links.');
  if(v.evidence==='verified'&&!sources.length)throw Error('Verified records need a source.');
  let life=type==='person'?[...$('life').children].map(el=>({date:el.querySelector('.ld').value.trim(),title:el.querySelector('.lt').value.trim()})).filter(l=>l.date||l.title):[];
  for(let l of life){if(!l.title)throw Error('Every life event needs a title.');parseDate(l.date)}
  if(!$('photoLinkEditor').hidden&&linkFields.some(id=>$(id).value.trim()))addLink();
  let files=[...$('photoFiles').files],credit=$('photoCredit').value.trim();if(files.length&&!credit)throw Error('Enter photographer credit and license.');
  if(files.length+oldMedia.length>10)throw Error('Maximum 10 photographs per record.');
  for(let file of files)if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2097152)throw Error('Choose JPEG, PNG or WebP photos under 2 MB.');
  const media=[...oldMedia];for(let file of files){let ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type],path=user.id+'/'+crypto.randomUUID()+'.'+ext;await request('/storage/v1/object/ecclesia-photos/'+path,{method:'POST',body:file,headers:{'Content-Type':file.type,'x-upsert':'false'}});media.push({path,credit,caption:file.name})}
  let rec={...r,type,title:v.title.trim(),date:v.date.trim(),year,branch:v.layer==='world'?'root':branch,layer:v.layer==='world'?'world':'',major:v.major==='yes',description:v.description.trim(),status:v.evidence,sourceList:sources,office:v.office||'',born:v.born||'',death:v.death||'',life,media,children,associations:v.layer==='world'?(r.associations||[]):[]};
  const p=payloadFrom(rec);
  let published;
  if(reviewSubmission)published=await rpc('review',{submission:reviewSubmission.id,decision:'approved',note:'Reviewed and edited',replacement:p});
  else{let sid=await rpc('submit',{p,target:r.id||null});if(admin){try{published=await rpc('review',{submission:sid,decision:'approved',note:'Published by administrator'})}catch(e){throw Error('Saved in review queue; not published. '+e.message)}}}
  await loadRecords({quiet:true});closeModal();notice(admin?'Published to the shared timeline.':'Submitted for editorial review.');if(published){const row=data.records.find(v=>v.id===published);if(row)jump(row)}
 });
}
function renderMedia(container,media){
 for(let m of media||[]){const figure=document.createElement('figure'),img=document.createElement('img'),caption=document.createElement('figcaption');img.loading='lazy';img.alt=m.caption||'Historical photograph';img.referrerPolicy='no-referrer';caption.textContent=(m.caption?m.caption+' · ':'')+(m.credit||'');figure.append(img,caption);container.append(figure);
  if(m.path){request('/storage/v1/object/authenticated/ecclesia-photos/'+m.path,{raw:true}).then(res=>res.blob()).then(blob=>{if(!figure.isConnected)return;let u=URL.createObjectURL(blob);mediaUrls.push(u);img.src=u}).catch(()=>{img.remove();caption.append(' · Photo unavailable')})}
  else {
   const url=photoURL(m.url),source=photoURL(m.page)||url;if(!url){img.remove();caption.append(' · Invalid photograph link');continue}
   const host=new URL(url).hostname;figure.classList.add('linked-photo');
   img.onerror=()=>{img.remove();caption.append(' · Image unavailable; the original website may have moved or blocked it.')};
   const a=document.createElement('a');a.href=source;a.target='_blank';a.rel='noopener noreferrer';a.textContent=' · Source ('+new URL(source).hostname+')';caption.append(a);
   if(host==='upload.wikimedia.org'){img.src=url}
   else{img.hidden=true;const load=document.createElement('button');load.type='button';load.className='photo-load';load.textContent='Load photo from '+host;load.title='The external site will receive your IP address. No ECCLESIA image storage is used.';load.onclick=()=>{load.remove();img.hidden=false;img.src=url};figure.insertBefore(load,img)}
  }
 }
}
function openPanel(html){closePanel();panel.innerHTML='<button class="close" aria-label="Close details">×</button>'+html;panel.firstElementChild.onclick=closePanel;panel.hidden=false}
function details(r){
 let current=data.records.find(x=>x.id===r.id)||r;
 openPanel(`<p class="tag">${esc(current.layer==='world'?'World history':current.type==='person'?'Profile':current.type==='schism'?'Division':'Church history')} · ${esc(titleCase(current.status))}</p><div class="yearHero">${esc(current.date)}</div><h1>${esc(current.title)}</h1>${current.office?'<p>'+esc(current.office)+'</p>':''}<p class="description">${esc(current.description)}</p>${current.born||current.death?'<p>Born: '+esc(current.born||'—')+' · Died: '+esc(current.death||'—')+'</p>':''}${current.life.map(l=>'<p>'+esc(l.date)+' — '+esc(l.title)+'</p>').join('')}${current.children.length?'<h3>Resulting branches</h3><ul>'+current.children.map(c=>'<li>'+esc(c)+'</li>').join('')+'</ul>':''}<div id="detailMedia"></div>${current.sourceList.length?'<h3>Sources</h3><ul>'+current.sourceList.filter(x=>https(x)).map(x=>'<li><a href="'+esc(https(x))+'" target="_blank" rel="noopener noreferrer">'+esc(x)+'</a></li>').join('')+'</ul>':'<p class="muted">No source recorded.</p>'}<button id="share">Copy link</button> <button id="editRecord">${admin?'Edit':'Suggest correction'}</button>${admin?'<button id="archive">Archive</button>':''}${admin&&current.layer==='world'?'<button id="associate">Associate with church</button>':''}`);
 renderMedia($('detailMedia'),current.media);$('editRecord').onclick=()=>requireUser(()=>form(current.type,current));$('share').onclick=async()=>{let url=redirectURL()+'#'+encodeURIComponent(current.id);try{await navigator.clipboard.writeText(url);notice('Link copied.')}catch{prompt('Copy this link:',url)}};$('archive')?.addEventListener('click',()=>archiveDialog(current,true));$('associate')?.addEventListener('click',()=>associateDialog(current))
}
function archiveDialog(r,archive){openForm(`<h1>${archive?'Archive':'Restore'} record</h1><p>${esc(r.title)}</p><p class="muted">${archive?'Archived records remain in the database and can be restored. A division with dependent branches or records cannot be archived.':'The record will return to the public timeline.'}</p><form id="archiveForm"><label for="reason">Reason</label><textarea id="reason" required maxlength="2000"></textarea><p id="formError" class="error"></p><div class="actions"><button type="submit" id="doArchive">${archive?'Archive':'Restore'}</button></div></form>`);$('archiveForm').onsubmit=busy($('doArchive'),async()=>{await rpc('archive',{record_id:r.id,archive,reason:$('reason').value.trim()});await loadRecords({quiet:true});closeModal();notice(archive?'Archived.':'Restored.');if(!archive)adminPage('archive')})}
async function saveAssociation(r,associations){if(!admin)throw Error('Administrator required');let p=payloadFrom({...r,associations});let sid=await rpc('submit',{p,target:r.id});await rpc('review',{submission:sid,decision:'approved',note:'Updated church associations'});await loadRecords({quiet:true});notice('Church association updated.')}
function associateDialog(r){let ids=new Set(r.associations||[]);openForm(`<h1>Church associations</h1><p>${esc(r.title)} · ${esc(r.date)}</p><p class="muted">The original world event stays on its own timeline. Select the churches connected to it.</p><form id="assocForm"><div id="assocOptions"></div><p class="error" id="formError"></p><div class="actions"><button type="submit" id="saveAssoc">Save associations</button></div></form>`);for(let b of data.branches.filter(b=>branchActive(b.id,r.year))){let row=document.createElement('div');row.className='inline-check';let check=document.createElement('input');check.type='checkbox';check.value=b.id;check.id='assoc-'+b.id;check.checked=ids.has(b.id);let lab=document.createElement('label');lab.htmlFor=check.id;lab.textContent=b.name;row.append(check,lab);$('assocOptions').append(row)}$('assocForm').onsubmit=busy($('saveAssoc'),async()=>{await saveAssociation(r,[...$('assocOptions').querySelectorAll('input:checked')].map(i=>i.value));closeModal()})}
let editorialDrag=null;
svg.addEventListener('pointerdown',e=>{const id=e.target.closest('[data-world]')?.dataset.world;if(admin&&id)editorialDrag={id,x:e.clientX,y:e.clientY}},true);
window.addEventListener('pointerup',async e=>{if(!editorialDrag)return;let d=editorialDrag;editorialDrag=null;if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;let r=data.records.find(a=>a.id===d.id),b=data.branches.find(a=>a.id===document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-branch]')?.dataset.branch);if(!r)return;try{if(b){if(!branchActive(b.id,r.year))throw Error('This church branch does not exist on the event date.');await saveAssociation(r,[...new Set([...r.associations,b.id])])}else associateDialog(r)}catch(err){notice(err.message,true)}});
window.addEventListener('pointercancel',()=>editorialDrag=null);
function jump(r){k=Math.max(k,1);tx+=svg.clientWidth/2-(lastPositions.get(r.branch)??tx);ty=svg.clientHeight*.45-Y(r.year)*k;render();details(r)}
$('lenses').onclick=e=>{let b=e.target.closest('[data-lens]');if(!b)return;lens=b.dataset.lens;for(let t of $('lenses').children)t.setAttribute('aria-pressed',String(t===b));render()};
$('search').oninput=()=>{let q=$('search').value.trim().toLowerCase(),res=$('results');res.replaceChildren();res.hidden=!q;if(!q)return;let matches=data.records.filter(r=>(r.title+' '+r.date+' '+r.description).toLowerCase().includes(q)).slice(0,40);for(let r of matches){let b=document.createElement('button');b.textContent=r.date+' · '+r.title;b.onclick=()=>{res.hidden=true;jump(r)};res.append(b)}if(!matches.length){let b=document.createElement('button');let y;try{y=parseDate(q)}catch{}b.textContent=Number.isFinite(y)?'Go to '+yearLabel(y):'No matching records';b.disabled=!Number.isFinite(y);b.onclick=()=>{ty=svg.clientHeight*.45-Y(y)*k;render();res.hidden=true};res.append(b)}};
async function account(){
 openForm(`<h1>Account</h1><p>${esc(user.user_metadata?.display_name||user.email)}<br><span class="muted">${esc(user.email)} · ${admin?'Administrator':'Contributor'}</span></p><div class="row"><button id="mySubs">My contributions</button>${admin?'<button class="primary" id="adminTools">Editorial desk</button>':''}<button id="settings">Settings</button><button id="logout">Sign out</button></div>`);
 $('mySubs').onclick=()=>myContributions();$('adminTools')?.addEventListener('click',()=>adminPage('queue'));$('settings').onclick=()=>settings();$('logout').onclick=busy($('logout'),async()=>{try{await auth('logout',undefined,{signed:true})}finally{setSession(null);user=null;admin=false;pendingAction=null;await loadRecords({quiet:true});closeModal();notice('Signed out.')}});
}
function settings(){
 openForm(`<h1>Account settings</h1><form id="settingsForm"><label for="displayName">Display name</label><input id="displayName" value="${esc(user.user_metadata?.display_name||'')}" maxlength="100" required><p class="small">Your email is ${esc(user.email)}. Administrator privileges are assigned independently.</p><p id="formError" class="error"></p><div class="actions"><button type="button" id="passwordReset">Reset password</button><button id="saveSettings" type="submit">Save</button></div></form>`);
 $('settingsForm').onsubmit=busy($('saveSettings'),async()=>{user=await request('/auth/v1/user',{method:'PUT',body:JSON.stringify({data:{display_name:$('displayName').value.trim()}})});notice('Settings saved.');account()});
 $('passwordReset').onclick=busy($('passwordReset'),async()=>{await auth('recover?redirect_to='+encodeURIComponent(redirectURL()),{email:user.email});notice('Check your email for a password reset link.',true)});
}
function draftRecord(s){let r=normalize({id:s.target_id,kind:s.payload.kind,title:s.payload.title,date_label:s.payload.date_label,sort_year:s.payload.sort_year,description:s.payload.description,evidence:s.payload.evidence,sources:s.payload.sources,details:s.payload.details,revision:s.payload.expected_revision,archived:false});if(!s.target_id){r.id=null;r.raw=null}return r}
async function myContributions(){
 openForm('<h1>My contributions</h1><div id="myList" aria-live="polite">Loading…</div><div class="actions"><button id="returnAccount">Back</button></div>');$('returnAccount').onclick=account;
 try{let listRows=await list('submissions','&author_id=eq.'+user.id+'&order=created_at.desc,id.asc');if(!$('myList'))return;const box=$('myList');box.replaceChildren();if(!listRows.length)box.textContent='No contributions yet.';for(let s of listRows){let row=document.createElement('div');row.className='entry';row.innerHTML=`<h3>${esc(s.payload.title)}</h3><p>${esc(s.payload.date_label)} · ${esc(titleCase(s.status))}</p>${s.review_note?'<p class="muted">'+esc(s.review_note)+'</p>':''}`;if(s.status==='returned'||s.status==='rejected'){let b=document.createElement('button');b.textContent='Revise and resubmit';b.onclick=()=>{let r=draftRecord(s);if(s.target_id){let current=data.records.find(x=>x.id===s.target_id);if(current)r.revision=current.revision}form(r.type,r)};row.append(b)}box.append(row)}}catch(e){if($('myList'))$('myList').textContent=e.message}
}
async function adminPage(tab='queue'){
 if(!admin)return;
 openForm(`<h1>Editorial desk</h1><div class="tabs" id="adminTabs">${[['queue','Review queue'],['archive','Archive'],['backup','Import / Export'],['history','Audit log']].map(([v,t])=>`<button data-tab="${v}" aria-pressed="${v===tab}">${t}</button>`).join('')}</div><div id="adminContent">Loading…</div><p class="error" id="formError"></p>`);
 $('adminTabs').onclick=e=>{let t=e.target.closest('[data-tab]');if(t)adminPage(t.dataset.tab)};
 const box=$('adminContent');
 try{
 if(tab==='queue'){
  const subs=await list('submissions','&status=eq.pending&order=created_at.asc,id.asc');if(!box.isConnected)return;box.replaceChildren();if(!subs.length)box.textContent='No submissions awaiting review.';
  for(let s of subs){let r=draftRecord(s),entry=document.createElement('div');entry.className='entry';entry.innerHTML=`<h3>${esc(r.title)}</h3><p class="muted">${esc(r.date)} · ${esc(r.type)} · ${s.target_id?'Correction':'New entry'} · ${esc(titleCase(r.status))}</p><p class="description">${esc(r.description)}</p>${r.children.length?'<p>Branches: '+esc(r.children.join(' · '))+'</p>':''}${r.sourceList.filter(x=>https(x)).map(x=>'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(https(x))+'">'+esc(x)+'</a></p>').join('')}<div class="reviewMedia"></div><div class="row"></div>`;box.append(entry);renderMedia(entry.querySelector('.reviewMedia'),r.media);let actions=entry.querySelector('.row');for(let [decision,label] of [['approved','Approve'],['edit','Edit & approve'],['returned','Return'],['rejected','Reject']]){let b=document.createElement('button');b.textContent=label;if(decision==='approved')b.className='primary';b.onclick=busy(b,async()=>{if(decision==='edit'){form(r.type,r,s);return}let note=decision==='approved'?'Approved':prompt('Reason for '+label.toLowerCase());if(decision!=='approved'&&!note?.trim())return;await rpc('review',{submission:s.id,decision,note});await loadRecords({quiet:true});notice('Submission '+decision+'.');adminPage('queue')});actions.append(b)}}
 }else if(tab==='archive'){
  box.replaceChildren();let archived=rows.filter(r=>r.archived).map(normalize);if(!archived.length)box.textContent='No archived records.';for(let r of archived){let row=document.createElement('div');row.className='entry';row.innerHTML='<h3>'+esc(r.title)+'</h3><p>'+esc(r.date)+'</p>';let b=document.createElement('button');b.textContent='Restore';b.onclick=()=>archiveDialog(r,false);row.append(b);box.append(row)}
 }else if(tab==='history'){
  const history=await rpc('history');if(!box.isConnected)return;box.replaceChildren();if(!history.length)box.textContent='No editorial changes yet.';for(let h of history){let row=document.createElement('div');row.className='entry';row.innerHTML='<h3>'+esc(titleCase(h.action))+' · '+esc(h.current_value?.title||h.previous?.title||'Record')+'</h3><p class="muted">'+esc(new Date(h.created_at).toLocaleString())+'</p>';let dump=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');summary.textContent='View change';pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';pre.textContent=JSON.stringify({before:h.previous,after:h.current_value},null,2);dump.append(summary,pre);row.append(dump);box.append(row)}
 }else{
  box.innerHTML='<div class="row"><button id="wikiImport">Import from Wikipedia</button><button id="export">Export timeline JSON</button><button id="csvTemplate">Excel-compatible CSV template</button></div><label for="importFile">Append records from Excel, CSV or JSON</label><input id="importFile" type="file" accept=".xlsx,.csv,.json"><p class="small">Maximum 500 per batch. Existing records are never overwritten. Export retains archived records for reference; import appends published entries only. Keep photographs separately backed up.</p><div id="importPreview"></div>';
  $('wikiImport').onclick=wikiImport;$('export').onclick=()=>download('Ecclesia-timeline.json',JSON.stringify({version:1,exportedAt:new Date().toISOString(),records:rows.filter(r=>!r.archived),archive:rows.filter(r=>r.archived)},null,2),'application/json');$('csvTemplate').onclick=()=>download('Ecclesia-bulk-template.csv','ID,Type,Year,Date label,Title,Branch,Layer,Importance,Description,Sources,Evidence,Office,Born,Death,Resulting branches\r\n','text/csv;charset=utf-8');$('importFile').onchange=prepareImport;
 }
 }catch(e){if(box.isConnected)box.textContent=e.message}
}
function download(name,text,mime){const u=URL.createObjectURL(new Blob([text],{type:mime})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function parseCSV(text){
 const result=[];let row=[],v='',quote=false;text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c==='"'&&text[i+1]==='"'){v+='"';i++}else if(c==='"')quote=false;else v+=c}else if(c==='"'&&!v)quote=true;else if(c===','){row.push(v);v=''}else if(c==='\n'){row.push(v.replace(/\r$/,''));result.push(row);row=[];v=''}else v+=c}
 if(quote)throw Error('Malformed quoted CSV.');if(v||row.length){row.push(v);result.push(row)}
 return gridRows(result)
}
function gridRows(grid){let headers=grid.shift()?.map(x=>String(x||'').trim())||[];return grid.filter(r=>r.some(v=>String(v||'').trim())).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])))}
// Small, dependency-free XLSX reader for the Records sheet. No formulas execute.
async function parseWorkbook(file){
 if(file.size>10000000)throw Error('Excel workbook is larger than 10 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer()),dv=new DataView(bytes.buffer),u16=p=>dv.getUint16(p,true),u32=p=>dv.getUint32(p,true);
 let end=bytes.length-22;while(end>=Math.max(0,bytes.length-65557)&&u32(end)!==0x06054b50)end--;if(end<0||u32(end)!==0x06054b50)throw Error('Invalid XLSX file.');
 let p=u32(end+16),entries=new Map();for(let i=0;i<u16(end+10);i++){if(u32(p)!==0x02014b50)throw Error('Invalid XLSX directory.');let nl=u16(p+28),name=new TextDecoder().decode(bytes.slice(p+46,p+46+nl));entries.set(name,{method:u16(p+10),size:u32(p+20),expanded:u32(p+24),offset:u32(p+42)});p+=46+nl+u16(p+30)+u16(p+32)}
 async function xml(name){let e=entries.get(name);if(!e)return null;if(e.expanded>20000000)throw Error('Workbook XML too large.');let start=e.offset+30+u16(e.offset+26)+u16(e.offset+28),content=bytes.slice(start,start+e.size);if(e.method===8){let stream=new Blob([content]).stream().pipeThrough(new DecompressionStream('deflate-raw'));content=new Uint8Array(await new Response(stream).arrayBuffer())}else if(e.method!==0)throw Error('Unsupported ZIP compression.');let doc=new DOMParser().parseFromString(new TextDecoder().decode(content),'application/xml');if(doc.querySelector('parsererror'))throw Error('Malformed workbook XML.');return doc}
 const workbook=await xml('xl/workbook.xml'),rel=await xml('xl/_rels/workbook.xml.rels'),str=await xml('xl/sharedStrings.xml');if(!workbook||!rel)throw Error('Invalid workbook.');
 const shared=str?[...str.getElementsByTagName('si')].map(si=>[...si.getElementsByTagName('t')].map(t=>t.textContent).join('')):[];
 let sheet=[...workbook.getElementsByTagName('sheet')].find(x=>x.getAttribute('name')==='Records')||workbook.getElementsByTagName('sheet')[0];let rid=sheet?.getAttribute('r:id');let target=[...rel.getElementsByTagName('Relationship')].find(x=>x.getAttribute('Id')===rid)?.getAttribute('Target');if(!target)throw Error('Records sheet missing.');let path=target.startsWith('/')?target.slice(1):'xl/'+target;if(!/^xl\/worksheets\/[^/]+[.]xml$/.test(path))throw Error('Invalid worksheet reference.');let doc=await xml(path);if(!doc)throw Error('Records sheet missing.');
 let grid=[];for(let rr of doc.getElementsByTagName('row')){let row=[];for(let c of rr.getElementsByTagName('c')){let ref=c.getAttribute('r')||'A1',col=0;for(let ch of ref.match(/^[A-Z]+/)[0])col=col*26+ch.charCodeAt(0)-64;let t=c.getAttribute('t'),v=c.getElementsByTagName('v')[0]?.textContent||'';if(t==='s')v=shared[Number(v)]||'';if(t==='inlineStr')v=[...c.getElementsByTagName('t')].map(x=>x.textContent).join('');row[col-1]=v}grid.push(row);if(grid.length>501)throw Error('Maximum 500 imported records.')}
 return gridRows(grid)
}
function fromTabular(input){
 const ids=new Map(),recordIds=new Set();for(let row of input){let id=String(row.ID||'').trim();if(!id)id=crypto.randomUUID();if(recordIds.has(id))throw Error('Duplicate ID '+id);recordIds.add(id);let uuid=/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)?id:crypto.randomUUID();ids.set(id,uuid);row.ID=id}
 function branchId(b){if(!b||b==='root')return 'root';let m=String(b).match(/^(.*)[-:]([1-8])$/);return m&&ids.has(m[1])?ids.get(m[1])+':'+m[2]:b}
 return input.map(row=>{let type=String(row.Type||'').toLowerCase().trim();if(type==='profile')type='person';if(!['person','event','schism'].includes(type)||!row.Title||row.Year==='')throw Error('Invalid row '+row.ID+' (type, year and title required).');let y=Number(row.Year);if(!Number.isFinite(y)||y<-10000||y>10000)throw Error('Invalid year in '+row.ID);let r={type,title:String(row.Title),date:String(row['Date label']||yearLabel(y)),year:y,branch:branchId(String(row.Branch||'root')),layer:String(row.Layer).toLowerCase()==='world'?'world':'',major:Number(row.Importance||5)<=3,description:String(row.Description||''),sourceList:String(row.Sources||'').split(/[\n|]+/).map(x=>x.trim()).filter(Boolean),status:String(row.Evidence||'unverified').toLowerCase(),office:row.Office||'',born:row.Born||'',death:row.Death||'',children:String(row['Resulting branches']||'').split('|').map(x=>x.trim()).filter(Boolean)};return {...payloadFrom(r),id:ids.get(row.ID)}})
}
async function prepareImport(e){
 let box=$('importPreview');box.textContent='Reading…';try{const f=e.target.files[0];if(!f)return;let records;if(f.name.toLowerCase().endsWith('.json')){const parsed=JSON.parse(await f.text());if(!Array.isArray(parsed.records))throw Error('Use an ECCLESIA JSON export.');records=parsed.records.map(r=>({id:r.id,kind:r.kind,title:r.title,date_label:r.date_label,sort_year:r.sort_year,description:r.description,evidence:r.evidence,sources:r.sources,details:r.details}))}else records=fromTabular(f.name.toLowerCase().endsWith('.xlsx')?await parseWorkbook(f):parseCSV(await f.text()));if(records.length<1||records.length>500)throw Error('Import 1–500 records.');box.replaceChildren();let p=document.createElement('p');p.textContent=records.length+' records ready for server validation. No existing records will be overwritten.';let b=document.createElement('button');b.className='primary';b.textContent='Validate and publish';b.onclick=busy(b,async()=>{let n=await rpc('import',{records});await loadRecords({quiet:true});notice(n+' records published.');closeModal()});box.append(p,b)}catch(err){box.textContent=err.message}
}
async function wikiImport(){
 openForm('<h1>Wikipedia source</h1><p class="muted">Retrieve an article to prepare an editorial entry. Confirm the date and write a neutral summary in your own words.</p><form id="wikiForm"><label for="wikiTitle">English Wikipedia article title</label><input id="wikiTitle" required><label for="wikiDate">Historical date</label><input id="wikiDate" required placeholder="325 or 44 BCE"><label for="wikiLayer">Layer</label><select id="wikiLayer"><option value="church">Christian history</option><option value="world">World history</option></select><p id="formError" class="error"></p><div class="actions"><button type="submit" id="fetchWiki">Retrieve article</button></div></form><div id="wikiResult"></div>');
 $('wikiForm').onsubmit=busy($('fetchWiki'),async()=>{const date=$('wikiDate').value,year=parseDate(date),layer=$('wikiLayer').value==='world'?'world':'',title=$('wikiTitle').value.trim();
 let q=new URLSearchParams({action:'query',format:'json',origin:'*',redirects:'1',prop:'extracts|info|pageimages',exintro:'1',explaintext:'1',inprop:'url',piprop:'name',titles:title});let res=await fetch('https://en.wikipedia.org/w/api.php?'+q);if(!res.ok)throw Error('Wikipedia is unavailable.');let page=Object.values((await res.json()).query.pages)[0];if(page.missing!==undefined)throw Error('Article not found.');let media=[];
 if(page.pageimage){try{let cq=new URLSearchParams({action:'query',format:'json',origin:'*',prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'900',titles:'File:'+page.pageimage});let c=await fetch('https://commons.wikimedia.org/w/api.php?'+cq),image=Object.values((await c.json()).query.pages)[0]?.imageinfo?.[0];if(image&&https(image.thumburl||image.url,'upload.wikimedia.org')&&https(image.descriptionurl,'commons.wikimedia.org')){let m=image.extmetadata||{},plain=x=>new DOMParser().parseFromString(String(x||''),'text/html').body.textContent.trim();let license=plain(m.LicenseShortName?.value),credit=plain(m.Artist?.value)||plain(m.Credit?.value);if(license&&credit)media.push({url:image.thumburl||image.url,page:image.descriptionurl,credit:(credit+' · '+license).slice(0,500),caption:page.title})}}catch{}}
 let out=$('wikiResult');out.replaceChildren();let p=document.createElement('p');p.textContent=(page.extract||'No summary was available.').slice(0,1600);let a=document.createElement('a');a.textContent='Read full source';a.href=https(page.fullurl,'en.wikipedia.org');a.target='_blank';a.rel='noopener noreferrer';let b=document.createElement('button');b.textContent='Prepare event';b.className='primary';b.onclick=()=>form('event',{title:page.title,date,year,layer,branch:'root',major:false,description:'',sourceList:[page.fullurl],status:'unverified',media});out.append(p,a,b)});
}
async function init(){
 overview();document.fonts?.ready.then(render);
 let hash=new URLSearchParams(location.hash.slice(1)),kind=hash.get('type'),shared=location.hash.slice(1);
 if(hash.has('access_token')){setSession({access_token:hash.get('access_token'),refresh_token:hash.get('refresh_token'),expires_at:Math.floor(Date.now()/1000)+Number(hash.get('expires_in')||3600)});history.replaceState({},'',redirectURL());shared=''}
 if(hash.has('error_description')){notice(hash.get('error_description'),true);history.replaceState({},'',redirectURL());shared=''}
 notice('Loading timeline…',true);await establishIdentity();await loadRecords({quiet:true});if($('status').textContent==='Loading timeline…')notice(data.records.length?'':'Timeline is empty. Sign in to contribute.');
 if(kind==='recovery'&&user)authDialog('newPassword');else if(shared){try{let r=data.records.find(r=>r.id===decodeURIComponent(shared));if(r)jump(r)}catch{}}
}
init();
