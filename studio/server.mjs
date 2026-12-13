import { migrateStudio } from './migrate.mjs';
import { syncRemoteResult } from './remote-results.mjs';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { InputError, text, uuid, briefing, brandInput, requestDigest, idempotencyKey, actionBody } from './contracts.mjs';
import { createRuntimeConfig, editorPatch, readAdmin, createAdmin } from './runtime-config.mjs';
import { createInternalProxy } from './internal-proxy.mjs';
import { passwordHash, verifyPassword, token, tokenHash, sessionCookie, cookieToken, sameOrigin, createRateLimiter } from './security.mjs';

export async function createStudio(env = process.env) {
  const origin = new URL(env.STUDIO_ORIGIN || 'http://localhost:8080').origin;
  const editor = new URL(env.EDITOR_INTERNAL_URL || 'http://127.0.0.1:5199');
  const n8n = new URL(env.N8N_INTERNAL_URL || 'http://127.0.0.1:5678');
  const secure = origin.startsWith('https:');
  const editorHost = '127.0.0.1:' + (editor.port || '80');
  const editorOrigin = 'http://' + editorHost;
  // Internal editor calls must present the same browser-shaped trust as a
  // same-origin page: the gateway already validated the external Origin and
  // session, but Node's fetch does not add Sec-Fetch-Site, so the editor's
  // request-shape gate would reject the write with "invalid request origin".
  const editorInternalHeaders = { Host: editorHost, Origin: editorOrigin, 'Sec-Fetch-Site': 'same-origin' };
  const runtimeConfig = await createRuntimeConfig(env);
  const storedAdmin = await readAdmin(env.STUDIO_ADMIN_FILE);
  if (storedAdmin) { env.STUDIO_ADMIN_EMAIL=storedAdmin.email; env.STUDIO_ADMIN_PASSWORD_HASH=storedAdmin.hash; }
  const setupAllowed=env.STUDIO_ALLOW_SETUP==='true'&&!!env.STUDIO_ADMIN_FILE;
  if ((!env.STUDIO_ADMIN_EMAIL || !env.STUDIO_ADMIN_PASSWORD_HASH)&&!setupAllowed) throw new Error('Configure o administrador com npm run setup.');
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 8, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  await migrateStudio(pool);
  let admin = (env.STUDIO_ADMIN_EMAIL||'').toLowerCase();
  const limitedLogin = createRateLimiter(8, 15 * 60 * 1000);
  const limitedApi = createRateLimiter(180, 60 * 1000);
  const loginPage = await readFile(new URL('./login.html', import.meta.url));
  const setupPage = await readFile(new URL('./setup.html', import.meta.url));
  const internalProxy=env.STUDIO_INTERNAL_PROXY==='true'?createInternalProxy(runtimeConfig.values,env.ADS_WEBHOOK_SECRET):null;
  if(internalProxy)await new Promise((resolve,reject)=>{internalProxy.once('error',reject);internalProxy.listen(8081,'127.0.0.1',resolve);});
  const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
  const audit = (action, entity, db = pool) => db.query('INSERT INTO studio_audit(user_id,action,entity_id) VALUES($1,$2,$3)', [admin, action, entity]);
  async function body(req, maxBytes = 32768) {
    if (!String(req.headers['content-type']).startsWith('application/json')) throw new InputError('Content-Type application/json obrigatório.', 415);
    const chunks = []; let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > maxBytes) throw new InputError('Entrada excede o limite permitido.', 413); chunks.push(chunk); }
    let data; try { data = JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new InputError('JSON inválido.'); }
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new InputError('Objeto JSON obrigatório.');
    return data;
  }
  async function authorized(req) {
    const value = cookieToken(req); if (!value) return false;
    return !!(await pool.query('SELECT 1 FROM studio_sessions WHERE digest=$1 AND expires_at>now()', [tokenHash(value)])).rowCount;
  }
  async function enqueue({operation, payload, projectId, brandId, adId, key}) {
    const digest = requestDigest(operation, { payload, projectId, brandId, adId });
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      // The UNIQUE key is the concurrency boundary; conflict rows are compared below.
      const result = await db.query('INSERT INTO studio_operations(id,correlation_id,project_id,brand_id,user_id,operation,idempotency_key,request_digest,payload,ad_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(idempotency_key) DO NOTHING RETURNING *', [randomUUID(), randomUUID(), projectId, brandId, admin, operation, key, digest, payload, adId || null]);
      const row = result.rows[0] || (await db.query('SELECT * FROM studio_operations WHERE idempotency_key=$1', [key])).rows[0];
      if (row.request_digest !== digest) throw new InputError('Esta chave de idempotência já foi usada com outros dados.', 409);
      if (result.rowCount) {
        if (operation === 'approve') {
          const lock = await db.query("UPDATE ai_ads SET studio_review_locked=true WHERE id=$1 AND status='DRAFT' AND studio_review_locked=false AND updated_at=$2::timestamptz RETURNING id",[adId,payload.reviewRevision]);
          if (!lock.rowCount) throw new InputError('Rascunho já reservado para aprovação.',409);
        }
        await audit('queue:' + operation, row.id, db);
      }
      await db.query('COMMIT'); return { id: row.id, status: row.status, correlationId: row.correlation_id };
    } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
  }
  function proxy(req, res) {
    const headers = { ...req.headers, host: editorHost };
    // Gateway checked the external Origin first. Editor trusts its loopback Origin.
    if (headers.origin) headers.origin = editorOrigin;
    delete headers.cookie; delete headers.authorization; delete headers['x-forwarded-for'];
    const upstream = http.request({ hostname: editor.hostname, port: editor.port, path: req.url, method: req.method, headers }, incoming => {
      const responseHeaders = { ...incoming.headers, 'cache-control':'no-store' }; delete responseHeaders['set-cookie'];
      res.writeHead(incoming.statusCode || 502, responseHeaders); incoming.pipe(res);
    });
    upstream.on('error', () => { if (!res.headersSent) json(res, 503, {error:'Editor indisponível. Consulte os logs do serviço editor.'}); else res.destroy(); });
    req.on('aborted', () => upstream.destroy());
    let uploaded = 0;
    req.on('data', chunk => { uploaded += chunk.length; if (uploaded > 1024 * 1024 * 1024) { upstream.destroy(); req.destroy(); } });
    res.on('close', () => { if (!res.writableFinished) upstream.destroy(); });
    req.pipe(upstream);
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Cache-Control','no-store');
    try {
      const url = new URL(req.url, origin); const route = url.pathname; const method = req.method;
      // Enforce host before forwarding any request to a privileged local editor.
      if (req.headers.host !== new URL(origin).host) return json(res, 421, {error:'Host inválido.'});
      if (route === '/healthz' && method === 'GET') {
        await pool.query('SELECT 1');
        if(env.STUDIO_ALL_IN_ONE==='true') {
          const probes=await Promise.all([fetch(new URL('/',editor),{headers:{Host:editorHost},signal:AbortSignal.timeout(3000)}),fetch(new URL('/healthz/readiness',n8n),{signal:AbortSignal.timeout(3000)})]);
          if(probes.some(r=>!r.ok))return json(res,503,{status:'starting'});
        }
        return json(res,200,{status:'ok'});
      }
      if (!['GET','HEAD'].includes(method) && !sameOrigin(req, origin)) return json(res, 403, {error:'Origem inválida.'});
      if(!env.STUDIO_ADMIN_PASSWORD_HASH&&setupAllowed){
        if(route==='/studio-api/setup'&&method==='POST'){
          if(!limitedLogin(req.socket.remoteAddress))return json(res,429,{error:'Aguarde antes de tentar novamente.'});
          const data=await body(req);const email=String(data.email||'').trim().toLowerCase();
          if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof data.password!=='string'||data.password.length<12||data.password.length>256||data.password!==data.confirm)throw new InputError('Informe e-mail válido e duas senhas iguais com pelo menos 12 caracteres.');
          const hash=passwordHash(data.password);
          try{await createAdmin(env.STUDIO_ADMIN_FILE,{email,hash});}catch(e){if(e.code==='EEXIST')throw new InputError('Administrador já configurado. Entre novamente.',409);throw e;}
          admin=email;env.STUDIO_ADMIN_EMAIL=email;env.STUDIO_ADMIN_PASSWORD_HASH=hash;await audit('setup',email);return json(res,201,{ok:true});
        }
        if(route==='/setup'&&method==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(setupPage);return;}
        if(route.startsWith('/studio-api/'))return json(res,409,{error:'Crie o acesso inicial em /setup.'});
        res.writeHead(303,{Location:'/setup'});res.end();return;
      }
      if (route === '/login' && method === 'GET') { res.writeHead(200, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}); return res.end(loginPage); }
      if (route === '/studio-api/login' && method === 'POST') {
        if (!limitedLogin(req.socket.remoteAddress)) return json(res, 429, {error:'Aguarde antes de tentar novamente.'});
        const data = await body(req);
        const validPassword = verifyPassword(data.password, env.STUDIO_ADMIN_PASSWORD_HASH);
        if (String(data.email).toLowerCase() !== admin || !validPassword) return json(res, 401, {error:'Credenciais inválidas.'});
        const value = token();
        await pool.query('DELETE FROM studio_sessions WHERE expires_at<=now()');
        await pool.query("INSERT INTO studio_sessions VALUES($1,now()+interval '8 hours')", [tokenHash(value)]);
        await audit('login', admin);
        res.setHeader('Set-Cookie', sessionCookie(value, secure)); return json(res, 200, {ok:true});
      }
      if (!await authorized(req)) {
        if (route.startsWith('/studio-api/') || route.startsWith('/api/')) return json(res, 401, {error:'Sessão expirada. Entre novamente.'});
        res.writeHead(303, {Location:'/login'}); return res.end();
      }
      if (route.startsWith('/studio-api/') && !limitedApi(admin)) return json(res, 429, {error:'Limite de requisições. Aguarde um minuto.'});
      if (route === '/studio-api/logout' && method === 'POST') {
        await pool.query('DELETE FROM studio_sessions WHERE digest=$1',[tokenHash(cookieToken(req))]);
        res.setHeader('Set-Cookie',sessionCookie('',secure,0)); return json(res,200,{ok:true});
      }
      if(route==='/api/keys'&&method==='POST'){
        const data=await body(req);const aliases={OPENAI_API_KEY:'OPENAI_API_KEY',LLM_OPENAI_API_KEY:'OPENAI_API_KEY',OPENAI_BASE_URL:'OPENAI_BASE_URL',LLM_OPENAI_BASE_URL:'OPENAI_BASE_URL',IMAGE_BASE_URL:'OPENAI_BASE_URL',LLM_OPENAI_MODEL:'OPENAI_TEXT_MODEL',OPENAI_TEXT_MODEL:'OPENAI_TEXT_MODEL',OPENAI_IMAGE_MODEL:'OPENAI_IMAGE_MODEL',OPENAI_TRANSCRIPTION_MODEL:'OPENAI_TRANSCRIPTION_MODEL',OPENAI_TTS_MODEL:'OPENAI_TTS_MODEL'};
        const mapped={};for(const [source,target]of Object.entries(aliases))if(typeof data[source]==='string'&&data[source].trim())mapped[target]=data[source];
        if(mapped.OPENAI_BASE_URL){const u=new URL(mapped.OPENAI_BASE_URL);if(u.pathname==='/'&&u.hostname==='api.openai.com')mapped.OPENAI_BASE_URL='https://api.openai.com/v1';}
        if(Object.keys(mapped).length)await runtimeConfig.update(mapped);
        const response=await fetch(new URL('/api/keys',editor),{method:'POST',headers:{...editorInternalHeaders,'Content-Type':'application/json'},body:JSON.stringify({...data,...editorPatch(runtimeConfig.values)}),signal:AbortSignal.timeout(10000)});
        const result=await response.json();return json(res,response.status,result);
      }
      if(route==='/studio-api/config/test-openai'&&method==='POST'){
        const data=await body(req);const key=typeof data.OPENAI_API_KEY==='string'&&data.OPENAI_API_KEY.trim()?data.OPENAI_API_KEY.trim():runtimeConfig.values.OPENAI_API_KEY;
        const base=typeof data.OPENAI_BASE_URL==='string'&&data.OPENAI_BASE_URL.trim()?data.OPENAI_BASE_URL.trim():runtimeConfig.values.OPENAI_BASE_URL;
        if(!key)throw new InputError('Informe a chave OpenAI para testar.',400);
        let target;try{target=new URL(base.replace(/\/+$/,'')+'/models');}catch{throw new InputError('Base OpenAI inválida.');}
        const allowed=(env.STUDIO_ALLOWED_OPENAI_HOSTS||'api.openai.com').split(',');
        if(target.protocol!=='https:'||!allowed.includes(target.hostname)||target.port||target.username||target.password)throw new InputError('Host OpenAI não autorizado.');
        let response;try{response=await fetch(target,{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(10000)});}catch{throw new InputError('Não foi possível conectar à OpenAI. Verifique a base da API e a rede.',502);}
        if(!response.ok)throw new InputError(response.status===401?'A OpenAI recusou a chave. Confira o valor e tente novamente.':'OpenAI respondeu HTTP '+response.status+'.',502);
        return json(res,200,{ok:true});
      }
      if(route==='/studio-api/config'&&method==='GET')return json(res,200,runtimeConfig.snapshot());
      if(route==='/studio-api/config'&&method==='POST'){
        const data=await body(req);const snapshot=await runtimeConfig.update(data);
        let editorSynced=false;
        try{const response=await fetch(new URL('/api/keys',editor),{method:'POST',headers:{...editorInternalHeaders,'Content-Type':'application/json'},body:JSON.stringify(editorPatch(runtimeConfig.values)),signal:AbortSignal.timeout(10000)});editorSynced=response.ok;}catch{}
        await audit('integrations:update','runtime');return json(res,200,{...snapshot,editorSynced});
      }
      if (route === '/studio-api/status' && method === 'GET') return json(res,200,{user:admin,singleOrganization:true,n8nConfigured:!!(runtimeConfig.values.N8N_WEBHOOK_SECRET||env.ADS_WEBHOOK_SECRET),n8nExternalConfigured:!!(runtimeConfig.values.N8N_BRIEFING_WEBHOOK_URL&&runtimeConfig.values.N8N_WEBHOOK_SECRET),publicationEnabled:runtimeConfig.values.STUDIO_ENABLE_PUBLICATION==='true',activationEnabled:runtimeConfig.values.STUDIO_ENABLE_ACTIVATION==='true',metaConfigured:!!(runtimeConfig.values.META_ACCESS_TOKEN||env.META_ACCESS_TOKEN),openaiConfigured:!!(runtimeConfig.values.OPENAI_API_KEY||env.OPENAI_API_KEY),workflowRequiresImport:env.STUDIO_MANAGED_WORKFLOW!=='true',allInOne:env.STUDIO_ALL_IN_ONE==='true'});
      if(route==='/studio-api/media'&&method==='POST'){
        const type=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();const formats={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','video/mp4':'.mp4'};const extension=formats[type];if(!extension)throw new InputError('Envie JPEG, PNG, WebP ou MP4.');const max=type==='video/mp4'?100*1024*1024:12*1024*1024;const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>max)throw new InputError('Arquivo excede o limite de '+(type==='video/mp4'?'100 MB':'12 MB')+'.',413);chunks.push(chunk);}const bytes=Buffer.concat(chunks);if(!bytes.length)throw new InputError('Arquivo vazio.');const magic=type==='image/jpeg'?bytes[0]===255&&bytes[1]===216:type==='image/png'?bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a':type==='image/webp'?bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP':bytes.toString('ascii',4,8)==='ftyp';if(!magic)throw new InputError('O conteúdo do arquivo não corresponde ao formato informado.');const name=randomUUID()+extension;const directory=env.MEDIA_DIR||'/data/editor/media/uploads';await mkdir(directory,{recursive:true,mode:0o700});await writeFile(join(directory,name),bytes,{flag:'wx',mode:0o600});await audit('media:upload',name);return json(res,201,{path:'/media/uploads/'+name,type,size});
      }
      if (route === '/studio-api/brands' && method === 'GET') return json(res,200,(await pool.query('SELECT * FROM studio_brands ORDER BY created_at DESC')).rows);
      if (route === '/studio-api/brands' && method === 'POST') {
        const data = brandInput(await body(req)); const id = randomUUID();
        await pool.query('INSERT INTO studio_brands(id,name,tone,facts,colors) VALUES($1,$2,$3,$4,$5)',[id,data.name,data.tone,data.facts,data.colors]);
        await audit('brand:create',id); return json(res,201,{id,...data});
      }
      if (route === '/studio-api/project-brands' && method === 'GET') return json(res,200,(await pool.query('SELECT * FROM studio_project_brands')).rows);
      if (route === '/studio-api/project-brands' && method === 'POST') {
        const data=await body(req); const projectId=text(data.projectId,'Projeto',120); const brandId=uuid(data.brandId);
        await pool.query('INSERT INTO studio_project_brands VALUES($1,$2) ON CONFLICT(project_id) DO UPDATE SET brand_id=excluded.brand_id',[projectId,brandId]);
        await audit('project:brand',projectId); return json(res,200,{ok:true});
      }
      if (route === '/studio-api/campaigns' && method === 'GET') return json(res,200,(await pool.query("SELECT o.id AS operation_id,o.ad_id,o.project_id,o.brand_id,COALESCE(latest.status,o.status) AS execution_status,COALESCE(latest.progress,o.progress) AS progress,COALESCE(latest.error,o.error) AS error,o.started_at,COALESCE(latest.correlation_id,o.correlation_id) AS correlation_id,a.nome,a.status,a.copy,a.briefing,a.updated_at::text AS revision,a.meta_campaign_id,a.meta_ad_id,a.latest_insights FROM studio_operations o LEFT JOIN ai_ads a ON a.id=o.ad_id LEFT JOIN LATERAL (SELECT status,progress,error,correlation_id FROM studio_operations x WHERE x.ad_id=o.ad_id ORDER BY x.started_at DESC LIMIT 1) latest ON true WHERE o.operation='briefing' ORDER BY o.started_at DESC LIMIT 100")).rows);
      if (route === '/studio-api/operations' && method === 'GET') return json(res,200,(await pool.query('SELECT id,correlation_id,project_id,brand_id,user_id,operation,status,progress,started_at,completed_at,error,ad_id FROM studio_operations ORDER BY started_at DESC LIMIT 100')).rows);
      if (route === '/studio-api/briefing' && method === 'POST') {
        const externalWebhook=!!runtimeConfig.values.N8N_BRIEFING_WEBHOOK_URL;const webhookSecret=externalWebhook?runtimeConfig.values.N8N_WEBHOOK_SECRET:env.ADS_WEBHOOK_SECRET;const openaiKey=runtimeConfig.values.OPENAI_API_KEY||env.OPENAI_API_KEY;const textModel=runtimeConfig.values.OPENAI_TEXT_MODEL||env.OPENAI_TEXT_MODEL;const imageModel=runtimeConfig.values.OPENAI_IMAGE_MODEL||env.OPENAI_IMAGE_MODEL;const visionModel=runtimeConfig.values.OPENAI_VISION_MODEL||env.OPENAI_VISION_MODEL||textModel;const transcriptionModel=runtimeConfig.values.OPENAI_TRANSCRIPTION_MODEL||env.OPENAI_TRANSCRIPTION_MODEL||"";if (!webhookSecret || !openaiKey || !textModel) throw new InputError('Configure o segredo do webhook n8n, a chave OpenAI e o modelo de texto em Integrações.',503);
        const data=await body(req,16*1024*1024);if((data.creative_source||'ai')==='ai'&&!imageModel)throw new InputError('Configure o modelo de imagem OpenAI em Integrações ou envie uma foto/vídeo existente.',503); const projectId=text(data.projectId,'Projeto',120); const brandId=uuid(data.brandId);
        const link=(await pool.query('SELECT b.* FROM studio_project_brands p JOIN studio_brands b ON b.id=p.brand_id WHERE p.project_id=$1 AND p.brand_id=$2',[projectId,brandId])).rows[0];
        if (!link) throw new InputError('Vincule o projeto à marca antes de criar a proposta.',409);
        const metaAccount=runtimeConfig.values.META_AD_ACCOUNT_ID||env.META_AD_ACCOUNT_ID;const metaPage=runtimeConfig.values.META_PAGE_ID||env.META_PAGE_ID;if (!/^\d+$/.test(metaAccount || '') || !/^\d+$/.test(metaPage || '')) throw new InputError('Configure os IDs Meta em Integrações.',503);
        const tipoMidia=data.tipo_midia==='video'?'video':'image';const creativeSource=data.creative_source==='upload'?'upload':'ai';const creativePath=data.creative_path?text(data.creative_path,'Arquivo criativo',180):'';const asset=creativePath.startsWith('/media/uploads/')?creativePath.slice('/media/uploads/'.length):'';const dot=asset.lastIndexOf('.');const assetId=asset.slice(0,dot);const assetExt=asset.slice(dot+1);if(creativeSource==='upload'&&(!/^[a-f0-9-]{36}$/i.test(assetId)||asset.includes('/')||!['jpg','png','webp','mp4'].includes(assetExt)))throw new InputError('Envie um criativo pela própria interface.');if(tipoMidia==='video'&&(!creativePath.endsWith('.mp4')||creativeSource!=='upload'))throw new InputError('Envie um vídeo MP4.');if(tipoMidia==='image'&&creativeSource==='upload'&&!['jpg','png','webp'].includes(assetExt))throw new InputError('O formato do criativo não corresponde à opção foto.');const payload={...briefing(data),tipo_midia:tipoMidia,creative_source:creativeSource,creative_path:creativePath,conta:metaAccount,pagina_id:metaPage,instagram_actor_id:runtimeConfig.values.META_INSTAGRAM_ACTOR_ID||env.META_INSTAGRAM_ACTOR_ID||'',text_model:textModel,vision_model:visionModel,image_model:imageModel,transcription_model:transcriptionModel,openai_base_url:runtimeConfig.values.OPENAI_BASE_URL||env.OPENAI_BASE_URL||'https://api.openai.com/v1',brand:{name:link.name,tone:link.tone,facts:link.facts,colors:link.colors}};
        return json(res,202,await enqueue({operation:'briefing',payload,projectId,brandId,key:idempotencyKey(req.headers['idempotency-key'])}));
      }
      const match=route.match(/^\/studio-api\/campaigns\/(ads-\d+)\/(copy|approve|activate|image)$/);
      if (match) {
        const [,adId,action]=match;
        const row=(await pool.query("SELECT o.project_id,o.brand_id,a.* FROM studio_operations o JOIN ai_ads a ON a.id=o.ad_id WHERE o.operation='briefing' AND a.id=$1",[adId])).rows[0];
        if (!row) throw new InputError('Campanha não encontrada.',404);
        if (action==='image' && method==='GET') {
          if (!row.image_b64) throw new InputError('Imagem indisponível.',404);
          const image=Buffer.from(row.image_b64,'base64');
          const type=image.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':image[0]===255&&image[1]===216?'image/jpeg':null;
          if (!type) throw new InputError('Formato de imagem não suportado.',415);
          res.writeHead(200,{'Content-Type':type,'Cache-Control':'private, no-store'});return res.end(image);
        }
        if (action==='copy' && method==='PATCH') {
          const data=await body(req);const copy={...row.copy,headline:text(data.headline,'Título',200),primary_text:text(data.primary_text,'Texto',4000)};
          const updated=await pool.query("UPDATE ai_ads SET copy=$2,updated_at=now() WHERE id=$1 AND status='DRAFT' AND studio_review_locked=false RETURNING id",[adId,copy]);
          if (!updated.rowCount) throw new InputError('Somente rascunhos podem ser alterados.',409);
          await audit('campaign:copy',adId);return json(res,200,{ok:true});
        }
        if (method==='POST' && ['approve','activate'].includes(action)) {
          const submitted=await body(req); const data=actionBody(action,submitted);
          if(action==='approve')data.reviewRevision=text(submitted.revision,'Versão revisada',100);
          if (env.STUDIO_ENABLE_PUBLICATION!=='true') throw new InputError('Publicação desabilitada nesta instalação.',403);
          if (action==='activate'&&env.STUDIO_ENABLE_ACTIVATION!=='true') throw new InputError('Ativação desabilitada nesta instalação.',403);
          if (row.status!==(action==='approve'?'DRAFT':'READY_PAUSED')) throw new InputError('Status incompatível com esta operação.',409);
          // An ad can have one durable mutation intent per action, even with a new client key.
          return json(res,202,await enqueue({operation:action,payload:{id:adId,...data},projectId:row.project_id,brandId:row.brand_id,adId,key:action+'_'+adId}));
        }
      }
      if (route.startsWith('/studio-api/')) throw new InputError('Rota indisponível.',404);
      return proxy(req,res);
    } catch (error) {
      if (!res.headersSent) json(res,error instanceof InputError?error.status:503,{error:error instanceof InputError?error.message:'Serviço indisponível. Consulte o diagnóstico e os logs.'});
      else res.destroy();
      // Never print request bodies, credentials, provider errors, or SQL parameters.
      if (!(error instanceof InputError)) console.error('[studio] request failed',error.code||error.name);
    }
  });
  // Vite HMR websocket. Authentication applies here as well as HTTP.
  server.on('upgrade',async(req,socket,head)=>{
    try {
      if(req.headers.host!==new URL(origin).host||!sameOrigin(req,origin)||!await authorized(req)){socket.destroy();return;}
      const headers={...req.headers,host:editorHost,origin:editorOrigin};delete headers.cookie;delete headers.authorization;
      const upstream=http.request({hostname:editor.hostname,port:editor.port,path:req.url,headers});
      upstream.on('upgrade',(response,remote,rest)=>{socket.write('HTTP/1.1 101 Switching Protocols\r\n'+Object.entries(response.headers).map(([k,v])=>k+': '+v).join('\r\n')+'\r\n\r\n');if(rest.length)socket.write(rest);if(head.length)remote.write(head);remote.pipe(socket);socket.pipe(remote);remote.on('error',()=>socket.destroy());socket.on('error',()=>remote.destroy());});
      upstream.on('error',()=>socket.destroy());upstream.on('response',()=>socket.destroy());upstream.end();
    }catch{socket.destroy();}
  });
  let busy=false;
  let nextRemoteResultSyncAt=0;
  async function tick() {
    if(busy)return;busy=true;
    try {
      // At-most-once dispatch. Crashes/timeouts are NOT automatically retried.
      const op=(await pool.query("UPDATE studio_operations SET status='DISPATCHING',dispatched_at=now(),progress=10 WHERE id=(SELECT id FROM studio_operations WHERE status='QUEUED' ORDER BY started_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *")).rows[0];
      if(op){
        const adId=op.ad_id||'ads-'+op.number;
        await pool.query('UPDATE studio_operations SET ad_id=$2 WHERE id=$1',[op.id,adId]);
        try {
          const action=op.operation==='briefing'?'briefing':op.operation==='approve'?'approve':'activate';const configKey=({briefing:'N8N_BRIEFING_WEBHOOK_URL',approve:'N8N_APPROVE_WEBHOOK_URL',activate:'N8N_ACTIVATE_WEBHOOK_URL'})[action];const endpoint=runtimeConfig.values[configKey];const target=endpoint?new URL(endpoint):new URL('/webhook/studio/ai-ads/'+action,n8n);const secret=endpoint?runtimeConfig.values.N8N_WEBHOOK_SECRET||'':env.ADS_WEBHOOK_SECRET||'';const flowPayload={...(op.payload||{})};if(action==='approve'){const stored=(await pool.query('SELECT briefing FROM ai_ads WHERE id=$1',[adId])).rows[0]?.briefing;if(stored&&typeof stored==='object')Object.assign(flowPayload,stored,op.payload||{});}Object.assign(flowPayload,{id:adId,client_request_id:op.id,projectId:op.project_id,brandId:op.brand_id,userId:admin,correlationId:op.correlation_id,executionId:op.id});const headers={'x-ads-secret':secret,'x-correlation-id':op.correlation_id};let requestBody;if((action==='briefing'||action==='approve')&&flowPayload.creative_source==='upload'){const asset=String(flowPayload.creative_path||'').split('/').pop();if(!/^[a-f0-9-]{36}\.(jpg|png|webp|mp4)$/i.test(asset))throw new Error('Arquivo de mídia inválido para envio ao n8n.');const mime=({jpg:'image/jpeg',png:'image/png',webp:'image/webp',mp4:'video/mp4'})[asset.split('.').pop().toLowerCase()];const bytes=await readFile(join(env.MEDIA_DIR||'/data/editor/media/uploads',asset));if(action==='briefing')flowPayload.transcription_enabled=mime==='video/mp4'&&bytes.length<=25*1024*1024&&!!flowPayload.transcription_model;if(!bytes.length)throw new Error('Arquivo de mídia vazio.');const form=new FormData();for(const [key,value] of Object.entries(flowPayload)){if(value===undefined||value===null)continue;form.append(key,typeof value==='object'?JSON.stringify(value):String(value));}form.append('media',new Blob([bytes],{type:mime}),asset);requestBody=form;}else{headers['Content-Type']='application/json';requestBody=JSON.stringify(flowPayload);}const response=await fetch(target,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers,body:requestBody});
          await pool.query('UPDATE studio_operations SET status=$2,error=$3 WHERE id=$1',[op.id,response.ok?'ACCEPTED':'RECONCILIATION_REQUIRED',response.ok?null:'n8n respondeu HTTP '+response.status+'. Abra a execução do workflow; não reenvie enquanto o resultado for desconhecido.']);
        }catch{await pool.query("UPDATE studio_operations SET status='RECONCILIATION_REQUIRED',error='Resultado do envio desconhecido. Não reenviar sem reconciliação.' WHERE id=$1",[op.id]);}
      }
      if(Date.now()>=nextRemoteResultSyncAt){
        nextRemoteResultSyncAt=Date.now()+10000;
        try{await syncRemoteResult({pool,config:runtimeConfig.values});}catch(e){console.error('[studio] remote result sync unavailable',e.name);}
      }
      await pool.query("UPDATE studio_operations o SET status='SUCCEEDED',progress=100,completed_at=now(),error=NULL FROM ai_ads a WHERE a.id=o.ad_id AND o.status IN ('DISPATCHING','ACCEPTED','RECONCILIATION_REQUIRED') AND ((o.operation='briefing' AND a.status IN ('DRAFT','PUBLISHING','READY_PAUSED','ACTIVE')) OR (o.operation='approve' AND a.status IN ('READY_PAUSED','ACTIVE')) OR (o.operation='activate' AND a.status='ACTIVE'))");
      await pool.query("UPDATE studio_operations SET status='RECONCILIATION_REQUIRED',error='Sem confirmação após 15 minutos. Consulte a execução n8n.' WHERE status IN ('DISPATCHING','ACCEPTED') AND started_at<now()-interval '15 minutes'");
    }catch(e){console.error('[studio] dispatcher unavailable',e.code||e.name);}finally{busy=false;}
  }
  const timer=setInterval(()=>void tick(),3000);timer.unref();
  return {server,pool,close:async()=>{clearInterval(timer);await new Promise(resolve=>server.close(resolve));if(internalProxy)await new Promise(resolve=>internalProxy.close(resolve));await pool.end();}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const app=await createStudio();app.server.listen(Number(process.env.PORT||8080),'0.0.0.0',()=>console.log('[studio] gateway ready'));
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>void app.close());
}
