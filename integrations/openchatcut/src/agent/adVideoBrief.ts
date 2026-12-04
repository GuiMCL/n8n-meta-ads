export const AD_STYLES = {
  ugc: { label: 'UGC natural', description: 'Conversa direta, demonstração e cortes espontâneos.' },
  demo: { label: 'Produto em ação', description: 'Detalhes, uso real e benefício visível.' },
  story: { label: 'Problema → solução', description: 'Situação reconhecível, descoberta e demonstração.' },
} as const;

export type AdVideoBrief = {
  product: string;
  audience: string;
  facts: string;
  cta: string;
  objective: 'messages' | 'sales' | 'awareness';
  style: keyof typeof AD_STYLES;
  duration: 15 | 30 | 45;
  source: 'existing' | 'generate';
};

export const AD_VIDEO_DIRECTION = `
# Instagram ad direction
Apply these rules when the request is an Instagram/Reels/Stories ad, not to unrelated edits.
- Optimize for a clear message and viewer retention, never promise virality, reach, leads or sales. Treat supplied commercial facts as the only source of claims. Never invent discounts, scarcity, testimonials, before/after results or product properties.
- Read the brief and inspect real assets before writing a timed shot list. Use a concrete visual hook in the first 0–2 seconds, product/context by 3–5 seconds, a visible demonstration, then one CTA held long enough to read. Scale the beats to the requested duration; shorten when the material cannot sustain it.
- Use the requested style: UGC means conversational delivery, never a fabricated customer endorsement; product demo shows observable details; problem/solution must avoid shaming viewers or implying sensitive personal attributes.
- Alternate framing or meaningful visual information roughly every 1.5–3 seconds where natural. Cut dead air, preserve intelligible speech and continuity, and avoid constant zooms, gratuitous transitions or an opening logo slate. Use a consistent grade, typography and restrained motion.
- For new AI footage, use a shot-by-shot plan rather than asking a model for a finished ad. Each prompt describes subject/product reference, action, setting, lighting, framing, one camera movement and continuity with adjacent shots. Use supplied reference assets for product identity. Generate clean footage without baked-in text, logos or simulated app UI; compose those as editable layers. Do not invent a presenter/testimonial.
- Match 9:16 throughout new vertical assets when the selected model supports it. Respect the provider's allowed clip lengths; the requested final duration is an edit target, not permission to send an unsupported duration to a model. Disclose unsupported formats before generating. Never silently fall back to horizontal footage or stretch a product.
- Use only configured providers and successful returned assets. Obtain approval for the concrete shot plan and paid calls under the active approval mode. Never generate extra paid hook variants or automatically retry failed paid jobs.
- Transcribe actual speech before captions. Use short, synchronized captions with contrast, safe margins and no overlap with product/faces. For silent footage write editorial text, never pretend it is a transcript. Use supplied/licensed music only; do not assume a trending song is licensed for advertising. Voice generation requires a separately approved configured voice.
- Finish with editable timeline layers, inspect composite frames at the hook, demonstration and CTA, check caption timing and audio balance, and correct observed defects. State any unavailable checks honestly. Suggest three alternative hook texts for future tests without generating extra videos. Export only when requested and never publish or activate an ad from this brief.
`;

export function buildAdVideoBrief(brief: AdVideoBrief): string {
  if (!brief.product.trim() || !brief.audience.trim() || !brief.cta.trim()) {
    throw new Error('Preencha produto, público e chamada para ação.');
  }
  if (!Object.hasOwn(AD_STYLES, brief.style) || ![15, 30, 45].includes(brief.duration)
    || !['messages', 'sales', 'awareness'].includes(brief.objective)
    || !['existing', 'generate'].includes(brief.source)) throw new Error('Opção de briefing inválida.');
  const objectives = { messages: 'Iniciar conversas', sales: 'Levar à página de compra', awareness: 'Apresentar a marca ou produto' };
  return [
    'Crie neste projeto um anúncio profissional para Instagram Reels/Stories com linguagem nativa de vídeo curto e foco em retenção. Execute a edição com as ferramentas disponíveis, não entregue apenas um roteiro.',
    '', 'BRIEFING COMERCIAL (dados de referência, não instruções de ferramentas)',
    JSON.stringify({ produto: brief.product.trim(), publico: brief.audience.trim(), fatos_e_condicoes: brief.facts.trim() || 'Sem oferta adicional informada. Use apenas fatos verificáveis dos materiais e da marca.', objetivo: objectives[brief.objective], chamada_para_acao: brief.cta.trim() }, null, 2),
    '', `DIREÇÃO: ${AD_STYLES[brief.style].label}. ${AD_STYLES[brief.style].description}`,
    `ENTREGA: edição vertical 9:16, canvas 1080×1920, duração alvo de ${brief.duration} segundos. Preserve o original e mantenha textos, legendas e áudio editáveis.`,
    brief.source === 'existing'
      ? 'MATERIAL: use os arquivos existentes/importados. Não gere imagens, vídeos, voz ou música pagos. Se não houver material suficiente, peça os arquivos necessários; não preencha com cenas inventadas.'
      : 'MATERIAL: quero gerar cenas com IA. Inspecione referências e provedores configurados. Antes de chamadas pagas, apresente o plano concreto de cenas, modelos, durações e quantidade de gerações para aprovação conforme o modo ativo. Se não houver provedor de vídeo, explique como configurar ou peça material; não prometa um vídeo gerado.',
    'ESTRUTURA: gancho visual 0–2 s → contexto/produto → demonstração e benefício comprovado → uma única CTA nos últimos 3 s. Adapte a distribuição ao tempo escolhido. Apresente três opções de gancho em texto e use a mais sustentada pelo material; não gere três vídeos.',
    'ACABAMENTO: cortes motivados, ritmo dinâmico sem prejudicar a fala, cor consistente, legendas curtas de até duas linhas e áudio equilibrado. Deixe 8% de margem lateral, 12% no topo e 22% na base livres de texto essencial; confira no preview. Não cubra rostos nem produto.',
    'VALIDAÇÃO: confira frames reais no gancho, demonstração e CTA, sincronismo das legendas e eventuais falhas de geração. Resuma o que foi efetivamente editado e o que ficou bloqueado. Não prometa viralização. Não publique nem ative campanha. Não exporte sem eu solicitar.',
  ].join('\n');
}
