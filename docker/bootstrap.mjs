import { migrateStudio } from '../studio/migrate.mjs';
import {spawn} from 'node:child_process';
import {readFile,mkdir,chown,chmod,stat,rename} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {join} from 'node:path';
import pg from 'pg';
import {atomicJson} from '../studio/runtime-config.mjs';
import {provisionN8n} from './managed-n8n.mjs';
import {runnerEnvironment} from './runner.mjs';
const state=process.env.STUDIO_DATA_DIR||'/data';
const pgBin=process.env.PG_BIN||'/usr/lib/postgresql/17/bin';
const pgOldBin=process.env.PG_OLD_BIN||'/usr/lib/postgresql/15/bin';
const app='/app';const children=new Map();let stopping=false;
const exists=async p=>{try{await stat(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function owned(dir,uid,gid){await mkdir(dir,{recursive:true,mode:0o700});await chown(dir,uid,gid);await chmod(dir,0o700);}
async function run(command,args,{env=process.env,uid,gid,input,cwd}={}){
 return new Promise((resolve,reject)=>{
  const child=spawn(command,args,{env,uid,gid,cwd,stdio:['pipe','pipe','pipe']});let out='';let size=0;
  child.stdout.on('data',chunk=>{size+=chunk.length;if(size<1024*1024)out+=chunk;});
  // Never relay CLI stderr, SQL, credential files, or process args into logs.
  child.stderr.resume();child.on('error',()=>reject(Error('Failed to launch initialization command.')));
  child.on('exit',code=>code===0?resolve(out.trim()):reject(Error('Initialization command failed: '+command.split('/').pop()+' (exit '+code+').')));child.stdin.end(input);
 });
}
function service(name,command,args,options){
 if(stopping)throw Error('Initialization interrupted');
 const child=spawn(command,args,{...options,detached:true,stdio:['ignore','inherit','inherit']});children.set(name,child);
 child.on('error',()=>{console.error('[appliance] '+name+' failed to start');void shutdown(1);});
 child.on('exit',()=>{children.delete(name);if(!stopping){console.error('[appliance] '+name+' stopped unexpectedly');void shutdown(1);}});return child;
}
async function waitFor(check,seconds,label){const until=Date.now()+seconds*1000;while(Date.now()<until){if(stopping)throw Error('Initialization interrupted');try{if(await check())return;}catch{}await pause(500);}throw Error('Timed out waiting for '+label);}
async function stopChild(name){const child=children.get(name);if(!child)return;children.delete(name);child.removeAllListeners('exit');const done=new Promise(resolve=>child.once('exit',resolve));try{process.kill(-child.pid,'SIGTERM');}catch{}await Promise.race([done,pause(15000)]);if(child.exitCode===null)try{process.kill(-child.pid,'SIGKILL');}catch{}}
async function shutdown(code){if(stopping)return;stopping=true;for(const name of ['gateway','editor','runner','n8n','postgres'])await stopChild(name);process.exitCode=code;}
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>void shutdown(0));
try{
 // Fail before starting databases if an incomplete image was deployed.
 const workflowSource=join(app,'workflows/studio-ads.json');
 const workflow=JSON.parse(await readFile(workflowSource,'utf8'));
 if(!Array.isArray(workflow.nodes)||!workflow.nodes.length)throw Error('Packaged workflow has no nodes. Rebuild the application image.');
 await mkdir(state,{recursive:true});const postgresUid=Number(await run('id',['-u','postgres']));const postgresGid=Number(await run('id',['-g','postgres']));
 for(const dir of ['config','editor','n8n','home','bootstrap'])await owned(join(state,dir),1000,1000);
 for(const dir of ['postgres','pgsocket'])await owned(join(state,dir),postgresUid,postgresGid);
 const systemFile=join(state,'config/system.json');let system;
 if(await exists(systemFile))system=JSON.parse(await readFile(systemFile,'utf8'));
 else{
  if(await exists(join(state,'postgres/PG_VERSION')))throw Error('Database exists without its secrets. Restore config/system.json from backup.');
  system={version:1,appPassword:randomBytes(32).toString('hex'),n8nPassword:randomBytes(32).toString('hex'),webhook:process.env.ADS_WEBHOOK_SECRET||randomBytes(32).toString('hex'),encryptionKey:process.env.N8N_ENCRYPTION_KEY||randomBytes(32).toString('hex'),ids:{workflow:randomBytes(12).toString('hex'),webhook:randomBytes(12).toString('hex'),proxy:randomBytes(12).toString('hex'),postgres:randomBytes(12).toString('hex'),health:randomUUID()}};
  await atomicJson(systemFile,system);await chown(systemFile,1000,1000);
 }
 if(process.env.N8N_ENCRYPTION_KEY&&process.env.N8N_ENCRYPTION_KEY!==system.encryptionKey)throw Error('N8N encryption key differs from persisted state. Existing credentials preserved; restore original key.');
 let pgData=join(state,'postgres');const oldBackup=join(state,'postgres-15-backup');const upgradeData=join(state,'postgres-17-upgrade');
 if(!await exists(join(pgData,'PG_VERSION'))&&await exists(oldBackup)&&await exists(join(upgradeData,'PG_VERSION'))){await rename(upgradeData,pgData);}
 if(await exists(join(pgData,'PG_VERSION'))){
  const installed=Number((await readFile(join(pgData,'PG_VERSION'),'utf8')).trim());
  if(installed<17){
   if(installed!==15)throw Error('Unsupported PostgreSQL data version; database was left unchanged.');
   console.log('[appliance] preparing copy-based PostgreSQL 15 to 17 upgrade');
   if(await exists(oldBackup))throw Error('An earlier database upgrade needs recovery; original data was left unchanged.');
   if(await exists(upgradeData)){if(!await exists(join(upgradeData,'PG_VERSION'))||Number((await readFile(join(upgradeData,'PG_VERSION'),'utf8')).trim())!==17)throw Error('An earlier database upgrade needs recovery; original data was left unchanged.');}
   else{await owned(upgradeData,postgresUid,postgresGid);await run(join(pgBin,'initdb'),['-D',upgradeData,'--encoding=UTF8','--locale=C.UTF-8','--auth-local=trust','--auth-host=scram-sha-256'],{uid:postgresUid,gid:postgresGid});}
   await run(join(pgBin,'pg_upgrade'),['--check','--old-bindir',pgOldBin,'--new-bindir',pgBin,'--old-datadir',pgData,'--new-datadir',upgradeData,'--username','postgres'],{uid:postgresUid,gid:postgresGid,cwd:'/tmp'});
   await run(join(pgBin,'pg_upgrade'),['--copy','--old-bindir',pgOldBin,'--new-bindir',pgBin,'--old-datadir',pgData,'--new-datadir',upgradeData,'--username','postgres'],{uid:postgresUid,gid:postgresGid,cwd:'/tmp'});
   await rename(pgData,oldBackup);await rename(upgradeData,pgData);
   console.log('[appliance] database upgraded; PostgreSQL 15 copy retained as backup');
  }else if(installed!==17)throw Error('Unsupported PostgreSQL data version; database was left unchanged.');
 }else await run(join(pgBin,'initdb'),['-D',pgData,'--encoding=UTF8','--locale=C.UTF-8','--auth-local=trust','--auth-host=scram-sha-256'],{uid:postgresUid,gid:postgresGid});
 console.log('[appliance] starting private PostgreSQL');
 service('postgres',join(pgBin,'postgres'),['-D',pgData,'-h','127.0.0.1','-k',join(state,'pgsocket'),'-c','log_statement=none','-c','log_min_error_statement=panic'],{uid:postgresUid,gid:postgresGid});
 await waitFor(async()=>{try{await run(join(pgBin,'pg_isready'),['-h',join(state,'pgsocket'),'-U','postgres'],{uid:postgresUid,gid:postgresGid});return true;}catch{return false;}},60,'database');
 for(const [name,password]of [['studio',system.appPassword],['studio_n8n',system.n8nPassword]]){
  const database=name==='studio'?'studio':'n8n';
  const sql="DO $do$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+name+"') THEN CREATE ROLE "+name+" LOGIN PASSWORD '"+password.replaceAll("'","''")+"'; END IF; END $do$;\nSELECT 'CREATE DATABASE "+database+" OWNER "+name+"' WHERE NOT EXISTS(SELECT 1 FROM pg_database WHERE datname='"+database+"') \\gexec\n";
  await run(join(pgBin,'psql'),['-X','-v','ON_ERROR_STOP=1','-h',join(state,'pgsocket'),'-U','postgres','-d','postgres'],{uid:postgresUid,gid:postgresGid,input:sql});
 }
 const env={...process.env,HOME:join(state,'home'),NODE_ENV:'production',STUDIO_ALL_IN_ONE:'true',STUDIO_ALLOW_SETUP:'true',STUDIO_ADMIN_FILE:join(state,'config/admin.json'),STUDIO_CONFIG_FILE:join(state,'config/integrations.json'),STUDIO_ORIGIN:process.env.STUDIO_ORIGIN||'http://localhost:8088',STUDIO_INTERNAL_PROXY:'true',STUDIO_MANAGED_WORKFLOW:'true',DATABASE_URL:'postgresql://studio:'+system.appPassword+'@127.0.0.1:5432/studio',EDITOR_INTERNAL_URL:'http://127.0.0.1:5199',N8N_INTERNAL_URL:'http://127.0.0.1:5678',ADS_WEBHOOK_SECRET:system.webhook,OPENCHATCUT_DATA_DIR:join(state,'editor'),OPENCHATCUT_SETTINGS_FILE:join(state,'editor/settings.env'),MEDIA_DIR:join(state,'editor/media/uploads'),OPENCHATCUT_FFMPEG:'/usr/bin/ffmpeg',OPENCHATCUT_FFPROBE:'/usr/bin/ffprobe',STUDIO_RESTRICT_TO_STRUCTURED_TOOLS:'true',LLM_PROVIDER:'openai',TRANSCRIPTION_LANGUAGE:'pt',VITE_CONFIG_NATIVE_IGNORE_WARNING:'true'};
 const studioPool=new pg.Pool({connectionString:env.DATABASE_URL});try{await migrateStudio(studioPool);}finally{await studioPool.end();}
 const runnerToken=randomBytes(32).toString('hex');
 const n8nEnv={...env,N8N_USER_FOLDER:join(state,'n8n'),N8N_ENCRYPTION_KEY:system.encryptionKey,DB_TYPE:'postgresdb',DB_POSTGRESDB_HOST:'127.0.0.1',DB_POSTGRESDB_DATABASE:'n8n',DB_POSTGRESDB_USER:'studio_n8n',DB_POSTGRESDB_PASSWORD:system.n8nPassword,DB_TABLE_PREFIX:'n8n_',N8N_LISTEN_ADDRESS:'127.0.0.1',N8N_PORT:'5678',N8N_HOST:'127.0.0.1',N8N_PROTOCOL:'http',N8N_EDITOR_BASE_URL:'http://127.0.0.1:5678',N8N_WEBHOOK_URL:'http://127.0.0.1:5678/',N8N_BLOCK_ENV_ACCESS_IN_NODE:'true',N8N_SSRF_PROTECTION_ENABLED:'true',N8N_SSRF_ALLOWED_IP_RANGES:'127.0.0.1/32',N8N_SSRF_BLOCKED_IP_RANGES:'10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8,::1/128,169.254.0.0/16,fe80::/10,fc00::/7,fd00::/8,0.0.0.0/8,192.0.0.0/24,192.0.2.0/24,198.18.0.0/15,198.51.100.0/24,203.0.113.0/24',N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS:'true',N8N_DIAGNOSTICS_ENABLED:'false',N8N_PERSONALIZATION_ENABLED:'false',N8N_SECURE_COOKIE:'false',N8N_RUNNERS_MODE:'external',N8N_RUNNERS_AUTH_TOKEN:runnerToken,N8N_RUNNERS_BROKER_LISTEN_ADDRESS:'127.0.0.1',N8N_RUNNERS_BROKER_PORT:'5679',N8N_RUNNERS_PATH:'/runners',N8N_RUNNERS_TASK_TIMEOUT:'300',N8N_COMPRESSION_NODE_MAX_DECOMPRESSED_SIZE_BYTES:'2147483648',N8N_COMPRESSION_NODE_MAX_ZIP_ENTRIES:'5000',N8N_UNVERIFIED_PACKAGES_ENABLED:env.N8N_UNVERIFIED_PACKAGES_ENABLED||'false',N8N_DEFAULT_BINARY_DATA_MODE:'filesystem',N8N_STORAGE_PATH:join(state,'n8n/binary'),N8N_RESTRICT_FILE_ACCESS_TO:join(state,'editor/media/uploads'),EXECUTIONS_DATA_SAVE_ON_ERROR:'none',EXECUTIONS_DATA_SAVE_ON_SUCCESS:'none',N8N_LOG_LEVEL:'warn',GENERIC_TIMEZONE:'America/Sao_Paulo'};
 for(const key of ['N8N_RUNNERS_ENABLED','N8N_BINARY_DATA_STORAGE_PATH','WEBHOOK_URL'])delete n8nEnv[key];
 const n8nScript='/opt/n8n/node_modules/n8n/bin/n8n';
 console.log('[appliance] initializing private n8n');
 // BaseCommand initializes and migrates the database before listing workflows.
 // Do not start a server just for migrations: readiness can precede background
 // startup queries, which would be interrupted by the provisioning shutdown.
 await run(process.execPath,[n8nScript,'list:workflow','--onlyId'],{uid:1000,gid:1000,env:n8nEnv,cwd:join(state,'home')});
 const n8nPool=new pg.Pool({host:'127.0.0.1',port:5432,database:'n8n',user:'studio_n8n',password:system.n8nPassword});
 try{await provisionN8n({state,secrets:system,ids:system.ids,pool:n8nPool,source:workflowSource,env:n8nEnv,run:(args,childEnv)=>run(process.execPath,[n8nScript,...args],{uid:1000,gid:1000,env:childEnv})});}finally{await n8nPool.end();}
 console.log('[appliance] managed workflow configured; starting application');
 service('n8n',process.execPath,[n8nScript,'start'],{uid:1000,gid:1000,env:n8nEnv,cwd:join(state,'home')});
 await waitFor(async()=>{const r=await fetch('http://127.0.0.1:5678/healthz/readiness',{signal:AbortSignal.timeout(3000)});return r.ok;},180,'n8n');
 await owned('/tmp/studio-runner',1001,1001);
 const runnerEnv=await runnerEnvironment(runnerToken);
 service('runner',process.execPath,['/opt/n8n/node_modules/@n8n/task-runner/dist/start.js'],{uid:1001,gid:1001,env:runnerEnv,cwd:'/tmp/studio-runner'});
 await waitFor(async()=>{const r=await fetch('http://127.0.0.1:5681/healthz',{signal:AbortSignal.timeout(3000)});return r.ok;},60,'external JavaScript runner');
 service('editor',process.execPath,['--import','tsx','scripts/studio-server.ts'],{uid:1000,gid:1000,env,cwd:join(app,'vendor/openchatcut')});
 await waitFor(async()=>{const r=await fetch('http://127.0.0.1:5199/',{signal:AbortSignal.timeout(3000)});return r.ok;},180,'production editor');
 await waitFor(async()=>{const r=await fetch('http://127.0.0.1:5678/webhook/studio/health',{method:'POST',headers:{'x-ads-secret':system.webhook},signal:AbortSignal.timeout(10000)});if(!r.ok)return false;const result=await r.json();return result.ready===1;},120,'authenticated automation webhook');
 service('gateway',process.execPath,['studio/server.mjs'],{uid:1000,gid:1000,env,cwd:app});
 console.log('[appliance] open '+env.STUDIO_ORIGIN+' — one container, one application');
}catch(error){console.error('[appliance] initialization stopped:',error.message);await shutdown(1);}
