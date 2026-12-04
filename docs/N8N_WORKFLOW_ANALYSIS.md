# Análise dos workflows n8n

Data: 2026-12-02. Auditoria estática; importação e execução n8n real ainda não verificadas. Originais preservados. Nenhum valor de credencial é reproduzido.

## n8n_instagram_ads_ai.json

50 nós; ativo: false; ordem: v1. Sem subworkflow executeWorkflow.

| Nó | Tipo / versão | Destinos | Responsabilidade |
|---|---|---|---|
| CONFIG - Meta | code 2 | Validar briefing | JavaScript: validação/transformação; 296 caracteres |
| WEBHOOK - Novo briefing | webhook 2 | CONFIG - Meta | POST ai-ads/briefing; resposta onReceived |
| Validar briefing | code 2 | IA - Gerar copy | JavaScript: validação/transformação; 1076 caracteres |
| IA - Gerar copy | httpRequest 4.2 | Interpretar criativos | HTTP POST; https://api.openai.com/v1/chat/completions |
| Interpretar criativos | code 2 | IA - Gerar imagem | JavaScript: validação/transformação; 315 caracteres |
| IA - Gerar imagem | httpRequest 4.2 | Consolidar imagem | HTTP POST; https://api.openai.com/v1/images/generations |
| Consolidar imagem | code 2 | Salvar rascunho | JavaScript: validação/transformação; 182 caracteres |
| Salvar rascunho | postgres 2.6 | sem saída | SQL: INSERT INTO ai_ads (id,nome,briefing,copy,image_b64,status) VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,'DRAFT') ON CONFLICT (id) DO NOTHING RETURNING id,status |
| Video IA - Enfileirar | httpRequest 4.2 | sem saída | HTTP POST; https://queue.fal.run/fal-ai/ovi |
| Salvar fila de video | postgres 2.6 | sem saída | SQL: UPDATE ai_ads SET video_request_id=$2,video_status='IN_QUEUE',updated_at=now() WHERE id=$1 RETURNING id,status,video_status |
| Solicitar video? | if 2.2 | sem saída | Agendamento/configuração |
| WEBHOOK - Nova promocao | webhook 2 | Validar promocao | POST waia/promocao; resposta onReceived |
| Validar promocao | code 2 | IA - Criar texto da promocao | JavaScript: validação/transformação; 1036 caracteres |
| IA - Criar texto da promocao | httpRequest 4.2 | Preparar envios | HTTP POST; https://api.openai.com/v1/chat/completions |
| Preparar envios | code 2 | WAIA - Enviar promocao | JavaScript: validação/transformação; 522 caracteres |
| WAIA - Enviar promocao | httpRequest 4.2 | sem saída | HTTP POST; ={{ ($env.WAIA_API_URL // 'https://api.waiaconnect.com') + '/v1/messages' }} |
| WEBHOOK - Aprovar | webhook 2 | Validar aprovacao | POST ai-ads/approve; resposta onReceived |
| Validar aprovacao | code 2 | Reservar publicacao | JavaScript: validação/transformação; 457 caracteres |
| Reservar publicacao | postgres 2.6 | Exigir rascunho | SQL: UPDATE ai_ads SET status='PUBLISHING',updated_at=now() WHERE id=$1 AND status='DRAFT' RETURNING id,briefing,copy,image_b64,video_url,status |
| Exigir rascunho | code 2 | META - Criar campanha | JavaScript: validação/transformação; 309 caracteres |
| META - Criar campanha | httpRequest 4.2 | META - Criar conjunto | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/act_" + $("Exigir rascunho").first().json.briefing.conta + "/campaigns" }} |
| META - Criar conjunto | httpRequest 4.2 | META - Upload imagem | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/act_" + $("Exigir rascunho").first().json.briefing.conta + "/adsets" }} |
| Midia video? | if 2.2 | sem saída | Agendamento/configuração |
| META - Upload video | httpRequest 4.2 | META - Criativo video | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/act_" + $("Exigir rascunho").first().json.briefing.conta + "/advideos" }} |
| META - Criativo video | httpRequest 4.2 | META - Anuncio video PAUSED | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/act_" + $("Exigir rascunho").first().json.briefing.conta + "/adcreatives" }} |
| META - Upload imagem | httpRequest 4.2 | Extrair hash imagem | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/act_" + $("Exigir rascunho").first().json.briefing.conta + "/adimages" }} |
| Extrair hash imagem | code 2 | META - Criativo imagem | JavaScript: validação/transformação; 158 caracteres |
| META - Criativo imagem | httpRequest 4.2 | META - Anuncio imagem PAUSED | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/act_" + $("Exigir rascunho").first().json.briefing.conta + "/adcreatives" }} |
| META - Anuncio video PAUSED | httpRequest 4.2 | Salvar IDs campanha video | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/act_" + $("Exigir rascunho").first().json.briefing.conta + "/ads" }} |
| META - Anuncio imagem PAUSED | httpRequest 4.2 | Salvar IDs campanha imagem | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/act_" + $("Exigir rascunho").first().json.briefing.conta + "/ads" }} |
| Salvar IDs campanha video | postgres 2.6 | sem saída | SQL: UPDATE ai_ads SET status='READY_PAUSED',meta_campaign_id=$2,meta_adset_id=$3,meta_ad_id=$4,updated_at=now() WHERE id=$1 RETURNING id,status,meta_campaign_id,meta_ad_id |
| Salvar IDs campanha imagem | postgres 2.6 | sem saída | SQL: UPDATE ai_ads SET status='READY_PAUSED',meta_campaign_id=$2,meta_adset_id=$3,meta_ad_id=$4,updated_at=now() WHERE id=$1 RETURNING id,status,meta_campaign_id,meta_ad_id |
| WEBHOOK - Ativar | webhook 2 | Validar ativacao | POST ai-ads/activate; resposta onReceived |
| Validar ativacao | code 2 | Buscar anuncio pronto | JavaScript: validação/transformação; 259 caracteres |
| Buscar anuncio pronto | postgres 2.6 | Validar ID ativar | SQL: SELECT id,meta_campaign_id,meta_adset_id,meta_ad_id,status FROM ai_ads WHERE id=$1 AND status='READY_PAUSED' |
| Validar ID ativar | code 2 | META - Ativar conjunto | JavaScript: validação/transformação; 118 caracteres |
| META - Ativar conjunto | httpRequest 4.2 | META - Ativar campanha | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/" + $("Validar ID ativar").first().json.meta_adset_id }} |
| META - Ativar campanha | httpRequest 4.2 | META - Ativar anuncio | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/" + $("Validar ID ativar").first().json.meta_campaign_id }} |
| META - Ativar anuncio | httpRequest 4.2 | Marcar ativo | HTTP POST; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/" + $("Validar ID ativar").first().json.meta_ad_id }} |
| Marcar ativo | postgres 2.6 | sem saída | SQL: UPDATE ai_ads SET status='ACTIVE',updated_at=now() WHERE id=$1 RETURNING id,status,meta_campaign_id |
| CRON - Monitorar | scheduleTrigger 1.2 | Buscar campanhas ativas | Agendamento/configuração |
| Buscar campanhas ativas | postgres 2.6 | META - Insights | SQL: SELECT id,meta_campaign_id FROM ai_ads WHERE status='ACTIVE' AND meta_campaign_id IS NOT NULL LIMIT 100 |
| META - Insights | httpRequest 4.2 | Salvar relatorio | HTTP GET; ={{ "https://graph.facebook.com/" + ($env.META_GRAPH_VERSION//"v24.0") + "/" + $json.meta_campaign_id + "/insights?fields=campaign_id,impressions,clicks,spend,ctr,cpc,actions&date_preset=last_7d" }} |
| Salvar relatorio | postgres 2.6 | sem saída | SQL: UPDATE ai_ads SET latest_insights=$2::jsonb,updated_at=now() WHERE meta_campaign_id=$1 RETURNING id,status,latest_insights |
| CRON - Videos | scheduleTrigger 1.2 | sem saída | Agendamento/configuração |
| Buscar videos pendentes | postgres 2.6 | FAL - Status | SQL: SELECT id,video_request_id FROM ai_ads WHERE video_status='IN_QUEUE' AND video_request_id IS NOT NULL LIMIT 100 |
| FAL - Status | httpRequest 4.2 | Video concluido? | HTTP GET; ={{ "https://queue.fal.run/fal-ai/ovi/requests/" + $json.video_request_id + "/status" }} |
| Video concluido? | if 2.2 | FAL - Resultado | Agendamento/configuração |
| FAL - Resultado | httpRequest 4.2 | Salvar URL video | HTTP GET; ={{ "https://queue.fal.run/fal-ai/ovi/requests/" + $("Buscar videos pendentes").item.json.video_request_id }} |
| Salvar URL video | postgres 2.6 | sem saída | SQL: UPDATE ai_ads SET video_url=$2,video_status='READY',updated_at=now() WHERE id=$1 RETURNING id,video_url,video_status |

Variáveis referenciadas: OPENAI_API_KEY, FAL_KEY, WAIA_WEBHOOK_SECRET, WAIA_API_URL, WAIA_API_KEY, WAIA_CONNECTION_ID, ADS_WEBHOOK_SECRET, META_GRAPH_VERSION, META_ACCESS_TOKEN.
Credenciais: . Ausência de credencial Postgres exige configuração manual.

## n8n_waia_promocoes.json

5 nós; ativo: false; ordem: v1. Sem subworkflow executeWorkflow.

| Nó | Tipo / versão | Destinos | Responsabilidade |
|---|---|---|---|
| WEBHOOK - Nova promocao | webhook 2 | Validar promocao | POST waia/promocao; resposta onReceived |
| Validar promocao | code 2 | IA - Criar texto da promocao | JavaScript: validação/transformação; 1053 caracteres |
| IA - Criar texto da promocao | httpRequest 4.2 | Preparar envios | HTTP POST; https://api.openai.com/v1/chat/completions |
| Preparar envios | code 2 | WAIA - Enviar promocao | JavaScript: validação/transformação; 522 caracteres |
| WAIA - Enviar promocao | httpRequest 4.2 | sem saída | HTTP POST; ={{ ($env.WAIA_API_URL // 'https://api.waiaconnect.com') + '/v1/messages' }} |

Variáveis referenciadas: WAIA_WEBHOOK_SECRET, OPENAI_API_KEY, WAIA_API_URL, WAIA_API_KEY, WAIA_CONNECTION_ID.
Credenciais: . Ausência de credencial Postgres exige configuração manual.

## Fluxo original e problemas

Briefing → configuração → validação → copy OpenAI → parse JSON → imagem OpenAI → base64 → INSERT ai_ads DRAFT. Aprovação → reserva SQL DRAFT/PUBLISHING → campanha PAUSED → conjunto PAUSED → upload imagem → criativo → anúncio PAUSED → salvar IDs. Ativação separada → conjunto/campanha/anúncio ACTIVE → status. Cron 30min → campanhas ativas → insights últimos 7 dias → atualizar JSON. Vídeo fal, upload/criativo de vídeo e cron existem mas não são alcançados pelo caminho de entrada; não provam edição audiovisual. WAIA gera texto e envia para cada telefone; não será acionado pelo painel.

- CONFIG contém IDs fixos e placeholders de token/segredo. Não expor valores; derivado usa ambiente.
- Validar briefing contém regex HTTPS excessivamente escapada; precisa teste executando código.
- Validar ativacao pode aceitar ausência de header e env ausente (undefined === undefined); falhar fechado. WAIA standalone também permite segredo ausente.
- Modelos texto/imagem hardcoded; modelo de imagem não deve ser presumido disponível. Tornar obrigatórios via ambiente. json_object não garante schema; validar campos e usar json_schema.
- ai_ads usa ads-executionID; onReceived retorna aceite antes da validação/resultado, sem ID correlacionado útil ao frontend. Acrescentar ID gerado pelo backend no derivado, preservando legado.
- Reserva SQL reduz concorrência mas não reconcilia criação parcial Meta. Não reexecutar automaticamente publicação após timeout. IDs só salvos ao fim; objetos pausados podem ficar órfãos.
- Sem Error Trigger, saga, retry/backoff explícito nem callback; erros ficam nas execuções n8n. Gateway precisa representar resultado desconhecido honestamente.
- Cron consulta só ativos, métricas limitadas sem paginação nem divisão por criativo/plataforma; não existe dashboard.
- WHATSAPP idempotency_key usa relógio/aleatoriedade, muda no retry: não é deduplicação durável. Destinatários/consentimento e limite de lote não garantidos. Não ativar esse fluxo pela integração.
- Sem tenant/user/project, auth por segredo global, sem RBAC/aprovação com identidade. original só aceita booleans.
- FAL é geração externa e não edição de material bruto; manter ramo desconectado.
- Base64 de imagem armazenado no banco; mantido apenas por compatibilidade legado; mídia nova deve permanecer no storage original.
- Instalador desabilita proteção env e usa n8n latest; tem possível fechamento de função write_files ausente. Preservar versão local e substituí-lo como caminho recomendado por Compose novo.
- Graph v24 ainda suportada segundo changelog oficial consultado; nenhum motivo para upgrade indiscriminado. Disponibilidade/parametrização real dependem da conta.

## Contrato de integração planejado
Gateway registra execution/correlation/project/user/brand e idempotency key antes de enviar. n8n recebe ID ads-numérico estável. Polling lê ai_ads filtrando IDs registrados, não lista todo o legado. Aceite HTTP não significa operação concluída. Publicação cria PAUSED; ativação bloqueada por configuração e confirmação separada. Operações incertas requerem reconciliação.

## Alterações
A serem registradas após gerar workflow derivado em workflows/studio-ads.json. Arquivos originais não substituídos. Credenciais referenciadas serão copiadas sem modificar seus objetos. Novos webhooks usam prefixo studio para evitar colisão.

## Alterações efetivamente realizadas no derivado

workflows/studio-ads.json é gerado por scripts/build-workflow.mjs. IDs, nomes, número de nós, conexões e referências de credenciais pré-existentes são preservados; testes verificam esses invariantes. Nome do workflow alterado, active=false, metadados de instância/pin removidos.

- Webhooks recebem prefixo studio/ e autenticação Header Auth com slot de credencial, sem segredo em JSON.
- CONFIG deixa de injetar placeholders/IDs fixos e repassa o envelope do backend.
- Validação recebe ID estável ads-numérico, correlação/projeto/usuário/marca/execução e IDs de conta enviados pelo backend. Regex HTTPS corrigida; sem depender do global URL no sandbox Code.
- OpenAI texto/imagem usa Header Auth, modelos/base configurados pelo backend; copy usa json_schema estrito e valida tipos/tamanhos ao interpretar. A imagem permanece no formato legado base64 no banco somente por compatibilidade.
- Aprovação e ativação exigem boolean estrito; autenticação acontece no próprio webhook e não depende de segredo env possivelmente ausente.
- Chamadas Meta usam credencial Header Auth, versão v24 preservada, retryOnFail=false. Criações continuam PAUSED.
- Não foram conectados vídeo/fal/WAIA; esses ramos históricos têm referências env incompatíveis com bloqueio de env e não são operacionais nesta composição. Não executar seus triggers.
- Gateway persiste intenção, trava textos aprovados atomicamente e acompanha resultado por polling do banco. Somente retorno ai_ads confirma conclusão; aceite n8n não é sucesso. Timeout vira RECONCILIATION_REQUIRED.

Não houve importação em instância n8n, teste real de nodes, chamadas OpenAI/Meta ou publicação. Não considerar a compatibilidade de runtime comprovada pelos testes estáticos. Configurar credenciais manualmente antes de ativar.

A reserva de aprovação também compara a revisão exata de ai_ads.updated_at enviada pela UI; mudanças concorrentes invalidam aprovação anterior antes de enfileirar. A revisão retorna como texto PostgreSQL para preservar precisão.

## Pacote automático do container único

A cópia gerenciada em runtime (docker/managed-n8n.mjs) resolve IDs persistentes de três credenciais internas, envia OpenAI/Meta ao relay privado, desabilita os ramos WAIA/fal não integrados e acrescenta um webhook autenticado de health conectado a SELECT 1 no PostgreSQL. O bootstrap importa e publica via CLI oficial e confirma a resposta SQL antes de abrir o painel. Os JSON originais e workflows/studio-ads.json auditado não são substituídos por esse pacote. Provedores reais permanecem configuráveis no painel, sem valores secretos versionados.


## Correção do fluxo de criativos enviados (2026-12-02)

Atualizados os exports locais WAIA + Instagram Ads e workflows/studio-ads.json, além do dispatcher em studio/server.mjs.

- A UI envia foto/vídeo como multipart no campo binário media; o dispatcher reenvia o arquivo no briefing e na aprovação humana. O caminho é validado por UUID e extensão antes da leitura.
- No briefing, creative_source=upload ignora o nó de geração de imagem. Foto enviada segue para análise visual via modelo OpenAI Vision configurado; vídeo é aceito para campanha, mas ainda não há extração/análise de frames nem transcrição automática.
- Na aprovação, o fluxo Studio recupera o binário após os nós de criação Meta e envia a foto/vídeo para o endpoint apropriado. Anúncios permanecem PAUSED; a ativação continua sendo uma etapa separada.
- O Studio recebeu a referência de credencial Postgres e os cabeçalhos de autenticação OpenAI/Meta do fluxo WAIA. O arquivo workflows/studio-ads.json contém credenciais em linha, permanece local e foi incluído no .gitignore.
- Os valores existentes em nós do fluxo de produção foram preservados; nenhum segredo foi removido ou substituído.

Validação estática executada: JSON válido, nós Code do WAIA e do Studio compilam com node --check; referências entre nós resolvem; studio/server.mjs compila. Não foram executados workflows nem chamadas OpenAI/Meta, uploads reais, publicação ou ativação. Para MP4s grandes, o limite de payload do n8n precisa ser aumentado na instância antes do envio.

Pendente para comprovar ponta a ponta: importar o Studio no n8n, confirmar o segredo do webhook na aplicação, testar uma foto e um MP4 pequeno, e validar os uploads/IDs na Meta sem ativar anúncio. Análise visual de vídeo, extração de frames e transcrição seguem pendentes.

Complemento audiovisual: a foto enviada é incluída como entrada de visão no pedido OpenAI, mantendo a geração de imagem desativada para esse ramo. Para MP4 com até 25 MB e modelo OPENAI_TRANSCRIPTION_MODEL configurado, o fluxo transcreve o áudio e usa a transcrição ao redigir o anúncio. Acima de 25 MB, a transcrição é ignorada e a proposta usa o briefing; análise visual de frames continua pendente.
Referência do limite de transcrição: https://platform.openai.com/docs/guides/speech-to-text (documentação oficial OpenAI).

Transporte e limites: n8n documenta limite padrão de webhook de 16 MB; configure N8N_PAYLOAD_SIZE_MAX=128 na instância self-hosted para receber os uploads de até 100 MB aceitos pela UI. O workflow Studio usa o caminho /webhook/studio/ai-ads/briefingg; o export WAIA mantém /webhook/ai-ads/briefing. Configure no painel a URL que corresponde ao workflow importado.
Referências oficiais: [Webhook n8n](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/) e [transcrição OpenAI](https://platform.openai.com/docs/guides/speech-to-text).

## Correção de allowlist e destino Studio

A lista de hosts autorizados agora acrescenta o domínio n8n.revizeautocenter.shop aos hosts definidos em STUDIO_ALLOWED_N8N_HOSTS, sem substituir os demais. A URL informada passou na validação local mesmo com outro host configurado.

Na configuração persistente do contêiner Studio, briefing, aprovação e ativação foram alinhados aos caminhos /webhook/studio/ai-ads/{briefing,approve,activate}. Segredos e outras integrações foram preservados. O contêiner foi reiniciado e voltou saudável.

Não foi enviada requisição ao workflow remoto; a validação não gerou execução, chamada OpenAI ou anúncio.

Correção do campo binário: a validação agora procura o arquivo nos campos media, media0, data ou em qualquer binário cujo MIME seja image/* ou video/* e o normaliza para media. Removida a opção Binary Property fixa dos Webhooks multipart, que pode acrescentar índice ao nome do arquivo. O n8n remoto precisa receber essa atualização no workflow; o JSON local não altera automaticamente o workflow publicado.


## Rota exclusiva briefingg

A aplicação usa a URL de produção /webhook/studio/ai-ads/briefingg. A URL /webhook-test/studio/ai-ads/briefingg só é válida enquanto Listen for test event estiver ativo no n8n. O n8n remoto precisa de N8N_PAYLOAD_SIZE_MAX=128 para aceitar os uploads de até 100 MB; essa configuração foi adicionada ao Compose local, mas não foi aplicada ao host remoto.
