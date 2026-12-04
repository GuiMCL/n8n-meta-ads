import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resultWebhook,syncRemoteResult} from '../studio/remote-results.mjs';
const config={N8N_BRIEFING_WEBHOOK_URL:'https://n8n.example/webhook/studio/ai-ads/briefingg',N8N_WEBHOOK_SECRET:'test-secret'};
const op={id:'operation',ad_id:'ads-123',briefing_operation_id:'briefing-operation',project_id:'project',brand_id:'brand'};
const result={id:'ads-123',nome:'Revisão',status:'DRAFT',copy:{headline:'Revisão'},briefing:{client_request_id:'briefing-operation',projectId:'project',brandId:'brand'}};
function database(){const calls=[];return {calls,query:async(sql,values)=>{calls.push({sql,values});return {rows:sql.includes('SELECT o.*')?[op]:[]};}};}
test('result URL preserves remote origin and uses read-only status workflow',()=>assert.equal(resultWebhook(config.N8N_BRIEFING_WEBHOOK_URL).href,'https://n8n.example/webhook/studio/ai-ads/status'));
test('external draft is imported without dispatching another generation request',async()=>{
  const pool=database();let requests=0;
  assert.equal(await syncRemoteResult({pool,config,fetchImpl:async(url,options)=>{
    requests++;assert.equal(url.pathname,'/webhook/studio/ai-ads/status');
    assert.equal(options.headers['x-ads-secret'],'test-secret');
    assert.deepEqual(JSON.parse(options.body),{id:'ads-123',client_request_id:'briefing-operation'});
    return {ok:true,json:async()=>result};
  }}),true);
  assert.equal(requests,1);
  const insert=pool.calls.find(call=>call.sql.includes('INSERT INTO ai_ads'));
  assert.equal(insert.values[0],'ads-123');assert.deepEqual(insert.values[3],result.copy);
  assert.equal(insert.values[6],'DRAFT');
  assert.doesNotMatch(insert.sql.split('ON CONFLICT')[1],/copy\s*=/);
});
test('local-only configuration never polls remote server',async()=>{
  assert.equal(await syncRemoteResult({pool:{query:()=>{throw Error('unexpected query');}},config:{}}),false);
});
test('missing result workflow leaves the operation available for reconciliation',async()=>{
  const pool=database();assert.equal(await syncRemoteResult({pool,config,fetchImpl:async()=>({status:404})}),false);
  assert.equal(pool.calls.some(c=>c.sql.includes('INSERT INTO ai_ads')),false);
});
for(const change of [{id:'ads-456'},{briefing:{...result.briefing,projectId:'other'}},{briefing:{...result.briefing,client_request_id:'other'}},{status:'UNKNOWN'}])test('mismatched result cannot update a campaign '+JSON.stringify(change),async()=>{
  const pool=database();await assert.rejects(syncRemoteResult({pool,config,fetchImpl:async()=>({ok:true,json:async()=>({...result,...change})})}),/does not match/);
  assert.equal(pool.calls.some(c=>c.sql.includes('INSERT INTO ai_ads')),false);
});
test('generated remote workflow only reads existing proposals and authenticates first',async()=>{
  const w=JSON.parse(await readFile(new URL('../workflows/studio-result-status.json',import.meta.url),'utf8'));
  assert.equal(w.active,false);assert.equal(w.nodes.filter(n=>n.type==='n8n-nodes-base.postgres').length,1);
  const sql=w.nodes.find(n=>n.type==='n8n-nodes-base.postgres').parameters.query;
  assert.match(sql,/^SELECT /);assert.match(sql,/client_request_id/);
  const code=w.nodes.find(n=>n.name==='Validar consulta').parameters.jsCode;
  const run=new Function('$input',code);
  assert.throws(()=>run({first:()=>({json:{body:{id:'ads-123'}}})}),/Unauthorized/);
  const id='12345678-1234-4234-8234-123456789abc';
  assert.deepEqual(run({first:()=>({json:{body:{id:'ads-123',client_request_id:id},headers:{'x-ads-secret':'test'},ads_webhook_secret:'test'}})}),[{json:{id:'ads-123',client_request_id:id}}]);
});
