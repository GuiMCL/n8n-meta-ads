// Uses an explicitly disposable local container. Never calls paid providers.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
const origin=process.env.STUDIO_TEST_ORIGIN;
if(process.env.STUDIO_TEST_DISPOSABLE!=='1'||!origin)throw Error('Use STUDIO_TEST_DISPOSABLE=1 and STUDIO_TEST_ORIGIN for an isolated test container.');
const url=new URL(origin);if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port==='8088')throw Error('Only an isolated local test origin is allowed.');
const file=new URL('../.local/appliance-smoke.json',import.meta.url);let identity;
try{identity=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;identity={email:'docker-smoke@studio.local',password:randomBytes(24).toString('base64url')};}
let cookie='';const request=(path,init={})=>fetch(new URL(path,origin),{...init,redirect:'manual',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...init.headers}});
assert.equal((await request('/healthz')).status,200);
assert.ok([401,409].includes((await request('/studio-api/brands')).status));
const home=await request('/');
if(home.headers.get('location')==='/setup'){
 delete identity.brandId;
 const setup=await request('/studio-api/setup',{method:'POST',body:JSON.stringify({...identity,confirm:identity.password})});assert.equal(setup.status,201);
 await mkdir(new URL('../.local/',import.meta.url),{recursive:true});await writeFile(file,JSON.stringify(identity),{mode:0o600});
}
assert.equal((await request('/studio-api/login',{method:'POST',headers:{Origin:'https://invalid.example'},body:JSON.stringify(identity)})).status,403);
const login=await request('/studio-api/login',{method:'POST',body:JSON.stringify(identity)});assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';')[0];
const status=await(await request('/studio-api/status')).json();assert.equal(status.allInOne,true);assert.equal(status.workflowRequiresImport,false);assert.equal(status.activationEnabled,false);
let brands=await(await request('/studio-api/brands')).json();let persisted=false;
if(identity.brandId){assert.ok(brands.some(b=>b.id===identity.brandId),'brand must survive restart');persisted=true;}
else{const r=await request('/studio-api/brands',{method:'POST',body:JSON.stringify({name:'Docker smoke test',tone:'Teste técnico',facts:'Material de teste descartável; nenhuma oferta comercial.',colors:'#202020'})});assert.equal(r.status,201);identity.brandId=(await r.json()).id;await writeFile(file,JSON.stringify(identity),{mode:0o600});}
const cfg=await request('/studio-api/config',{method:'POST',body:JSON.stringify({META_GRAPH_VERSION:'v24.0'})});assert.equal(cfg.status,200);assert.equal((await cfg.json()).editorSynced,true);
assert.equal((await request('/api/keys')).status,200);
const html=await(await request('/')).text();assert.match(html,/<script[^>]+src="\/assets\//);assert.ok(!html.includes('/@vite/client'));
assert.equal((await request('/studio-api/briefing',{method:'POST',body:'{}'})).status,503,'missing providers must be explicit');
assert.equal((await request('/studio-api/logout',{method:'POST',body:'{}'})).status,200);assert.equal((await request('/studio-api/brands')).status,401);
console.log(JSON.stringify({passed:true,services:'PostgreSQL + n8n + production editor + gateway',brandSurvivedRestart:persisted,paidProviderCalls:0}));
