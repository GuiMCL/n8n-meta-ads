import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const workflow=JSON.parse(await readFile(new URL('../workflows/studio-ads.json',import.meta.url),'utf8'));
const run=new Function('$input','$execution',workflow.nodes.find(n=>n.name==='Validar briefing').parameters.jsCode);
function validate(overrides={}){
  const body={nome:'Revisão',produto:'Revisão',url:'https://example.com',orcamento_diario:'10',id:'ads-123',projectId:'p',brandId:'b',userId:'u',correlationId:'c',executionId:'e',text_model:'gpt-5',openai_base_url:'https://api.openai.com/v1',conta:'123',pagina_id:'456',tipo_midia:'video',creative_source:'upload',creative_path:'/media/uploads/b7377454-78f2-41e6-a2d4-8ebd9efd0051.mp4',...overrides};
  return run({first:()=>({json:{body,ads_webhook_secret:'test',headers:{'x-ads-secret':'test'}},binary:{media:{mimeType:'video/mp4',data:'AAAA'}}})},{id:'execution'})[0];
}
for(const flag of [false,'false',undefined,'',true,'true'])test(`multipart transcription flag ${String(flag)}`,()=>{
  if(flag===true||flag==='true')assert.throws(()=>validate({transcription_enabled:flag}),/Transcrição ativada sem modelo/);
  else assert.equal(validate({transcription_enabled:flag}).json.transcription_enabled,false);
});
test('enabled transcription accepts configured model',()=>assert.equal(validate({transcription_enabled:'true',transcription_model:'whisper-1'}).json.transcription_enabled,true));
test('video upload does not require image generation model',()=>assert.equal(validate({transcription_enabled:'false',image_model:''}).json.tipo_midia,'video'));
test('missing text model identifies its configuration field',()=>assert.throws(()=>validate({text_model:''}),/text_model/));
