const { chromium, srv, wire, path } = require('./deck-lib.js');
const SH=n=>path.join(__dirname,'shots','u-'+n+'.png');
(async()=>{ await new Promise(r=>srv.listen(4398,r)); const br=await chromium.launch();
const open=async(w,h,light)=>{const c=await br.newContext({viewport:{width:w,height:h},deviceScaleFactor:2,hasTouch:true});const p=await c.newPage();p.on('pageerror',e=>console.log('PAGEERR',e.message));await wire(p);await p.route('**/openlibrary.org/**',r=>r.abort());
 if(light)await p.addInitScript(()=>localStorage.setItem('handed-theme','light'));await p.goto('http://localhost:4398/');await p.waitForFunction(()=>{try{return CATALOG.length>9000}catch(e){return false}});
 await p.evaluate(()=>{window.put=(x={},loved=[])=>{document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e=>e.remove());S=Object.assign(freshState(),{view:'main',tab:'discover',askSeen:ASKS.map(a=>a.id)},x);loved.forEach(i=>BY[i]&&S.tiers.loved.push(i));S.hand={d:todayKey(),n:0,free:true};LAST_SWIPE=null;FACED=null;rebuildProfile();refreshTasteTitle();buildDeck();render();}});return p;};
const LIT=['the-remains-of-the-day','never-let-me-go','east-of-eden','rebecca','stoner','the-brothers-karamazov'];
const only=process.argv.slice(2);const want=k=>!only.length||only.includes(k);
const p=await open(390,660);const W=ms=>p.waitForTimeout(ms);
if(want('first')){await p.evaluate(()=>put());for(let i=1;i<=5;i++){await W(450);await p.screenshot({path:SH('first-hand-'+i)});await p.evaluate(()=>[...document.querySelectorAll('.deck .card')].pop()._fly(-1));}}
if(want('nonfic')){await p.evaluate(L=>put({mode:'genre',genre:'nonfiction'},L),LIT);await W(500);await p.screenshot({path:SH('nonfiction-1')});await p.evaluate(()=>[...document.querySelectorAll('.deck .card')].pop()._fly(-1));await W(500);await p.screenshot({path:SH('nonfiction-2')});}
if(want('mood')){for(const [k,q] of [['mood-short','short and devastating'],['mood-circe','something like Circe'],['mood-nonsense','asdfgh'],['mood-kids','a book about grief for my kids']]){await p.evaluate(L=>put({},L),LIT);await p.click('[data-m="mood"]');await W(300);if(k==='mood-short')await p.screenshot({path:SH('mood-open')});await p.fill('#mi',q);await p.click('#mgo');await W(450);await p.screenshot({path:SH(k)});}}
if(want('ed')){await p.evaluate(()=>ensureFresh().catch(()=>{}));await p.evaluate(L=>put({mode:'fresh'},L),LIT);await W(600);await p.screenshot({path:SH('editorial-offline')});await p.mouse.click(195,430);await W(700);await p.screenshot({path:SH('card-back')});}
const lib=async(p,L)=>{await p.evaluate(L=>{put({tab:'you',notes:{stoner:{text:'Quiet and devastating. I still think about the ending.',d:2},rebecca:{text:'I loved the dread in every room of that house.',d:1}},dnf:['infinite-jest','it-king'].filter(i=>BY[i])},L);},L);};
if(want('marg')){await lib(p,LIT);await p.evaluate(()=>{removeBook('rebecca');render();});await W(300);await p.evaluate(()=>document.querySelector('#margcard').scrollIntoView({block:'center'}));await W(200);await p.screenshot({path:SH('marginalia-removed')});}
for(const [n,w,h,light] of [['dark',390,660,0],['light',390,660,1],['320',320,568,0]]){ if(!want('rows'))break; const q=n==='dark'?p:await open(w,h,light);const X=ms=>q.waitForTimeout(ms);
 await q.evaluate(L=>put({tab:'saved',saved:['circe','dune','the-martian','piranesi']},L),LIT);await X(300);
 await q.evaluate(()=>document.querySelectorAll('.nsrows .rowslide').forEach((r,i)=>{if(i==1)r.style.transform='translateX(-96px)'}));await X(100);await q.screenshot({path:SH('saved-remove-'+n)});
 await q.evaluate(()=>document.querySelector('[data-a="rm"]').click());await X(300);await q.screenshot({path:SH('saved-toast-'+n)});
 await q.evaluate(()=>{const r=document.querySelectorAll('.rowb.ns')[1];r.classList.add('dragging');r.style.transform='translateY(-40px)'});await X(100);await q.screenshot({path:SH('saved-drag-'+n)});
 await lib(q,LIT);await X(300);await q.evaluate(()=>{document.querySelector('#dnfrows')?.scrollIntoView({block:'center'});const r=document.querySelector('#dnfrows .rowslide');if(r)r.style.transform='translateX(-96px)'});await X(200);await q.screenshot({path:SH('dnf-'+n)});
 await q.evaluate(()=>bookplate(plateFour()));await X(400);await q.screenshot({path:SH('plate-'+n)});
 await q.evaluate(L=>{put({},L);S.compLog=[['stoner','rebecca'],['stoner','east-of-eden']];beginPlace('station-eleven' in BY?'station-eleven':'dune','loved','queue');},LIT);await X(500);await q.click('.card2[data-pick="A"]');await X(900);await q.screenshot({path:SH('duel-'+n)});
 await q.evaluate(L=>{put({},L);S.addFrom='saved';setView('build')},LIT);await q.fill('#q','remains of');await X(700);await q.screenshot({path:SH('add-'+n)});}
if(want('canvas')){await p.evaluate(L=>put({tab:'you'},L),LIT);const d=await p.evaluate(async()=>{const b=await plateBlob(plateFour());return await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)})});require('fs').writeFileSync(SH('bookplate-export'),Buffer.from(d.split(',')[1],'base64'));}
await br.close();srv.close();})();
