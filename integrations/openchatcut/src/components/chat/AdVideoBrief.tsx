import { useId, useRef, useState, type FormEvent } from 'react';
import { AD_STYLES, buildAdVideoBrief, type AdVideoBrief as Brief } from '../../agent/adVideoBrief';
import './ad-video-brief.css';

export function AdVideoBrief({ disabled, onApply }: { disabled: boolean; onApply: (prompt: string) => void }) {
  const id = useId();
  const details = useRef<HTMLDetailsElement>(null);
  const [style, setStyle] = useState<Brief['style']>('ugc');
  const [source, setSource] = useState<Brief['source']>('existing');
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
      <summary>Criar anúncio para Instagram <span>Briefing de vídeo</span></summary>
      <form onSubmit={apply} className="ad-video-brief__form">
        <p>Defina a mensagem. A IA monta gancho, cenas, legendas e CTA na timeline.</p>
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
          <label>Material<select value={source} onChange={event => setSource(event.target.value as Brief['source'])}><option value="existing">Editar meus arquivos</option><option value="generate">Gerar cenas com IA</option></select></label>
          <small>{source === 'generate' ? 'Requer provedor de vídeo configurado. Gerações podem consumir créditos; o plano segue o modo de aprovação do editor.' : 'Importe vídeos ou fotos no editor. Este briefing não autoriza novas gerações pagas.'}</small>
          <label htmlFor={`${id}-facts`}>Oferta e informações confirmadas <span>(opcional)</span></label>
          <textarea id={`${id}-facts`} name="facts" maxLength={2000} rows={2} placeholder="Preço, condições, diferenciais e restrições reais"/>
          <label htmlFor={`${id}-cta`}>Chamada para ação</label>
          <input id={`${id}-cta`} name="cta" required maxLength={300} placeholder="Ex.: Fale com a equipe pelo WhatsApp"/>
          <p className="ad-video-brief__sequence">Gancho → Demonstração → Benefício → CTA</p>
          {error && <p role="alert">{error}</p>}
          <button type="submit">Adicionar briefing à mensagem</button>
          <small>Vertical 9:16 · Legendas editáveis · Revisão antes de publicar. O desempenho depende do criativo, público e oferta.</small>
        </fieldset>
      </form>
    </details>
    {notice && <p className="ad-video-brief__notice" role="status">{notice}</p>}
  </div>;
}
