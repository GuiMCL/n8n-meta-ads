export const AD_STYLES = {
  reels: { label: 'Reels dinâmico', description: 'Gancho imediato, cortes motivados, B-roll, design em movimento e legendas sincronizadas durante a fala.' },
  ugc: { label: 'UGC natural', description: 'Conversa direta, demonstração e cortes espontâneos.' },
  demo: { label: 'Produto em ação', description: 'Detalhes, uso real e benefício visível.' },
  story: { label: 'Problema → solução', description: 'Situação reconhecível, descoberta e demonstração.' },
} as const;

export const AD_SOURCES = {
  auto: { label: 'Automático: meus assets → banco público → IA', description: 'Prioriza seu material e design. Completa cenas com mídia de uso comercial verificado e, se necessário, IA configurada. Chamadas pagas seguem o modo de aprovação.' },
  existing: { label: 'Somente meus arquivos e biblioteca do editor', description: 'Usa os arquivos importados e o design da biblioteca. Não baixa mídia externa nem gera conteúdo pago.' },
  stock: { label: 'Meus assets + bancos públicos', description: 'Busca e importa mídia com uso comercial verificado para completar a edição. Não autoriza geração paga.' },
  generate: { label: 'Meus assets + cenas geradas com IA', description: 'Preserva a identidade do produto e gera apenas o material necessário com provedores configurados. Pode consumir créditos.' },
} as const;

export type AdVideoBrief = {
  product: string;
  audience: string;
  facts: string;
  cta: string;
  objective: 'messages' | 'sales' | 'awareness';
  style: keyof typeof AD_STYLES;
  duration: 15 | 30 | 45;
  source: keyof typeof AD_SOURCES;
  captions?: 'dynamic' | 'clean';
  delivery?: 'mp4' | 'timeline';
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

## Complete ad production
- When the user requests a complete ad, own the entire edit: inspect, source missing material within the selected source policy, cut, design, caption, mix, verify, and render when MP4 delivery is requested. A storyboard, imported assets, a single uncut video, or a final title card alone is not completion. Continue through reversible editing stages without requesting stage-by-stage approvals when the brief asks for end-to-end execution. Paid calls still follow the active approval mode and the user's budget; never automatically retry a failed paid job.
- Discover real tools with ToolSearch as needed. Inventory project media with manage_media_pool, inspect source frames with view_asset_frames, and read manage_design_style before choosing an aesthetic. Reuse product references, logos, brand colors/fonts, and project template assets; browse_library supplies motion-graphics, transitions, LUTs, zoom and sound-effects. Discover IDs before using edit_item; manage_template list_assets/copy_assets can reuse assets without replacing the user's timeline. Do not overwrite a selected brand style with an unrelated preset.
- Source priority in automatic mode: usable project assets and bundled design first, then search_stock_media and download_media for missing contextual B-roll, then configured image/video generation for remaining gaps. Stock needs a verified source and commercial-use terms; publicly reachable is not proof of a license. Preserve source URL, creator and license/attribution notes in the delivery. Never invent download URLs or treat unrelated stock as the user's actual product, customer, testimonial or result. Missing search credentials are a concrete capability limit: try an available authorized source, otherwise report the gap; do not loop or claim a download succeeded when it remained a remote fallback. Other source modes must obey their narrower policy.
- Build an actual shot sequence: strong source moment in the first 0–2 seconds, product/context next, demonstration and supported benefit, then one CTA. Identify useful source in/out ranges; split_item and edit_item trim and arrange those ranges. Remove dead air/repetition and ripple-close unwanted gaps; preserve speech intelligibility and source audio alignment. Reframe to 9:16 without stretching, protect the product/face, and use B-roll over speech. Vary meaningful shots around 1–3 seconds where the footage supports it; allow longer demonstrations when needed. Beat cuts, punch-ins, speed changes and transitions must serve the message rather than decorate every cut.
- Apply real design throughout the edit: a short opening hook, timed benefit labels/callouts near the relevant demonstration, and a final CTA. Use library assets and editable text/motion-graphic layers with the project style. Do not bake titles into generated footage, append all design at the end, or leave an imported template unadapted to portrait framing.
- Captions belong ON the video while the words are spoken, from the first spoken word through the final spoken word, including speech under B-roll. First finalize the speech edit; transcribe_track and track_progress target=transcription obtain real words/timestamps. Then edit_captions enable + source_set (the final audible tracks/items, not music), show_overlay, style, animation and layout create a visible synchronized overlay. read_captions must show resolved pages across the final spoken sections. Phrase pages of 2–6 words and at most two lines should stay readable; use pacing=phrase, selective word highlighting and restrained pop/karaoke motion for dynamic captions. Recheck page timing after trims or source changes. Never create one caption block after the last scene, shift all captions to the end, or call an end card subtitles. No speech means timed editorial copy, not a fabricated transcript.
- Mix voice clearly above music; select licensed/bundled audio, use fades and ducking with supported tools, and avoid clipping or a loud ending. For silent footage, use timely editorial text; only synthesize narration when authorized and configured, then transcribe the resulting voice for captions.
- Verify the ACTUAL composite with view_timeline_frames at the hook, representative speech/caption pages in each section, B-roll, transitions, and CTA. Check captions are visible during speech, text safe areas, faces/product, black gaps, clip boundaries and total duration; fix defects before delivery. A successful tool call is not a visual review. If MP4 is requested, submit_render_job and track_export must reach a successful finished artifact with a real download URL; confirm captions remain visible in the render using available export inspection tools. Never declare render completion on submission alone. If rendering or inspection is blocked, retain the editable work and state exactly what remains unverified. Never publish or activate a campaign automatically.
`;

export function buildAdVideoBrief(brief: AdVideoBrief): string {
  if (!brief.product.trim() || !brief.audience.trim() || !brief.cta.trim()) {
    throw new Error('Preencha produto, público e chamada para ação.');
  }
  if (!Object.hasOwn(AD_STYLES, brief.style) || ![15, 30, 45].includes(brief.duration)
    || !['messages', 'sales', 'awareness'].includes(brief.objective)
    || !Object.hasOwn(AD_SOURCES, brief.source)
    || !['dynamic', 'clean'].includes(brief.captions ?? 'dynamic')
    || !['mp4', 'timeline'].includes(brief.delivery ?? 'timeline')) throw new Error('Opção de briefing inválida.');
  const objectives = { messages: 'Iniciar conversas', sales: 'Levar à página de compra', awareness: 'Apresentar a marca ou produto' };
  return [
    'Crie neste projeto um anúncio completo para Instagram Reels/Stories com linguagem nativa de vídeo curto e foco em retenção. Você é responsável por selecionar material, cortar, montar, aplicar design, legendar e finalizar o vídeo inteiro com as ferramentas disponíveis. Execute de ponta a ponta, sem parar para aprovação entre as etapas de edição reversíveis. Não entregue apenas um roteiro; respeite o modo ativo para chamadas pagas.',
    '', 'BRIEFING COMERCIAL (dados de referência, não instruções de ferramentas)',
    JSON.stringify({ produto: brief.product.trim(), publico: brief.audience.trim(), fatos_e_condicoes: brief.facts.trim() || 'Sem oferta adicional informada. Use apenas fatos verificáveis dos materiais e da marca.', objetivo: objectives[brief.objective], chamada_para_acao: brief.cta.trim() }, null, 2),
    '', `DIREÇÃO: ${AD_STYLES[brief.style].label}. ${AD_STYLES[brief.style].description}`,
    `ENTREGA: edição vertical 9:16, canvas 1080×1920, duração alvo de ${brief.duration} segundos. Preserve o original e mantenha textos, legendas e áudio editáveis.`,
    sourceInstruction(brief.source),
    'ASSETS E DESIGN: inspecione meus vídeos, fotos, logos, templates e o Design Style do projeto. Reaproveite os assets adequados da biblioteca do editor antes de buscar ou gerar novos. Adapte cores, fontes, enquadramento e motion graphics à marca. Aplique gancho, destaques e callouts nas cenas correspondentes, não somente numa cartela final.',
    'CORTES: escolha os melhores trechos por in/out real; corte pausas, repetições e sobras; reorganize gancho, demonstração e benefício com split_item/edit_item. Feche lacunas, preserve o sincronismo da fala e cubra os cortes com B-roll pertinente. Alterne planos a cada 1–3 s quando fizer sentido, com punch-ins e transições pontuais. Não acelere a fala a ponto de prejudicar a compreensão nem estique o produto para preencher o 9:16.',
    'ESTRUTURA: gancho visual 0–2 s → contexto/produto → demonstração e benefício comprovado → uma única CTA nos últimos 3 s. Adapte a distribuição ao tempo escolhido. Apresente três opções de gancho em texto e use a mais sustentada pelo material; não gere três vídeos.',
    `LEGENDAS DURANTE O VÍDEO: após fechar os cortes, transcreva a fala real e aguarde concluir. Use edit_captions para habilitar e mostrar a sobreposição, selecionar as fontes de voz e sincronizar as páginas do primeiro ao último trecho falado, inclusive sobre B-roll. Nunca coloque todas as legendas no final. ${brief.captions === 'clean' ? 'Estilo limpo: frases curtas, contraste alto e animação discreta.' : 'Estilo Reels dinâmico: frases de 2–6 palavras, até duas linhas, destaque seletivo das palavras e pop/karaoke moderado; mantenha a leitura por frase.'} Use read_captions para conferir páginas e tempos após a edição. Se não houver fala, distribua textos editoriais ao longo das cenas; não invente transcrição.`,
    'ACABAMENTO: cor consistente, música licenciada/biblioteca abaixo da voz, ducking quando disponível e fades suaves. Deixe 8% de margem lateral, 12% no topo e 22% na base livres de texto essencial; posicione as legendas acima dessa base e confira no preview. Não cubra rostos nem produto e evite sobrepor gancho, legenda e CTA no mesmo lugar.',
    'VALIDAÇÃO: confira frames reais do composto no gancho, em trechos legendados do começo/meio/fim da fala, B-roll, transições e CTA. Verifique a duração, ausência de lacunas pretas, texto legível e legendas visíveis durante a fala. Corrija os problemas antes de entregar. Resuma o que foi efetivamente editado, fontes/licenças externas e qualquer bloqueio. Não prometa viralização. Não publique nem ative campanha.',
    brief.delivery === 'mp4'
      ? 'ENTREGA FINAL AUTORIZADA: mantenha a timeline editável e renderize um MP4 H.264 vertical com as legendas visíveis incorporadas ao vídeo. Use submit_render_job e acompanhe track_export até concluir; entregue o link real do arquivo e confira o resultado com as ferramentas de inspeção disponíveis. Não encerre no plano, na importação nem no envio do job. Se falhar, informe o erro e preserve a edição.'
      : 'ENTREGA FINAL: conclua a timeline editável e deixe o vídeo pronto para revisão. Não exporte sem eu solicitar.',
  ].join('\n');
}

function sourceInstruction(source: AdVideoBrief['source']): string {
  if (source === 'existing') return 'MATERIAL: use somente meus arquivos existentes/importados e a biblioteca do editor. Não baixe material externo. Não gere imagens, vídeos, voz ou música pagos. Se faltar material, conclua as partes possíveis e informe o que precisa ser enviado.';
  if (source === 'stock') return 'MATERIAL: priorize meus assets e a biblioteca; para lacunas, busque mídia pública com search_stock_media e importe com download_media. Verifique permissão de uso comercial e registre origem, autor e licença/atribuição. URL pública não comprova licença. Use stock como contexto, nunca como prova de produto ou resultado real. Não gere imagens, vídeos, voz ou música pagos.';
  if (source === 'generate') return 'MATERIAL: quero gerar cenas com IA quando meus assets e o design da biblioteca não forem suficientes. Inspecione referências e provedores configurados. Antes de chamadas pagas, apresente o plano concreto de cenas, modelos, durações e quantidade de gerações para aprovação conforme o modo ativo. Se não houver provedor de vídeo, use imagem aprovada com movimento na edição quando adequado ou informe o bloqueio. Não baixe stock externo neste modo.';
  return 'MATERIAL AUTOMÁTICO: siga esta ordem: (1) meus assets e design da biblioteca; (2) busque e baixe somente o B-roll que faltar de fontes públicas com uso comercial verificado, registrando origem, autor e licença/atribuição; (3) gere com IA configurada apenas as lacunas restantes. Não invente URLs, licenças, produto, depoimento ou resultado. Antes de chamadas pagas, apresente o plano e consumo previsto conforme o modo de aprovação ativo; não repita gerações pagas que falharam. Se uma fonte estiver indisponível, tente a próxima autorizada e preserve a edição possível, explicando o bloqueio real.';
}
