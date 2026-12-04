import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Exercise the actual dispatcher request builder without calling providers.
const source=await readFile(new URL('../studio/server.mjs',import.meta.url),'utf8');
const start=source.indexOf("const action=op.operation===");
const end=source.indexOf("await pool.query('UPDATE studio_operations SET status=$2",start);
assert.ok(start>=0&&end>start);
const dispatch=new (Object.getPrototypeOf(async function(){}).constructor)(
  'op','runtimeConfig','env','adId','admin','n8n','pool','readFile','join','fetch',
  source.slice(start,end),
);
const asset='b7377454-78f2-41e6-a2d4-8ebd9efd0051.mp4';
const payload={creative_source:'upload',creative_path:'/media/uploads/'+asset,tipo_midia:'video',brand:{name:'Revize'},transcription_model:'whisper-1'};
for(const operation of ['briefing','approve'])test(`${operation} sends actual video bytes in multipart media`,async()=>{
  let request;
  const bytes=Buffer.from([0,0,0,24,102,116,121,112,109,112,52,50]);
  await dispatch(
    {operation,id:'op-test',project_id:'project',brand_id:'brand',correlation_id:'correlation',payload:operation==='approve'?{aprovar:true}:payload},
    {values:{N8N_BRIEFING_WEBHOOK_URL:'https://n8n.example/webhook/briefing',N8N_APPROVE_WEBHOOK_URL:'https://n8n.example/webhook/approve',N8N_WEBHOOK_SECRET:'test-secret'}},
    {MEDIA_DIR:'/test/uploads'},'ads-123','admin','http://127.0.0.1:5678',
    {query:async()=>({rows:[{briefing:payload}]})},
    async path=>{assert.equal(path,'/test/uploads/'+asset);return bytes;},
    (...parts)=>parts.join('/'),
    async(url,options)=>{request=new Request(url,options);return {ok:true};},
  );
  assert.match(request.headers.get('content-type'),/^multipart\/form-data; boundary=/);
  assert.equal(request.headers.get('x-correlation-id'),'correlation');
  const form=await request.formData();
  const media=form.get('media');
  assert.equal(media.name,asset);
  assert.equal(media.type,'video/mp4');
  assert.deepEqual(Buffer.from(await media.arrayBuffer()),bytes);
  assert.equal(form.get('creative_source'),'upload');
  assert.equal(form.get('id'),'ads-123');
  assert.equal(form.get('brand'),JSON.stringify(payload.brand));
  if(operation==='briefing')assert.equal(form.get('transcription_enabled'),'true');
});
