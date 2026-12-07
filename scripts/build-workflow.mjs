import {readFile,writeFile,mkdir} from 'node:fs/promises';
// Historical reconstruction only. The versioned runtime workflow includes newer
// upload/transcription support and must never be overwritten implicitly.
if(!process.argv.includes('--legacy-output'))throw Error('The runtime workflow is versioned. Use --legacy-output to reconstruct workflows/studio-ads.legacy.json for comparison only.');
const original=JSON.parse(await readFile(new URL('../n8n_instagram_ads_ai.json',import.meta.url),'utf8'));
const w=structuredClone(original);delete w.id;delete w.versionId;delete w.meta;delete w.pinData;
w.name='AI Marketing Studio — anúncios (derivado, revisar antes de ativar)';w.active=false;
const node=name=>w.nodes.find(n=>n.name===name);
const ifNode=(name,id,left,right,operator)=>({id,name,type:'n8n-nodes-base.if',typeVersion:2.2,position:[820,420],parameters:{conditions:{options:{caseSensitive:true,leftValue:'',typeValidation:'strict',version:2},combinator:'and',conditions:[{id:id+'-condition',leftValue:left,rightValue:right,operator:{type:operator,operation:operator==='string'?'equals':'true',...(operator==='boolean'?{singleValue:true}:{})}}]}}});
const downloadNode=(name,id)=>({id,name,type:'n8n-nodes-base.httpRequest',typeVersion:4.2,position:[1120,600],parameters:{method:'GET',url:'={{ "http://127.0.0.1:5199" + $("Exigir rascunho").first().json.briefing.creative_path }}',options:{response:{response:{responseFormat:'file'}}}}});
w.nodes.push(ifNode('Gerar imagem OpenAI?','studio-if-image','={{ $("Interpretar criativos").first().json.creative_source }}','ai','string'));
w.nodes.push(ifNode('Criativo de vídeo?','studio-if-video','={{ $("Exigir rascunho").first().json.briefing.tipo_midia }}','video','string'));
w.nodes.push(ifNode('Foto enviada?','studio-if-upload','={{ $("Exigir rascunho").first().json.briefing.creative_source }}','upload','string'));
w.nodes.push(downloadNode('Studio - Baixar vídeo','studio-get-video'));
w.nodes.push(downloadNode('Studio - Baixar foto','studio-get-image'));
// Keep historical nodes and original credential references. New credential slots
// must be selected explicitly in n8n; environment access stays blocked.
for(const n of w.nodes){
 if(n.type==='n8n-nodes-base.webhook'){
  n.parameters.path=n.name==='WEBHOOK - Novo briefing'?'studio/ai-ads/briefingg':'studio/'+n.parameters.path;
  if(!n.credentials?.httpHeaderAuth){n.parameters.authentication='headerAuth';n.credentials={...n.credentials,httpHeaderAuth:{name:'Studio webhook — x-ads-secret'}};}
 }
 if(n.name.startsWith('META -')){
  n.parameters.url=n.parameters.url.replace(/\(\$env\.META_GRAPH_VERSION\|\|"v24\.0"\)/g,'"v24.0"');
  n.parameters.authentication='genericCredentialType';n.parameters.genericAuthType='httpHeaderAuth';
  n.parameters.headerParameters.parameters=n.parameters.headerParameters.parameters.filter(h=>h.name.toLowerCase()!=='authorization');
  if(!n.credentials?.httpHeaderAuth)n.credentials={...n.credentials,httpHeaderAuth:{name:'Studio Meta — Authorization Bearer'}};
 }
 if(n.name==='IA - Gerar copy'||n.name==='IA - Gerar imagem'){
  n.parameters.authentication='genericCredentialType';n.parameters.genericAuthType='httpHeaderAuth';
  n.parameters.headerParameters.parameters=n.parameters.headerParameters.parameters.filter(h=>h.name.toLowerCase()!=='authorization');
  if(!n.credentials?.httpHeaderAuth)n.credentials={...n.credentials,httpHeaderAuth:{name:'Studio OpenAI — Authorization Bearer'}};
  n.parameters.url='={{ $("Validar briefing").first().json.openai_base_url + '+JSON.stringify(n.name==='IA - Gerar copy'?'/chat/completions':'/images/generations')+' }}';
 }
}
node('CONFIG - Meta').parameters.jsCode='return $input.all();';
node('Validar briefing').parameters.jsCode="const b=$input.first().json.body||{};\nconst title=String(b.nome||'').trim();const product=String(b.produto||'').trim();const budget=Number(b.orcamento_diario);const url=String(b.url||'');\nif(!title||!product||!url.startsWith('https://')||url.includes('@')||!Number.isFinite(budget)||budget<10||budget>1000)throw Error('Briefing invalido');\nif(!/^ads-\\d+$/.test(b.id)||!b.projectId||!b.brandId||!b.userId||!b.correlationId||!b.executionId)throw Error('Contrato Studio incompleto');\nif(!/^[a-zA-Z0-9._:-]+$/.test(b.text_model||'')||!/^[a-zA-Z0-9._:-]+$/.test(b.image_model||''))throw Error('Modelos obrigatorios');\nconst base=String(b.openai_base_url||'').replace(/\\/$/,'');if(!base.startsWith('https://')||base.includes('@'))throw Error('Base OpenAI invalida');\nfor(const k of ['conta','pagina_id'])if(!/^\\d+$/.test(String(b[k]||'')))throw Error('IDs Meta obrigatorios');\nconst tipo=b.tipo_midia==='video'?'video':'image';const source=b.creative_source==='upload'?'upload':'ai';const path=String(b.creative_path||'');const asset=path.startsWith('/media/uploads/')?path.slice('/media/uploads/'.length):'';const dot=asset.lastIndexOf('.');const assetId=asset.slice(0,dot);const assetExt=asset.slice(dot+1);if(source==='upload'&&(!/^[a-f0-9-]{36}$/i.test(assetId)||asset.includes('/')||!['jpg','png','webp','mp4'].includes(assetExt)))throw Error('Arquivo de criativo inválido');if(tipo==='video'&&(assetExt!=='mp4'||source!=='upload'))throw Error('Vídeo MP4 enviado é obrigatório');if(tipo==='image'&&source==='upload'&&!['jpg','png','webp'].includes(assetExt))throw Error('Envie uma foto suportada');return [{json:{...b,id:b.id,nome:title,produto:product,url,orcamento_diario:budget,objetivo:'OUTCOME_TRAFFIC',pais:'BR',idade_min:21,idade_max:60,tipo_midia:tipo,creative_source:source,creative_path:path,openai_base_url:base,n8n_execution_id:$execution.id}}];";
node('IA - Gerar copy').parameters.jsonBody='={{ JSON.stringify({model:$("Validar briefing").first().json.text_model,response_format:{type:"json_schema",json_schema:{name:"ad_copy",strict:true,schema:{type:"object",additionalProperties:false,required:["headline","primary_text","image_prompt","video_prompt"],properties:{headline:{type:"string"},primary_text:{type:"string"},image_prompt:{type:"string"},video_prompt:{type:"string"}}}}},messages:[{role:"system",content:"Crie anuncio verdadeiro em pt-BR usando SOMENTE informacoes comerciais fornecidas. Nao invente precos, descontos, caracteristicas ou garantias. Considere tom e restricoes da marca. image_prompt em ingles, sem texto ou marcas inventadas. Retorne os campos do schema."},{role:"user",content:JSON.stringify($("Validar briefing").first().json)}]}) }}';
node('IA - Gerar imagem').parameters.jsonBody='={{ JSON.stringify({model:$("Validar briefing").first().json.image_model,prompt:$("Interpretar criativos").first().json.copy.image_prompt,size:"1024x1024",quality:"medium",n:1}) }}';
node('Interpretar criativos').parameters.jsCode=String.raw`const b=$('Validar briefing').first().json;const raw=$input.first().json.choices?.[0]?.message?.content;if(!raw)throw Error('IA sem resposta');const c=JSON.parse(raw);for(const k of ['headline','primary_text','image_prompt','video_prompt'])if(typeof c[k]!=='string'||!c[k].trim()||c[k].length>8000)throw Error('Campo IA invalido: '+k);return [{json:{...b,copy:c}}];`;
node('Consolidar imagem').parameters.jsCode=String.raw`const b=$('Interpretar criativos').first().json;const img=$input.first().json.data?.[0]?.b64_json;if(b.tipo_midia==='image'&&b.creative_source==='ai'&&!img)throw Error('Imagem IA nao retornada');return [{json:{...b,image_b64:img||null}}];`;
node('Exigir rascunho').parameters.jsCode=String.raw`const r=$input.first()?.json;if(!r?.id)throw Error('Nao encontrado ou ja aprovado/publicado');if(r.briefing.tipo_midia==='video'&&(!r.briefing.creative_path||!r.briefing.creative_path.endsWith('.mp4')))throw Error('Vídeo MP4 ausente');if(r.briefing.tipo_midia!=='video'&&!r.image_b64&&!r.briefing.creative_path)throw Error('Criativo ausente');return [{json:r}];`;
node('META - Upload video').parameters.sendBody=true;node('META - Upload video').parameters.specifyBody='keypair';node('META - Upload video').parameters.contentType='multipart-form-data';node('META - Upload video').parameters.bodyParameters={parameters:[{parameterType:'formBinaryData',name:'source',inputDataFieldName:'data'},{parameterType:'formData',name:'name',value:'={{ $("Exigir rascunho").first().json.briefing.nome }}'}]};delete node('META - Upload video').parameters.jsonBody;
node('Validar aprovacao').parameters.jsCode=String.raw`const b=$input.first().json.body||{};if(!/^ads-\d+$/.test(b.id)||b.aprovar!==true)throw Error('Aprovacao explicita obrigatoria');return [{json:{id:b.id}}];`;
node('Validar ativacao').parameters.jsCode=String.raw`const b=$input.first().json.body||{};if(!/^ads-\d+$/.test(b.id)||b.ativar!==true)throw Error('Ativacao explicita obrigatoria');return [{json:{id:b.id}}];`;
// Route generated images, uploaded photos and uploaded MP4s without putting media bytes in workflow JSON.
w.connections['Interpretar criativos']={main:[[{node:'Gerar imagem OpenAI?',type:'main',index:0}]]};
w.connections['Gerar imagem OpenAI?']={main:[[{node:'IA - Gerar imagem',type:'main',index:0}],[{node:'Consolidar imagem',type:'main',index:0}]]};
w.connections['META - Criar conjunto']={main:[[{node:'Criativo de vídeo?',type:'main',index:0}]]};
w.connections['Criativo de vídeo?']={main:[[{node:'Studio - Baixar vídeo',type:'main',index:0}],[{node:'Foto enviada?',type:'main',index:0}]]};
w.connections['Studio - Baixar vídeo']={main:[[{node:'META - Upload video',type:'main',index:0}]]};
w.connections['Foto enviada?']={main:[[{node:'Studio - Baixar foto',type:'main',index:0}],[{node:'META - Upload imagem',type:'main',index:0}]]};
w.connections['Studio - Baixar foto']={main:[[{node:'META - Upload imagem enviada',type:'main',index:0}]]};
const uploadedImage=structuredClone(node('META - Upload imagem'));uploadedImage.id='studio-meta-upload-image';uploadedImage.name='META - Upload imagem enviada';uploadedImage.position=[1360,720];uploadedImage.parameters.sendBody=true;uploadedImage.parameters.specifyBody='keypair';uploadedImage.parameters.contentType='multipart-form-data';uploadedImage.parameters.bodyParameters={parameters:[{parameterType:'formBinaryData',name:'source',inputDataFieldName:'data'},{parameterType:'formData',name:'name',value:'={{ $("Exigir rascunho").first().json.briefing.nome }}'}]};delete uploadedImage.parameters.jsonBody;w.nodes.push(uploadedImage);
w.connections['META - Upload imagem enviada']={main:[[{node:'Extrair hash imagem',type:'main',index:0}]]};
// Never auto-retry mutations: an HTTP timeout may hide a successful Meta write.
for(const n of w.nodes)if(n.name.startsWith('META -')){n.retryOnFail=false;}
await mkdir(new URL('../workflows/',import.meta.url),{recursive:true});
await writeFile(new URL('../workflows/studio-ads.legacy.json',import.meta.url),JSON.stringify(w,null,2)+'\n');
console.log('Workflow derivado gerado; originais preservados.');
