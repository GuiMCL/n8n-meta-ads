import {readFile,writeFile} from 'node:fs/promises';
const source=JSON.parse(await readFile(new URL('../workflows/studio-ads.json',import.meta.url),'utf8'));
const postgres=source.nodes.find(n=>n.name==='Salvar rascunho');
const auth=source.nodes.find(n=>n.name==='CONFIG - Auth aprovar');
if(!postgres?.credentials||!auth)throw Error('Existing database/auth configuration not found');
const authCode=auth.parameters.jsCode+`\n`;
// Reuse the source workflow's own secret; never print it or its node code.
const workflow={name:'Studio — consultar resultados',active:false,nodes:[
  {id:'studio-result-webhook',name:'Consultar resultado',type:'n8n-nodes-base.webhook',typeVersion:2,position:[0,0],webhookId:'studio-result-status',parameters:{httpMethod:'POST',path:'studio/ai-ads/status',responseMode:'lastNode',responseData:'firstEntryJson',options:{}}},
  {id:'studio-result-auth',name:'Configurar autenticação',type:'n8n-nodes-base.code',typeVersion:2,position:[220,0],parameters:{mode:'runOnceForAllItems',jsCode:authCode}},
  {id:'studio-result-validate',name:'Validar consulta',type:'n8n-nodes-base.code',typeVersion:2,position:[440,0],parameters:{mode:'runOnceForAllItems',jsCode:`const q=$input.first().json;const b=q.body||{};if(!q.ads_webhook_secret||q.headers?.['x-ads-secret']!==q.ads_webhook_secret)throw Error('Unauthorized');if(!/^ads-\\d+$/.test(b.id)||!/^[a-f0-9-]{36}$/i.test(b.client_request_id||''))throw Error('Consulta inválida');return [{json:{id:b.id,client_request_id:b.client_request_id}}];`}},
  {id:'studio-result-select',name:'Ler proposta existente',type:'n8n-nodes-base.postgres',typeVersion:2.6,position:[660,0],credentials:postgres.credentials,parameters:{operation:'executeQuery',query:"SELECT id,nome,briefing,copy,image_b64,video_url,status,meta_campaign_id,meta_adset_id,meta_ad_id,latest_insights FROM ai_ads WHERE id=$1 AND briefing->>'client_request_id'=$2",options:{queryReplacement:'={{ [$json.id, $json.client_request_id] }}'}}},
],connections:{'Consultar resultado':{main:[[{node:'Configurar autenticação',type:'main',index:0}]]},'Configurar autenticação':{main:[[{node:'Validar consulta',type:'main',index:0}]]},'Validar consulta':{main:[[{node:'Ler proposta existente',type:'main',index:0}]]}},settings:{executionOrder:'v1',saveDataSuccessExecution:'none',saveDataErrorExecution:'none',saveManualExecutions:false,saveExecutionProgress:false}};
await writeFile(new URL('../workflows/studio-result-status.json',import.meta.url),JSON.stringify(workflow,null,2)+'\n');
console.log('Result lookup workflow exported');
