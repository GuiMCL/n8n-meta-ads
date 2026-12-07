import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {runnerEnvironment} from '../docker/runner.mjs';
import {managedWorkflow} from '../docker/managed-n8n.mjs';
import {internalTarget} from '../studio/internal-proxy.mjs';

test('runtime workflow is included in clean checkout and Docker context',async()=>{
  const ignored=spawnSync('git',['check-ignore','workflows/studio-ads.json'],{encoding:'utf8'});
  assert.equal(ignored.status,1,ignored.stdout+ignored.stderr);
  const dockerfile=await readFile(new URL('../Dockerfile',import.meta.url),'utf8');
  assert.match(dockerfile,/COPY workflows \.\/workflows/);
  const workflow=JSON.parse(await readFile(new URL('../workflows/studio-ads.json',import.meta.url),'utf8'));
  assert.ok(workflow.nodes.some(node=>node.parameters.path==='studio/ai-ads/briefing'));
  assert.ok(workflow.nodes.some(node=>node.name==='Salvar rascunho'));
  for(const node of workflow.nodes.filter(n=>n.type==='n8n-nodes-base.webhook'))assert.equal(node.parameters.authentication,'headerAuth');
  const managed=managedWorkflow(workflow,{workflow:'test',postgres:'database',webhook:'webhook',proxy:'proxy',health:'health'});
  const transcription=managed.nodes.find(node=>node.name==='IA - Transcrever vídeo');
  assert.equal(transcription.credentials.httpHeaderAuth.id,'proxy');
  assert.equal(transcription.parameters.url,'http://127.0.0.1:8081/openai/audio/transcriptions');
  assert.equal(internalTarget('/openai/audio/transcriptions',{}).url.pathname,'/v1/audio/transcriptions');
});

test('external runner exchanges shared secret for a grant without inheriting application secrets',async()=>{
 const env=await runnerEnvironment('test-shared-secret',async(url,request)=>{
  assert.equal(url,'http://127.0.0.1:5679/runners/auth');
  assert.deepEqual(JSON.parse(request.body),{token:'test-shared-secret'});
  return {ok:true,json:async()=>({data:{token:'test-single-use-grant'}})};
 });
 assert.equal(env.N8N_RUNNERS_GRANT_TOKEN,'test-single-use-grant');
 assert.equal(env.N8N_RUNNERS_TASK_TIMEOUT,'300');
 for(const key of ['N8N_ENCRYPTION_KEY','DB_POSTGRESDB_PASSWORD','OPENAI_API_KEY','DATABASE_URL','N8N_RUNNERS_AUTH_TOKEN'])assert.equal(env[key],undefined);
 await assert.rejects(runnerEnvironment('test',async()=>({ok:false})),/authentication failed/);
 await assert.rejects(runnerEnvironment('test',async()=>({ok:true,json:async()=>({data:{}})})),/grant missing/);
});
