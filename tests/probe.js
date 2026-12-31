const { chromium, srv, wire } = require('./deck-lib.js');
(async()=>{ await new Promise(r=>srv.listen(4399,r)); const br=await chromium.launch(); const p=await br.newPage({viewport:{width:390,height:660}});
p.on('pageerror',e=>console.log('PAGEERR',e.message,e.stack.split('\n')[1])); await wire(p); await p.goto('http://localhost:4399/'); await p.waitForFunction(()=>{try{return CATALOG.length>9000}catch(e){return false}});
const out=await p.evaluate(require('fs').readFileSync(process.argv[2],'utf8')); console.log(typeof out==='string'?out:JSON.stringify(out,null,1)); await br.close(); srv.close();})();
