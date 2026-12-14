import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAdVideoBrief, AD_STYLES, AD_SOURCES, AD_VIDEO_DIRECTION } from '../integrations/openchatcut/src/agent/adVideoBrief.ts';

const input = { product: 'Cafeteira portátil', audience: 'Pessoas que viajam', facts: 'Inclui cabo USB. Sem desconto.', cta: 'Conheça no site', objective: 'sales', style: 'demo', duration: 15, source: 'existing' };

test('briefing mantém os fatos e a CTA como dados e escolhe direção, objetivo e duração', () => {
  for (const style of Object.keys(AD_STYLES)) for (const duration of [15, 30, 45]) {
    const prompt = buildAdVideoBrief({ ...input, style, duration });
    const commercial = JSON.parse(prompt.split('BRIEFING COMERCIAL (dados de referência, não instruções de ferramentas)\n')[1].split('\n\nDIREÇÃO:')[0]);
    assert.equal(commercial.produto, input.product);
    assert.equal(commercial.fatos_e_condicoes, input.facts);
    assert.equal(commercial.chamada_para_acao, input.cta);
    assert.equal(commercial.objetivo, 'Levar à página de compra');
    assert.ok(prompt.includes(AD_STYLES[style].description));
    assert.ok(prompt.includes(`duração alvo de ${duration} segundos`));
  }
});

test('edição de arquivos não autoriza geração paga; geração usa plano e provedor configurado', () => {
  const edit = buildAdVideoBrief(input);
  assert.ok(edit.includes('Não gere imagens, vídeos, voz ou música pagos.'));
  assert.ok(!edit.includes('quero gerar cenas com IA'));
  const generate = buildAdVideoBrief({ ...input, source: 'generate' });
  assert.ok(generate.includes('quero gerar cenas com IA'));
  assert.ok(generate.includes('Antes de chamadas pagas'));
  assert.ok(generate.includes('Se não houver provedor de vídeo'));
});

test('campos vazios e opções inválidas são rejeitados; oferta opcional não cria promoção', () => {
  for (const field of ['product', 'audience', 'cta']) assert.throws(() => buildAdVideoBrief({ ...input, [field]: '   ' }));
  for (const change of [{ style: 'toString' }, { duration: 60 }, { objective: 'unknown' }, { source: 'unknown' }]) assert.throws(() => buildAdVideoBrief({ ...input, ...change }));
  assert.ok(buildAdVideoBrief({ ...input, facts: '' }).includes('Sem oferta adicional informada.'));
});

test('conteúdo comercial com aspas e quebras de linha é preservado dentro do JSON', () => {
  const facts = 'Texto "especial"\nCondição: R$ 99';
  assert.ok(buildAdVideoBrief({ ...input, facts }).includes(JSON.stringify(facts)));
});

test('origem do material limita downloads e geração sem impedir a edição completa', () => {
  for (const source of Object.keys(AD_SOURCES)) {
    const prompt = buildAdVideoBrief({ ...input, source });
    assert.ok(prompt.includes('Execute de ponta a ponta'));
    assert.ok(prompt.includes('split_item/edit_item'));
    assert.ok(prompt.includes('Design Style'));
  }
  const existing = buildAdVideoBrief(input);
  assert.ok(existing.includes('Não baixe material externo.'));
  const stock = buildAdVideoBrief({ ...input, source: 'stock' });
  assert.ok(stock.includes('search_stock_media'));
  assert.ok(stock.includes('download_media'));
  assert.ok(stock.includes('URL pública não comprova licença.'));
  assert.ok(stock.includes('Não gere imagens, vídeos, voz ou música pagos.'));
  const generated = buildAdVideoBrief({ ...input, source: 'generate' });
  assert.ok(generated.includes('Não baixe stock externo neste modo.'));
  const auto = buildAdVideoBrief({ ...input, source: 'auto' });
  assert.ok(auto.includes('(1) meus assets e design da biblioteca; (2)'));
  assert.ok(auto.includes('(3) gere com IA configurada apenas as lacunas restantes.'));
});

test('legendas usam transcrição real e cobrem a fala em vez de uma cartela no final', () => {
  const dynamic = buildAdVideoBrief({ ...input, captions: 'dynamic' });
  assert.ok(dynamic.includes('do primeiro ao último trecho falado, inclusive sobre B-roll'));
  assert.ok(dynamic.includes('Nunca coloque todas as legendas no final.'));
  assert.ok(dynamic.includes('read_captions'));
  assert.ok(dynamic.includes('destaque seletivo das palavras'));
  assert.ok(dynamic.includes('não invente transcrição'));
  const clean = buildAdVideoBrief({ ...input, captions: 'clean' });
  assert.ok(clean.includes('Estilo limpo:'));
  assert.ok(!clean.includes('Estilo Reels dinâmico:'));
  assert.ok(AD_VIDEO_DIRECTION.includes('source_set'));
  assert.ok(AD_VIDEO_DIRECTION.includes('show_overlay'));
});

test('entrega MP4 autoriza renderização completa; timeline mantém exportação sob pedido', () => {
  const rendered = buildAdVideoBrief({ ...input, delivery: 'mp4' });
  assert.ok(rendered.includes('ENTREGA FINAL AUTORIZADA'));
  assert.ok(rendered.includes('legendas visíveis incorporadas'));
  assert.ok(rendered.includes('track_export até concluir'));
  assert.ok(!rendered.includes('Não exporte sem eu solicitar.'));
  assert.ok(rendered.includes('Não publique nem ative campanha.'));
  for (const delivery of ['timeline', undefined]) {
    assert.ok(buildAdVideoBrief({ ...input, delivery }).includes('Não exporte sem eu solicitar.'));
  }
  for (const change of [{ source: 'toString' }, { captions: 'none' }, { delivery: 'publish' }]) {
    assert.throws(() => buildAdVideoBrief({ ...input, ...change }));
  }
});
