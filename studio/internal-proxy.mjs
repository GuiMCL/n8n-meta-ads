import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
const allowedOpenAI=new Set(['chat/completions','images/generations','audio/transcriptions']);
export function internalTarget(path,config){
 if(path.startsWith('/openai/')){const operation=path.slice(8);if(!allowedOpenAI.has(operation))return null;return {url:new URL((config.OPENAI_BASE_URL||'https://api.openai.com/v1').replace(/\/+$/,'')+'/'+operation),key:config.OPENAI_API_KEY};}
 const match=path.match(/^\/meta\/v\d+\.0\/(act_\d+|\d+)(?:\/(campaigns|adsets|adimages|advideos|adcreatives|ads|insights|thumbnails))?(\?[^#]*)?$/);
 if(!match)return null;
 return {url:new URL('https://graph.facebook.com/'+(config.META_GRAPH_VERSION||'v24.0')+'/'+match[1]+(match[2]?'/'+match[2]:'')+(match[3]||'')),key:config.META_ACCESS_TOKEN};
}
export function createInternalProxy(config,secret){
 return http.createServer(async(req,res)=>{
  const supplied=Buffer.from(String(req.headers['x-studio-internal']||''));const expected=Buffer.from(secret);
  if(!secret||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){res.writeHead(401);res.end();return;}
  const target=internalTarget(req.url||'',config);
  if(!target||!['GET','POST'].includes(req.method)){res.writeHead(404);res.end();return;}
  if(!target.key){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Configure a integração no Marketing Studio.'}));return;}
  try{
   let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>128*1024*1024){res.writeHead(413);res.end();return;}chunks.push(chunk);}
   const response=await fetch(target.url,{method:req.method,headers:{Authorization:'Bearer '+target.key,...(req.method==='GET'?{}:{'Content-Type':req.headers['content-type']||'application/json'})},body:req.method==='GET'?undefined:Buffer.concat(chunks),redirect:'error',signal:AbortSignal.timeout(120000)});
   res.writeHead(response.status,{'Content-Type':'application/json','Cache-Control':'no-store'});
   // Provider errors may echo inputs: only successful payloads go back to n8n.
   if(!response.ok){res.end(JSON.stringify({error:'Provider request failed',status:response.status}));return;}
   const data=Buffer.from(await response.arrayBuffer());res.end(data);
  }catch{if(!res.headersSent)res.writeHead(502,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Provider unavailable'}));}
 });
}
