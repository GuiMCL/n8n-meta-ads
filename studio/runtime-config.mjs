import {readFile,writeFile,mkdir,rename,open,link,unlink} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {InputError} from './contracts.mjs';
export const CONFIG_KEYS=['OPENAI_API_KEY','OPENAI_BASE_URL','OPENAI_TEXT_MODEL','OPENAI_VISION_MODEL','OPENAI_IMAGE_MODEL','OPENAI_TRANSCRIPTION_MODEL','OPENAI_TTS_MODEL','META_ACCESS_TOKEN','META_AD_ACCOUNT_ID','META_PAGE_ID','META_INSTAGRAM_ACTOR_ID','META_GRAPH_VERSION','N8N_BRIEFING_WEBHOOK_URL','N8N_APPROVE_WEBHOOK_URL','N8N_ACTIVATE_WEBHOOK_URL','N8N_WEBHOOK_SECRET','STUDIO_ENABLE_PUBLICATION','STUDIO_ENABLE_ACTIVATION'];
const secrets=new Set(['OPENAI_API_KEY','META_ACCESS_TOKEN','ADS_WEBHOOK_SECRET','N8N_WEBHOOK_SECRET']);
export async function atomicJson(file,data){await mkdir(dirname(file),{recursive:true,mode:0o700});const temp=file+'.'+randomUUID()+'.tmp';const h=await open(temp,'wx',0o600);try{await h.writeFile(JSON.stringify(data,null,2)+'\n');await h.sync();}finally{await h.close();}await rename(temp,file);}
export function editorPatch(config){
 const patch={LLM_PROVIDER:'openai'};
 if(config.OPENAI_API_KEY){patch.PREFERRED_IMAGE_VENDOR='gpt-image-2';patch.PREFERRED_VOICE_VENDOR='openai';patch.PREFERRED_TRANSCRIPTION_PROVIDER='openai';patch.TRANSCRIPTION_LANGUAGE='pt';}
 for(const k of ['OPENAI_API_KEY','OPENAI_BASE_URL','OPENAI_TEXT_MODEL','OPENAI_VISION_MODEL','OPENAI_IMAGE_MODEL','OPENAI_TRANSCRIPTION_MODEL','OPENAI_TTS_MODEL'])if(config[k])patch[k]=config[k];
 if(config.OPENAI_API_KEY)patch.LLM_OPENAI_API_KEY=config.OPENAI_API_KEY;
 if(config.OPENAI_BASE_URL){patch.LLM_OPENAI_BASE_URL=config.OPENAI_BASE_URL;patch.IMAGE_BASE_URL=config.OPENAI_BASE_URL;}
 if(config.OPENAI_TEXT_MODEL)patch.LLM_OPENAI_MODEL=config.OPENAI_TEXT_MODEL;
 return patch;
}
export async function createRuntimeConfig(env=process.env){
 const file=env.STUDIO_CONFIG_FILE;let saved={};
 if(file)try{saved=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 const values={OPENAI_BASE_URL:'https://api.openai.com/v1',META_GRAPH_VERSION:'v24.0',STUDIO_ENABLE_PUBLICATION:'false',STUDIO_ENABLE_ACTIVATION:'false'};
 for(const k of CONFIG_KEYS)if(env[k])values[k]=env[k];
 for(const[k,v]of Object.entries(saved))if(CONFIG_KEYS.includes(k))values[k]=v;
 Object.assign(env,values);
 let pending=Promise.resolve();
 return {
  values,
  snapshot:()=>({values:Object.fromEntries(Object.entries(values).filter(([k])=>!secrets.has(k))),configured:Object.fromEntries([...secrets].map(k=>[k,!!values[k]]))}),
  async update(patch){
   // Serialize concurrent writes so one admin tab cannot discard another update.
   const apply=async()=>{
    const next={...values};
    for(const[k,raw]of Object.entries(patch)){
     if(!CONFIG_KEYS.includes(k))throw new InputError('Configuração não permitida: '+k);
     if(typeof raw!=='string'||raw.length>4096||/[\r\n\0]/.test(raw))throw new InputError('Valor inválido para '+k);
     const v=raw.trim();if(!v)continue; // Blank preserves configured secrets/models.
     if(k.startsWith('META_')&&k.endsWith('_ID')&&!/^\d+$/.test(v))throw new InputError('IDs Meta devem conter somente dígitos.');
     if(k==='META_GRAPH_VERSION'&&!/^v\d+\.0$/.test(v))throw new InputError('Versão Graph inválida.');
     if(k.endsWith('_MODEL')&&!/^[a-zA-Z0-9._:/-]+$/.test(v))throw new InputError('Identificador de modelo inválido.');
     if(k.startsWith('STUDIO_ENABLE_')&&!['true','false'].includes(v))throw new InputError('Valor booleano inválido.');
     if(k==='OPENAI_BASE_URL'){
      let u;try{u=new URL(v);}catch{throw new InputError('Base OpenAI inválida.');}
      const allowed=(env.STUDIO_ALLOWED_OPENAI_HOSTS||'api.openai.com').split(',');
      if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!allowed.includes(u.hostname)||u.port)throw new InputError('Host OpenAI não autorizado.');
     }
     if(k.endsWith('_WEBHOOK_URL')){
      let u;try{u=new URL(v);}catch{throw new InputError('URL do webhook n8n inválida.');}
      const allowed=[...new Set(['n8n.revizeautocenter.shop',...(env.STUDIO_ALLOWED_N8N_HOSTS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean)])];
      if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!allowed.includes(u.hostname)||u.port||!/^\/webhook\/[a-zA-Z0-9/_-]+$/.test(u.pathname))throw new InputError('Webhook n8n deve usar HTTPS, caminho /webhook/ e host autorizado.');
     }
     next[k]=k==='OPENAI_BASE_URL'?v.replace(/\/+$/,''):v.replace(/\/+$/,'');
    }
    if(next.STUDIO_ENABLE_ACTIVATION==='true'&&next.STUDIO_ENABLE_PUBLICATION!=='true')throw new InputError('Habilite publicação antes da ativação.');
    if(file)await atomicJson(file,next);Object.assign(values,next);Object.assign(env,next);return this.snapshot();
   };
   const task=pending.then(apply);pending=task.catch(()=>{});return task;
  },
 };
}
export async function readAdmin(file){if(!file)return null;try{return JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
export async function createAdmin(file,data){
 await mkdir(dirname(file),{recursive:true,mode:0o700});
 const temporary=file+'.'+randomUUID()+'.tmp';const h=await open(temporary,'wx',0o600);
 try{await h.writeFile(JSON.stringify(data));await h.sync();}finally{await h.close();}
 try{await link(temporary,file);}finally{await unlink(temporary);}
}
