import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {internalTarget} from '../studio/internal-proxy.mjs';
const w=JSON.parse(await readFile(new URL('../workflows/studio-ads.json',import.meta.url),'utf8'));
const node=name=>w.nodes.find(n=>n.name===name);
const select=new Function('$input',node('Selecionar miniatura video').parameters.jsCode);
test('video creative receives preferred thumbnail URL',()=>{
  const selected=select({first:()=>({json:{data:[{uri:'https://example.com/first.jpg'},{uri:'https://example.com/preferred.jpg',is_preferred:true}]}})})[0].json;
  const lookup=name=>({first:()=>({json:name==='Selecionar miniatura video'?selected:name==='META - Upload video'?{id:'123'}:{briefing:{pagina_id:'456',instagram_actor_id:'789',url:'https://example.com'},copy:{primary_text:'Texto',headline:'Título'}}})});
  const expression=node('META - Criativo video').parameters.jsonBody.trim().slice(3,-2);
  const body=JSON.parse(new Function('$','return ('+expression+');')(lookup));
  assert.equal(body.object_story_spec.video_data.image_url,'https://example.com/preferred.jpg');
  assert.equal(body.object_story_spec.video_data.video_id,'123');
  assert.equal(body.object_story_spec.instagram_user_id,'789');
});
test('missing thumbnail stops before creating incomplete creative',()=>assert.throws(()=>select({first:()=>({json:{data:[]}})}),/A Meta ainda não disponibilizou/));
test('thumbnail lookup falls back to first usable image',()=>assert.equal(select({first:()=>({json:{data:[{}, {uri:'https://example.com/first.jpg'}]}})})[0].json.video_thumbnail_url,'https://example.com/first.jpg'));
test('internal relay supports video thumbnail lookup',()=>assert.equal(internalTarget('/meta/v24.0/123/thumbnails?fields=uri,is_preferred',{META_GRAPH_VERSION:'v24.0'}).url.href,'https://graph.facebook.com/v24.0/123/thumbnails?fields=uri,is_preferred'));
