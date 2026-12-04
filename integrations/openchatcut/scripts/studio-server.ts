// Reuse the upstream production host instead of exposing Vite in the appliance.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {startEmbeddedServer} from '../desktop/embedded-server.ts';
import {seedDesktopEnv} from '../desktop/env-seed.ts';
import {setKeys} from '../server/keystore.ts';
const app=await startEmbeddedServer(resolve('dist'));
const saved=process.env.OPENCHATCUT_SETTINGS_FILE;
if(saved){const text=await readFile(saved,'utf8').catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return '';throw e;});seedDesktopEnv(text);}
if(process.env.STUDIO_CONFIG_FILE){
 const cfg=JSON.parse(await readFile(process.env.STUDIO_CONFIG_FILE,'utf8').catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return '{}';throw e;})) as Record<string,string>;
 const patch:Record<string,string>={LLM_PROVIDER:'openai'};
 for(const k of ['OPENAI_API_KEY','OPENAI_BASE_URL','OPENAI_TEXT_MODEL','OPENAI_VISION_MODEL','OPENAI_IMAGE_MODEL','OPENAI_TRANSCRIPTION_MODEL','OPENAI_TTS_MODEL'])if(cfg[k])patch[k]=cfg[k];
 if(cfg.OPENAI_API_KEY)patch.LLM_OPENAI_API_KEY=cfg.OPENAI_API_KEY;
 if(cfg.OPENAI_TEXT_MODEL)patch.LLM_OPENAI_MODEL=cfg.OPENAI_TEXT_MODEL;
 if(cfg.OPENAI_BASE_URL){patch.LLM_OPENAI_BASE_URL=cfg.OPENAI_BASE_URL;patch.IMAGE_BASE_URL=cfg.OPENAI_BASE_URL;}
 await setKeys(patch);
}
if(app.port!==5199)throw Error('Editor internal port unavailable.');
console.log('[editor] production server ready on loopback');
for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>{app.server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),15000).unref();});
