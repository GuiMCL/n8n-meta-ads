import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname,join,resolve} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const lock=JSON.parse(await readFile(join(root,'upstream.lock.json'),'utf8'));
const git=(cwd,args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
for(const [name,info]of Object.entries(lock)){
 const dir=join(root,'vendor',name);let exists=true;try{await readdir(dir);}catch(e){if(e.code!=='ENOENT')throw e;exists=false;}
 if(!exists){await mkdir(dirname(dir),{recursive:true});git(root,['clone','--no-checkout',info.url,dir]);git(dir,['checkout','--detach',info.commit]);}
 if(git(dir,['rev-parse','HEAD'])!==info.commit)throw Error('Commit diferente em '+dir+'. Preservado; use checkout novo para a versão fixada.');
}
async function overlay(dir,relative=''){
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const rel=join(relative,entry.name);const src=join(dir,entry.name);
  if(entry.isDirectory()){await overlay(src,rel);continue;}
  const dest=join(root,'vendor','openchatcut',rel);const next=await readFile(src);
  let current=null;try{current=await readFile(dest);}catch(e){if(e.code!=='ENOENT')throw e;}
  if(current?.equals(next))continue;
  let original=null;try{original=execFileSync('git',['show','HEAD:'+rel.replaceAll('\\','/')],{cwd:join(root,'vendor','openchatcut'),stdio:['ignore','pipe','pipe']});}catch{}
  if(current&&(!original||!current.equals(original)))throw Error('Alteração local preservada: '+dest+'. Faça merge manual do overlay.');
  await mkdir(dirname(dest),{recursive:true});await writeFile(dest,next);
 }
}
await overlay(join(root,'integrations','openchatcut'));
console.log('Fontes fixadas e integração aplicada. Nenhuma alteração local divergente foi sobrescrita.');
