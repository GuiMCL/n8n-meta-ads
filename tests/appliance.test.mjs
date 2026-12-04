import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRuntimeConfig,editorPatch,createAdmin,readAdmin} from '../studio/runtime-config.mjs';
import {createInternalProxy,internalTarget} from '../studio/internal-proxy.mjs';
import {managedWorkflow,managedWorkflowFingerprint,managedCredentials} from '../docker/managed-n8n.mjs';
const withDirectory=async fn=>{const dir=await mkdtemp(join(tmpdir(),'studio-appliance-'));try{await fn(dir);}finally{await rm(dir,{recursive:true,force:true});}};
test('configuração persiste, mascara segredos e mantém campos vazios',()=>withDirectory(async dir=>{
 const env={STUDIO_CONFIG_FILE:join(dir,'settings.json')};const config=await createRuntimeConfig(env);
 await config.update({OPENAI_API_KEY:'unit-test-secret',OPENAI_TEXT_MODEL:'configured-model',META_ACCESS_TOKEN:'unit-test-meta',N8N_WEBHOOK_SECRET:'unit-test-webhook'});
 const status=config.snapshot();assert.ok(!JSON.stringify(status).includes('unit-test-secret'));assert.ok(!JSON.stringify(status).includes('unit-test-meta'));assert.ok(!JSON.stringify(status).includes('unit-test-webhook'));assert.equal(status.configured.OPENAI_API_KEY,true);assert.equal(status.configured.N8N_WEBHOOK_SECRET,true);
 await config.update({OPENAI_API_KEY:''});const reloaded=await createRuntimeConfig({STUDIO_CONFIG_FILE:env.STUDIO_CONFIG_FILE});assert.equal(reloaded.values.OPENAI_API_KEY,'unit-test-secret');assert.equal(editorPatch(reloaded.values).LLM_OPENAI_API_KEY,'unit-test-secret');assert.equal(editorPatch(reloaded.values).PREFERRED_IMAGE_VENDOR,'gpt-image-2');assert.equal(editorPatch(reloaded.values).PREFERRED_VOICE_VENDOR,'openai');assert.equal(editorPatch(reloaded.values).PREFERRED_TRANSCRIPTION_PROVIDER,'openai');
}));
test('configuração rejeita SSRF, campos arbitrários e ativação sem publicação',()=>withDirectory(async dir=>{
 const config=await createRuntimeConfig({STUDIO_CONFIG_FILE:join(dir,'settings.json')});
 for(const v of ['http://127.0.0.1','https://example.com/v1','https://api.openai.com@evil.com/v1','https://api.openai.com:444/v1'])await assert.rejects(config.update({OPENAI_BASE_URL:v}));
 for(const v of ['http://n8n.revizeautocenter.shop/webhook/ai-ads/briefing','https://evil.example/webhook/ai-ads/briefing','https://n8n.revizeautocenter.shop/admin'])await assert.rejects(config.update({N8N_BRIEFING_WEBHOOK_URL:v}));await config.update({N8N_BRIEFING_WEBHOOK_URL:'https://n8n.revizeautocenter.shop/webhook/ai-ads/briefing'});assert.equal(config.values.N8N_BRIEFING_WEBHOOK_URL,'https://n8n.revizeautocenter.shop/webhook/ai-ads/briefing');
 await assert.rejects(config.update({DATABASE_URL:'x'}));await assert.rejects(config.update({META_AD_ACCOUNT_ID:'act_123'}));await assert.rejects(config.update({STUDIO_ENABLE_ACTIVATION:'true'}));
 await config.update({STUDIO_ENABLE_PUBLICATION:'true',STUDIO_ENABLE_ACTIVATION:'true'});assert.equal(config.values.STUDIO_ENABLE_ACTIVATION,'true');
}));
test('configurações concorrentes preservam ambas as alterações',()=>withDirectory(async dir=>{
 const config=await createRuntimeConfig({STUDIO_CONFIG_FILE:join(dir,'settings.json')});await Promise.all([config.update({OPENAI_TEXT_MODEL:'text-model'}),config.update({OPENAI_IMAGE_MODEL:'image-model'})]);
 const saved=JSON.parse(await readFile(join(dir,'settings.json'),'utf8'));assert.equal(saved.OPENAI_TEXT_MODEL,'text-model');assert.equal(saved.OPENAI_IMAGE_MODEL,'image-model');
}));
test('primeiro administrador usa criação exclusiva e não sobrescreve acesso',()=>withDirectory(async dir=>{
 const file=join(dir,'admin.json');const results=await Promise.allSettled([createAdmin(file,{email:'first@example.com',hash:'a'}),createAdmin(file,{email:'second@example.com',hash:'b'})]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);const saved=await readAdmin(file);assert.ok(['first@example.com','second@example.com'].includes(saved.email));await assert.rejects(createAdmin(file,{email:'overwrite',hash:'x'}));
}));
test('relay só admite operações OpenAI e caminhos Meta conhecidos',()=>{
 const config={OPENAI_BASE_URL:'https://api.openai.com/v1',META_GRAPH_VERSION:'v24.0'};assert.equal(internalTarget('/openai/chat/completions',config).url.href,'https://api.openai.com/v1/chat/completions');assert.equal(internalTarget('/meta/v24.0/act_123/campaigns',config).url.href,'https://graph.facebook.com/v24.0/act_123/campaigns');
 for(const p of ['/openai/../admin','/meta/v24.0/../../other','/meta/v24.0/https://evil','/openai/models','/anything'])assert.equal(internalTarget(p,config),null);
});
test('relay interno exige segredo e falha fechado sem chave de provedor',async()=>{
 const server=createInternalProxy({},'unit-only-auth');await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 try{assert.equal((await fetch(base+'/openai/chat/completions',{method:'POST'})).status,401);assert.equal((await fetch(base+'/openai/chat/completions',{method:'POST',headers:{'x-studio-internal':'unit-only-auth'}})).status,503);}finally{await new Promise(resolve=>server.close(resolve));}
});
test('workflow gerenciado resolve credenciais e mantém legado inativo sem alterar fonte',async()=>{
 const original=JSON.parse(await readFile(new URL('../workflows/studio-ads.json',import.meta.url),'utf8'));const before=JSON.stringify(original);const ids={workflow:'workflow-test',postgres:'db-test',webhook:'webhook-test',proxy:'proxy-test',health:'health-test'};const managed=managedWorkflow(original,ids);
 assert.equal(JSON.stringify(original),before);assert.equal(managed.id,ids.workflow);assert.equal(managedWorkflowFingerprint(managed),managedWorkflowFingerprint(structuredClone(managed)));const changed=structuredClone(managed);changed.nodes[0].parameters.jsCode+='\n//new';assert.notEqual(managedWorkflowFingerprint(managed),managedWorkflowFingerprint(changed));assert.ok(managed.nodes.find(n=>n.name==='WEBHOOK - Nova promocao').disabled);assert.ok(managed.nodes.find(n=>n.name==='CRON - Videos').disabled);
 for(const node of managed.nodes.filter(n=>!n.disabled)){if(node.type==='n8n-nodes-base.postgres')assert.equal(node.credentials.postgres.id,ids.postgres);if(node.name.startsWith('META -'))assert.ok(node.parameters.url.includes('http://127.0.0.1:8081/meta/'));}
 assert.equal(managed.nodes.find(n=>n.name==='IA - Gerar copy').parameters.url,'http://127.0.0.1:8081/openai/chat/completions');assert.ok(managed.nodes.some(n=>n.parameters.path==='studio/health'));
 const credentials=managedCredentials(ids,{appPassword:'unit-db',webhook:'unit-webhook'});assert.equal(credentials.length,3);assert.ok(!JSON.stringify(credentials).includes('OPENAI_API_KEY'));
});
