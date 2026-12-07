import {readFile,chown,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {atomicJson} from '../studio/runtime-config.mjs';
import {join} from 'node:path';
export function managedWorkflow(source,ids){
 const workflow=structuredClone(source);workflow.id=ids.workflow;workflow.name='Marketing Studio — automação gerenciada';workflow.active=false;
 const enabled=new Set();const stack=['WEBHOOK - Novo briefing','WEBHOOK - Aprovar','WEBHOOK - Ativar','CRON - Monitorar'];
 while(stack.length){const name=stack.pop();if(enabled.has(name))continue;enabled.add(name);for(const outputs of Object.values(workflow.connections[name]||{}))for(const output of outputs)for(const edge of output)stack.push(edge.node);}
 for(const node of workflow.nodes){
  if(!enabled.has(node.name)){node.disabled=true;continue;}
  if(node.type==='n8n-nodes-base.postgres')node.credentials={postgres:{id:ids.postgres,name:'Studio managed database'}};
  else if(node.credentials?.httpHeaderAuth)node.credentials={httpHeaderAuth:{id:node.type==='n8n-nodes-base.webhook'?ids.webhook:ids.proxy,name:node.type==='n8n-nodes-base.webhook'?'Studio managed webhook':'Studio internal providers'}};
  if(node.name.startsWith('META -'))node.parameters.url=node.parameters.url.replace('https://graph.facebook.com/','http://127.0.0.1:8081/meta/');
  if(node.name==='IA - Gerar copy')node.parameters.url='http://127.0.0.1:8081/openai/chat/completions';
  if(node.name==='IA - Gerar imagem')node.parameters.url='http://127.0.0.1:8081/openai/images/generations';
  if(node.name==='IA - Transcrever vídeo')node.parameters.url='http://127.0.0.1:8081/openai/audio/transcriptions';
 }
 workflow.nodes.push({id:'studio-health-webhook',name:'Studio health',type:'n8n-nodes-base.webhook',typeVersion:2,position:[0,-600],webhookId:ids.health,parameters:{httpMethod:'POST',path:'studio/health',authentication:'headerAuth',responseMode:'lastNode',responseData:'firstEntryJson',options:{}},credentials:{httpHeaderAuth:{id:ids.webhook,name:'Studio managed webhook'}}},{id:'studio-health-end',name:'Studio health end',type:'n8n-nodes-base.postgres',typeVersion:2.6,position:[220,-600],parameters:{operation:'executeQuery',query:'SELECT 1 AS ready',options:{}},credentials:{postgres:{id:ids.postgres,name:'Studio managed database'}}});
 workflow.nodes.push({id:'studio-health-runner',name:'Studio health runner',type:'n8n-nodes-base.code',typeVersion:2,position:[110,-600],parameters:{mode:'runOnceForAllItems',jsCode:'return $input.all();'}});
 workflow.connections['Studio health']={main:[[{node:'Studio health runner',type:'main',index:0}]]};
 workflow.connections['Studio health runner']={main:[[{node:'Studio health end',type:'main',index:0}]]};
 return workflow;
}
export function managedWorkflowFingerprint(workflow){return createHash('sha256').update(JSON.stringify(workflow)).digest('hex');}
export function managedCredentials(ids,secrets){return [
 {id:ids.webhook,name:'Studio managed webhook',type:'httpHeaderAuth',data:{name:'x-ads-secret',value:secrets.webhook}},
 {id:ids.proxy,name:'Studio internal providers',type:'httpHeaderAuth',data:{name:'x-studio-internal',value:secrets.webhook}},
 {id:ids.postgres,name:'Studio managed database',type:'postgres',data:{host:'127.0.0.1',database:'studio',user:'studio',password:secrets.appPassword,port:5432,ssl:'disable',sshTunnel:false}},
];}
export async function provisionN8n({state,secrets,ids,pool,run,env,source}){
 const marker=join(state,'config','n8n-managed.json');const intentFile=join(state,'config','n8n-provision-intent.json');let previous=null;let intent=null;
 try{intent=JSON.parse(await readFile(intentFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 try{previous=JSON.parse(await readFile(marker,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 const exists=(await pool.query('SELECT id FROM n8n_workflow_entity WHERE id=$1',[ids.workflow])).rowCount>0;
 const workflow=managedWorkflow(JSON.parse(await readFile(source,'utf8')),ids);const fingerprint=managedWorkflowFingerprint(workflow);
 const writeWorkflow=async()=>{const file=join(state,'bootstrap','workflow.json');await atomicJson(file,workflow);await chown(file,1000,1000);return file;};
 const publish=async file=>{try{await run(['import:workflow','--input='+file],env);if(!(await pool.query('SELECT id FROM n8n_workflow_entity WHERE id=$1',[ids.workflow])).rowCount)throw Error('Workflow import did not complete.');await run(['publish:workflow','--id='+ids.workflow],env);const row=(await pool.query('SELECT active,"activeVersionId" FROM n8n_workflow_entity WHERE id=$1',[ids.workflow])).rows[0];if(!row?.active&&!row?.activeVersionId)throw Error('Workflow publication did not complete.');}finally{await unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e;});}};
 if(previous){
  if(previous.workflow!==ids.workflow||!exists)throw Error('Managed workflow state diverged; restore backup before restarting.');
  const row=(await pool.query('SELECT active,"activeVersionId" FROM n8n_workflow_entity WHERE id=$1',[ids.workflow])).rows[0];
  if(!row.active&&!row.activeVersionId)throw Error('Managed workflow was unpublished. Reconcile instead of overwriting user changes.');
  // The n8n UI is private to this container. ImportService upserts the same ID as a new history version, deactivates the old published snapshot, and publish:workflow activates the new one. Credentials keep their stable IDs.
  if(previous.sha256!==fingerprint){const file=await writeWorkflow();await publish(file);await atomicJson(marker,{workflow:ids.workflow,version:(previous.version||1)+1,sha256:fingerprint});}
  return;
 }
 if(exists&&intent?.workflow!==ids.workflow)throw Error('Workflow ID already exists without a managed manifest; refusing to overwrite.');
 if(!intent)await atomicJson(intentFile,{workflow:ids.workflow,credentialIds:[ids.webhook,ids.proxy,ids.postgres]});
 const temporary=join(state,'bootstrap');const credentialsFile=join(temporary,'credentials.json');
 await atomicJson(credentialsFile,managedCredentials(ids,secrets));
 await chown(credentialsFile,1000,1000);
 try{
  const existingCredentials=(await pool.query('SELECT id FROM n8n_credentials_entity WHERE id=ANY($1::varchar[])',[[ids.webhook,ids.proxy,ids.postgres]])).rowCount;
  if(existingCredentials!==0&&existingCredentials!==3)throw Error('Partial credential set; reconcile before continuing.');
  if(existingCredentials===0)await run(['import:credentials','--input='+credentialsFile],env);
  const count=(await pool.query('SELECT id FROM n8n_credentials_entity WHERE id=ANY($1::varchar[])',[[ids.webhook,ids.proxy,ids.postgres]])).rowCount;
  if(count!==3)throw Error('Credential import did not complete.');
  const workflowFile=await writeWorkflow();await publish(workflowFile);
  await atomicJson(marker,{workflow:ids.workflow,version:1,sha256:fingerprint});
 }finally{await unlink(credentialsFile).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
