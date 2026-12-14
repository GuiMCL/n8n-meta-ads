import { useId, useRef, useState, type FormEvent } from 'react';
import { AD_SOURCES, AD_STYLES, buildAdVideoBrief, type AdVideoBrief as Brief } from '../../agent/adVideoBrief';
import './ad-video-brief.css';

export function AdVideoBrief({ disabled, onApply }: { disabled: boolean; onApply: (prompt: string) => void }) {
  const id = useId();
  const details = useRef<HTMLDetailsElement>(null);
  const [style, setStyle] = useState<Brief['style']>('reels');
  const [source, setSource] = useState<Brief['source']>('auto');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      const prompt = buildAdVideoBrief({
        product: String(data.get('product')),
        audience: String(data.get('audience')),
        facts: String(data.get('facts')),
        cta: String(data.get('cta')),
        objective: data.get('objective') as Brief['objective'],
        duration: Number(data.get('duration')) as Brief['duration'],
        style,
        source,
        captions: data.get('captions') as Brief['captions'],
        delivery: data.get('delivery') as Brief['delivery'],
      });
      onApply(prompt);
      setNotice('Briefing adicionado à mensagem. Revise e envie para iniciar.');
      if (details.current) details.current.open = false;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Revise os campos e tente novamente.');
    }
  }
  return <div className="ad-video-brief">
    <details ref={details}>
      <summary>Criar anúncio para Instagram <span>Vídeo completo: cortes, design e legendas</span></summary>
      <form onSubmit={apply} className="ad-video-brief__form">
        <p>Defina a mensagem. O agente seleciona os assets, corta as cenas, aplica o design e coloca legendas durante a fala. No modo automático, busca ou gera o material que faltar.</p>
        <fieldset disabled={disabled}>
          <legend className="ad-video-brief__sr">Direção do anúncio</legend>
          <label htmlFor={`${id}-product`}>Produto ou serviço</label>
          <textarea id={`${id}-product`} name="product" required maxLength={2000} rows={2} placeholder="O que você vende e qual benefício pode demonstrar?"/>
          <label htmlFor={`${id}-audience`}>Para quem é o vídeo?</label>
          <input id={`${id}-audience`} name="audience" required maxLength={500} placeholder="Ex.: pessoas buscando praticidade na cozinha"/>
          <div className="ad-video-brief__row">
            <label>Objetivo<select name="objective" defaultValue="messages"><option value="messages">Gerar conversas</option><option value="sales">Visitas para compra</option><option value="awareness">Apresentar produto</option></select></label>
            <label>Duração<select name="duration" defaultValue="30"><option value="15">15 segundos</option><option value="30">30 segundos</option><option value="45">45 segundos</option></select></label>
          </div>
          <label>Estilo do vídeo<select value={style} onChange={event => setStyle(event.target.value as Brief['style'])}>{Object.entries(AD_STYLES).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}</select></label>
          <small>{AD_STYLES[style].description}</small>
          <label>Origem do material<select value={source} onChange={event => setSource(event.target.value as Brief['source'])}>{Object.entries(AD_SOURCES).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}</select></label>
          <small>{AD_SOURCES[source].description}</small>
          <div className="ad-video-brief__row">
            <label>Legendas durante a fala<select name="captions" defaultValue="dynamic"><option value="dynamic">Dinâmicas · destaque de palavras</option><option value="clean">Limpas · frases curtas</option></select></label>
            <label>Entrega<select name="delivery" defaultValue="mp4"><option value="mp4">Vídeo MP4 + timeline editável</option><option value="timeline">Timeline para revisar antes de exportar</option></select></label>
          </div>
          <label htmlFor={`${id}-facts`}>Oferta e informações confirmadas <span>(opcional)</span></label>
          <textarea id={`${id}-facts`} name="facts" maxLength={2000} rows={2} placeholder="Preço, condições, diferenciais e restrições reais"/>
          <label htmlFor={`${id}-cta`}>Chamada para ação</label>
          <input id={`${id}-cta`} name="cta" required maxLength={300} placeholder="Ex.: Fale com a equipe pelo WhatsApp"/>
          <p className="ad-video-brief__sequence">Assets → Cortes → Design → Legendas sincronizadas → Revisão → Entrega</p>
          {error && <p role="alert">{error}</p>}
          <button type="submit">Adicionar briefing à mensagem</button>
          <small>Vertical 9:16 · Edição completa com ritmo de Reels · Publicação exige aprovação separada. O desempenho depende do criativo, público e oferta.</small>
        </fieldset>
      </form>
    </details>
    {notice && <p className="ad-video-brief__notice" role="status">{notice}</p>}
  </div>;
}
