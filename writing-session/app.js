(()=>{
const API=(location.hostname==="localhost"?"http://localhost:8081":"https://venno-writing-session.netlify.app")+"/api";
const CHUNK=4*1024*1024,MAX=15*CHUNK;
const $=i=>document.getElementById(i),el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const LS={get:k=>{try{return localStorage.getItem("ws-"+k)}catch{return null}},set:(k,v)=>{try{v==null?localStorage.removeItem("ws-"+k):localStorage.setItem("ws-"+k,v)}catch{}}};
const PLAY='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4.5v15l13-7.5z"/></svg>',PAUSE='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></svg>';
const seen=+(LS.get("seen")||Date.now());
let entries=[],open=new Set,files=[],connected=false;
const headers=c=>({"x-code":/^[\x20-\x7e]*$/.test(c||"")?c||"":encodeURIComponent(c)});
const call=async(path,o={},code)=>{const r=await fetch(API+path,{...o,headers:{...(code!=null?headers(code):{}),...(o.headers||{})}});if(r.status===401)throw Error("code");if(!r.ok)throw Error("server");return r};

/* player */
const au=$("au"),fmt=s=>{s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")};
let cur=null;const cache={},btns=new Map;
const paint=()=>{const on=!au.paused;$("pp").innerHTML=on?PAUSE:PLAY;$("pp").setAttribute("aria-label",on?"Pause":"Play");for(const[k,bs]of btns)for(const b of bs)b.querySelector("i").innerHTML=k===cur&&on?PAUSE:PLAY};
const load=r=>cache[r.id]??=(async()=>{const p=[];for(let i=0;i<r.chunks;i++)p.push(await(await call(`/audio/${r.id}/${i}`)).arrayBuffer());return URL.createObjectURL(new Blob(p,{type:r.type}))})().catch(e=>{delete cache[r.id];throw e});
const toggle=async(key,name,src,sub)=>{
 if(cur===key){au.paused?au.play().catch(()=>{}):au.pause();return}
 cur=key;$("nt").textContent=name;$("dock").hidden=false;document.body.classList.add("playing");$("seek").value=0;$("tm").textContent="…";au.pause();paint();
 try{const u=typeof src==="string"?src:await load(src);if(cur!==key)return;au.src=u;await au.play()}catch(e){if(cur===key&&e.name!=="AbortError"){$("tm").textContent=e.name==="NotAllowedError"?"tap ▶":"can’t play";paint()}}
};
const playBtn=(key,name,src,small,full)=>{const b=el("button","play");b.type="button";const i=el("i");i.innerHTML=PLAY;const s=el("span",null,name);if(small)s.append(el("small",null,small));b.append(i,s);b.setAttribute("aria-label","Play "+(full||name));b.onclick=()=>toggle(key,full||name,src);(btns.get(key)||btns.set(key,[]).get(key)).push(b);return b};
["play","pause","ended"].forEach(e=>au.addEventListener(e,paint));
au.addEventListener("timeupdate",()=>{const d=au.duration;if(isFinite(d)&&d>0&&!$("seek").matches(":active"))$("seek").value=au.currentTime/d*1000;$("tm").textContent=fmt(au.currentTime)});
$("seek").oninput=e=>{if(isFinite(au.duration))au.currentTime=au.duration*e.target.value/1000};
$("pp").onclick=()=>au.paused?au.play().catch(()=>{}):au.pause();

/* songs */
const lyr=t=>{const d=el("div","lyr");d.lang="es";for(const st of t.split(/\n\s*\n/)){let L=st.split("\n");const m=L[0].match(/^\s*\[(.+)\]\s*$/);if(m){d.append(el("p","lab",m[1]));L=L.slice(1)}if(L.join("").trim())d.append(el("p",null,L.join("\n")))}return d};
const ago=t=>{const m=Math.round((Date.now()-t)/6e4);return m<1?"just now":m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":new Date(t).toLocaleDateString("en",{month:"short",day:"numeric"})};
const list=()=>{const L=SONGS.map(s=>({...s,seed:true,adds:[]}));for(const e of entries){let s=e.song&&L.find(x=>x.id===e.song);if(!s){s={id:e.song||e.id,title:e.title,adds:[]};L.push(s)}s.adds.push(e)}return L};
const what=e=>[e.lyrics&&"lyrics",e.refs.length&&(e.refs.length>1?"references":"a reference"),!e.lyrics&&!e.refs.length&&"a note"].filter(Boolean).join(" and ");
const added=(e,s)=>{const d=el("div","add"),w=el("div","who"),l=el("span");l.append(el("strong",null,e.by||"Someone")," added "+what(e));w.append(l,el("span",null,ago(e.at)));d.append(w);
 if(e.note)d.append(el("p","note",e.note));
 if(e.refs.length){const r=el("div","refs");for(const x of e.refs){if(x.kind==="audio")r.append(playBtn(x.id,x.name||"Reference",x,"",(x.name||"Reference")+" · "+s.title));else{const a=el("a",null,x.url.replace(/^https?:\/\/(www\.)?/,"").slice(0,70));a.href=x.url;a.target="_blank";a.rel="noopener noreferrer";r.append(a)}}d.append(r)}
 if(e.lyrics)d.append(lyr(e.lyrics));
 if(LS.get("code")){const b=el("button","rm","Remove");b.type="button";b.onclick=async()=>{if(!confirm("Remove this from the session? It can’t be undone."))return;b.disabled=true;try{await call("/entries/"+e.id,{method:"DELETE"},LS.get("code"));entries=entries.filter(x=>x.id!==e.id);render()}catch{b.disabled=false;b.textContent="Didn’t work, try again"}};d.append(b)}
 return d};
const render=()=>{btns.clear();const L=list(),box=$("songs");box.textContent="";$("count").textContent=L.length+(L.length===1?" song":" songs");
 L.forEach((s,i)=>{const w=el("div","song"),b=el("button"),id="b-"+i,fresh=s.adds.some(a=>a.at>seen);b.type="button";
  const t=el("span"),h=el("h3",null,s.title),u=el("span","sub");if(fresh){u.append(el("b",null,"New"),s.seed||s.adds.some(a=>a.lyrics)?" · ":" · ")}
  u.append(s.seed?"Rewritten"+(s.adds.length?` · ${s.adds.length} added`:""):`Placed by ${s.adds[0].by||"someone"}`);t.append(h,u);
  b.append(el("span","num mono",String(i+1).padStart(2,"0")),t);b.insertAdjacentHTML("beforeend",'<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="2"/></svg>');
  const c=el("div","body");c.id=id;b.setAttribute("aria-controls",id);
  if(s.demo)c.append(playBtn("demo-"+s.id,"Play the demo",s.demo,"before the rewrite",s.title+" · demo"));
  if(s.lyrics)c.append(lyr(s.lyrics));s.adds.forEach(e=>c.append(added(e,s)));
  const m=el("button","btn ghost more","Add to this song");m.type="button";m.onclick=()=>show(s.id);c.append(m);
  const set=o=>{w.classList.toggle("open",o);c.hidden=!o;b.setAttribute("aria-expanded",o);if(o)s.adds.forEach(e=>e.refs.forEach(r=>r.kind==="audio"&&load(r).catch(()=>{})))};
  b.onclick=()=>{const o=c.hidden;o?open.add(s.id):open.delete(s.id);set(o)};set(open.has(s.id));w.append(b,c);box.append(w)});paint()};
const refresh=async()=>{try{const d=await(await call("/entries")).json();const same=connected&&JSON.stringify(d.entries)===JSON.stringify(entries);entries=d.entries;connected=true;$("state").hidden=true;if(!same)render();LS.set("seen",Date.now())}catch{if(!connected){$("state").hidden=false;$("state").textContent="Can’t load what others added right now. The songs above still work."}}};

/* add */
const dlg=$("dlg"),msg=(n,t,ok)=>{n.hidden=!t;n.textContent=t||"";n.classList.toggle("ok",!!ok)};
const pick=()=>{$("tl").hidden=$("fs").value!=="new"};
const show=id=>{const s=$("fs");s.textContent="";s.append(new Option("A new song","new"));for(const x of list())s.append(new Option(x.title,x.id));s.value=id||"new";pick();$("cl").hidden=!!LS.get("code");$("fb").value||=LS.get("name")||"";$("fl").value||=LS.get("draft")||"";msg($("fm"));$("share").hidden=true;dlg.showModal();dlg.scrollTop=0};
document.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>show());
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>b.closest("dialog").close());
document.querySelectorAll("dialog").forEach(d=>d.addEventListener("click",e=>{if(e.target===d)d.close()}));
$("fs").onchange=pick;$("fl").oninput=()=>LS.set("draft",$("fl").value||null);
const showFiles=()=>{const p=$("picked");p.textContent="";files.forEach((f,i)=>{const r=el("div","picked"),x=el("button","rm","Remove");x.type="button";x.onclick=()=>{files.splice(i,1);showFiles()};r.append(el("span",null,f.name),x);p.append(r)})};
$("ff").onchange=e=>{const big=[...e.target.files].filter(f=>f.size>MAX);files.push(...[...e.target.files].filter(f=>f.size<=MAX&&f.size));files=files.slice(0,5);e.target.value="";msg($("fm"),big.length?`${big[0].name} is over 60 MB. Export it as an mp3 and try again.`:"");showFiles()};
const TYPES={mp3:"audio/mpeg",wav:"audio/wav",m4a:"audio/mp4",aac:"audio/aac",aif:"audio/aiff",aiff:"audio/aiff",flac:"audio/flac",ogg:"audio/ogg"};
const uuid=()=>crypto.randomUUID?crypto.randomUUID():"10000000-1000-4000-8000-100000000000".replace(/[018]/g,c=>(+c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>+c/4).toString(16));
const upload=async(f,code,tick)=>{const id=uuid(),n=Math.ceil(f.size/CHUNK);for(let i=0;i<n;i++){for(let t=0;;t++){try{await call(`/audio/${id}/${i}`,{method:"PUT",body:f.slice(i*CHUNK,(i+1)*CHUNK),headers:{"content-type":"application/octet-stream"}},code);break}catch(e){if(e.message==="code"||t>=2)throw e;await new Promise(r=>setTimeout(r,900*(t+1)))}}tick(f.size?Math.min(1,(i+1)/n):1)}
 const ext=f.name.split(".").pop().toLowerCase();return{kind:"audio",id,chunks:n,name:f.name,type:TYPES[ext]||f.type||"audio/mpeg"}};
$("form").onsubmit=async e=>{e.preventDefault();const song=$("fs").value,isNew=song==="new",title=isNew?$("ft").value.trim():list().find(s=>s.id===song).title,lyrics=$("fl").value.trim(),note=$("fn").value.trim(),by=$("fb").value.trim(),code=LS.get("code")||$("fc").value.trim();let link=$("fk").value.trim();
 if(link&&!/^https?:\/\//i.test(link))link="https://"+link;const m=$("fm"),go=$("go");
 if(!title){msg(m,"Give the song a name.");$("ft").focus();return}
 if(!lyrics&&!files.length&&!link&&!note){msg(m,"Add lyrics, audio, a link or a note first.");return}
 if(link){try{if(!new URL(link).hostname.includes("."))throw 0}catch{msg(m,"That link doesn’t look right. Paste the full address.");$("fk").focus();return}}
 if(!by){msg(m,"Add your name so everybody knows who placed it.");$("fb").focus();return}
 if(!code){msg(m,"Enter the session code. VENNO has it.");$("fc").focus();return}
 msg(m);go.disabled=true;$("share").hidden=true;
 try{go.textContent="Checking…";await call("/check",{method:"POST"},code);LS.set("code",code);LS.set("name",by);
  const refs=[];for(let i=0;i<files.length;i++)refs.push(await upload(files[i],code,p=>go.textContent=`Uploading ${files.length>1?i+1+" of "+files.length+" · ":""}${Math.round(p*100)}%`));
  if(link)refs.push({kind:"link",url:link});go.textContent="Placing…";
  const{entry}=await(await call("/entries",{method:"POST",body:JSON.stringify({song:isNew?null:song,title,lyrics,note,by,refs}),headers:{"content-type":"application/json"}},code)).json();
  entries.push(entry);const key=isNew?entry.id:song;open.add(key);files=[];showFiles();["ft","fl","fk","fn"].forEach(i=>$(i).value="");LS.set("draft",null);render();dlg.close();
  const n=list().findIndex(s=>s.id===key);const row=$("songs").children[n];(isNew?row:row.querySelector(".add:last-of-type")||row).scrollIntoView({block:isNew?"start":"center"});
 }catch(x){if(x.message==="code"){LS.set("code",null);$("cl").hidden=false;msg(m,"That code isn’t right. Check it and try again.");$("fc").focus()}
  else{msg(m,"It didn’t save. Your words are still here. Try again, or send it by message.");$("share").hidden=!navigator.share}}
 finally{go.disabled=false;go.textContent="Place it"}};
$("share").onclick=async()=>{const s=$("fs").value,t=s==="new"?$("ft").value:list().find(x=>x.id===s)?.title;const d={text:[t,$("fl").value,$("fk").value,$("fn").value].filter(Boolean).join("\n\n")};if(files.length&&navigator.canShare?.({files}))d.files=files;try{await navigator.share(d)}catch{}};

/* notifications */
const can="serviceWorker"in navigator&&"PushManager"in window&&"Notification"in window,ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
let reg=null;const bellText=on=>{$("bell").textContent=on?"Notifications on":"Notify me"};
if("serviceWorker"in navigator)navigator.serviceWorker.register("sw.js").then(async r=>{reg=r;if(can&&Notification.permission==="granted")bellText(!!await r.pushManager.getSubscription())}).catch(()=>{});
navigator.serviceWorker?.addEventListener("message",e=>e.data==="refresh"&&refresh());
$("bell").onclick=()=>{$("ios").hidden=can||!ios;$("bcl").hidden=!can||!!LS.get("code");$("bgo").hidden=!can;msg($("bm"),!can&&!ios?"This browser can’t receive notifications. Open the page in Chrome or Safari.":"");$("bd").showModal()};
$("bform").onsubmit=async e=>{e.preventDefault();const m=$("bm"),b=$("bgo"),code=LS.get("code")||$("bc").value.trim();if(!can)return;if(!code){msg(m,"Enter the session code.");$("bc").focus();return}
 const ask=Notification.requestPermission();b.disabled=true;msg(m);
 try{if(await ask!=="granted"){msg(m,"Notifications are blocked. Allow them for this page in your phone’s settings.");return}
  await call("/check",{method:"POST"},code);LS.set("code",code);reg||=await navigator.serviceWorker.ready;
  const{key}=await(await call("/push-key")).json();const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))});
  await call("/subscribe",{method:"POST",body:JSON.stringify(sub),headers:{"content-type":"application/json"}},code);bellText(true);$("bcl").hidden=true;msg(m,"You’re set. You’ll hear about the next one.",true);b.hidden=true}
 catch(x){if(x.message==="code"){LS.set("code",null);$("bcl").hidden=false;msg(m,"That code isn’t right. Check it and try again.")}else msg(m,"Couldn’t turn them on. Try again in a minute.")}finally{b.disabled=false}};

render();refresh();setInterval(()=>{if(!document.hidden&&!dlg.open)refresh()},45000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!dlg.open)refresh()});
})();
