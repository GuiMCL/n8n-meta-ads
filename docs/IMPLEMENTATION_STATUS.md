# Estado da implementação

## Atualização — integração do workflow de produção (2026-12-02)

A tela Integrações agora aceita URLs completas separadas para briefing, aprovação e ativação, mais `N8N_WEBHOOK_SECRET` exclusivo da instância externa. O segredo interno `ADS_WEBHOOK_SECRET` fica separado para o n8n embutido. As URLs exigem HTTPS e host permitido (`n8n.revizeautocenter.shop` por padrão). O dispatcher envia `client_request_id` estável, registra o HTTP status e mantém resultados incertos em reconciliação, sem retry automático. Propostas nessa condição exibem link para a página de execuções do workflow `Urplf42KSLsr0e88`.

Foi analisado o export local do workflow WAIA/Instagram Ads. Os caminhos esperados são `/webhook/ai-ads/briefing`, `/webhook/ai-ads/approve` e `/webhook/ai-ads/activate`; a aplicação anterior chamava apenas o caminho do workflow local `/webhook/studio/ai-ads/...`, incompatível com a instância de produção. O export contém segredos em texto puro: o arquivo foi adicionado ao `.gitignore` sem ser alterado. Revogar/rotacionar os segredos expostos antes de novas execuções é necessário.

Limites: o acesso remoto ao painel n8n de produção não foi autenticado nesta sessão; nenhuma execução foi consultada, reenviada ou modificada. O banco local confirmou duas propostas com `RECONCILIATION_REQUIRED`; a mais recente foi criada em 2026-12-02 18:07 UTC. Uma delas exibiu HTTP 404 na interface, e uma execução posterior mostrou `Unauthorized` no n8n; nenhuma proposta foi reenviada pelo agente. A resposta `Unauthorized` indica que o segredo enviado pela aplicação não correspondeu ao segredo do workflow. A UI agora separa o segredo externo e os internos; após o usuário girar o segredo no workflow, deve salvá-lo em Integrações. O workflow exportado ainda envia callbacks ao backend antigo, portanto o estado final/copy/imagem não será sincronizado com este painel até os callbacks serem apontados para a aplicação Studio. Não foram feitas chamadas à OpenAI nem Meta.

Validação após as alterações: `npm run check` passou; `node --test tests/*.test.mjs` passou 17/17; build de produção OpenChatCut passou com avisos upstream de chunks grandes e configuração Vite. Build Docker e boot com migração PostgreSQL 15→17 ainda em andamento.

## Atualização anterior — container único (2026-12-02)

A pedido do usuário, o Compose principal agora contém apenas studio. Docker Desktop foi iniciado e o Engine Linux respondeu; a imagem única está em construção para validação real.

Implementado: bootstrap/supervisor de PostgreSQL/n8n/editor/gateway; volume único /data; primeiro acesso pelo painel; importação e publicação automática do workflow; credenciais internas geradas/persistidas; relay autenticado de provedores; configuração central persistente aplicada ao editor e n8n; servidor de produção upstream em vez de Vite; composição antiga preservada; lockfile do n8n 2.50.6.

Validação atual: 17 testes passaram, incluindo sete testes novos de persistência, concorrência, setup exclusivo, masking de segredos, SSRF/allowlist e contrato gerenciado do workflow. Build/boot Docker ainda em acompanhamento. Testes pagos Meta/OpenAI não serão executados.

Arquivos novos: docker/{bootstrap,managed-n8n,healthcheck}.mjs; docker/n8n/{package,package-lock}.json; studio/{runtime-config,internal-proxy,migrate}.mjs; studio/setup.html; integrations/openchatcut/scripts/studio-server.ts; tests/appliance.test.mjs; docs/SINGLE_CONTAINER.md e N8N_RUNTIME_LICENSES.md. Dockerfile, Compose, README, .env.example, backend, tela Integrações e scripts adaptados.

Persistência antiga e credenciais do workspace preservadas. Novo modo usa volume/bancos próprios; não há migração automática nem downgrade de banco n8n 3.x. Isolamento multiempresa e publicação de vídeo permanecem pendentes.

## Registro anterior (histórico; configuração manual descrita abaixo foi substituída no modo único)


Atualizado em 2026-12-02. Entrega inicial de código, não plataforma completa validada. Nenhuma despesa/publicação executada.

## Implementado e verificado localmente

- Diagnóstico antes de modificar fontes; análise individual de ambos os workflows; inventário de licenças declarado nos lockfiles.
- Clones fixados de OpenChatCut e Meta Publisher; overlay reproduzível e proteção contra sobrescrita de alterações locais.
- Painel React no App do OpenChatCut, sem iframe: projetos reais, criação em quatro proporções, marcas, propostas, revisão de textos/imagem, aprovações, relatório parcial, integrações.
- Reuso de timeline, edição manual, chat, store de projetos, versões e render upstream. Build TypeScript/Vite passou na primeira compilação integrada; checagem TypeScript final também passou após ajustes de revisão. Não equivale a render/edição por IA ao vivo.
- Reuso do detector de proporção do Meta Publisher com aviso MIT. Não houve port completo do launcher/Supabase.
- Gateway: login scrypt, cookie HttpOnly/SameSite, sessão com hash/expiração/logout, Origin/Host, rate limiting, validação, proxy HTTP/WebSocket e limite streaming 1 GiB. Sintaxe verificada; runtime com PostgreSQL ainda não validado.
- Migrations idempotentes para marcas, associação de projetos, sessões, operações e auditoria; transação/advisory lock para migração.
- Fila durável de intenção/idempotência, ID/correlação/projeto/usuário/marca, polling, resultado desconhecido sem retry automático. Aprovação congela copy na mesma transação da intenção; texto só muda antes da reserva.
- Workflow derivado separado, preservando nós/conexões/referências e removendo placeholders do CONFIG no novo arquivo. Header Auth; JSON Schema estrito; modelos configuráveis; PAUSED; ativação separada e bloqueios por ambiente.
- Docker Compose com gateway/editor/PostgreSQL/n8n, volumes, rede privada, healthchecks, portas loopback e acesso administrativo opcional. Sem Redis/MinIO desnecessários nesta etapa.

## Testes e resultados

| Verificação | Resultado |
|---|---|
| npm test | 10/10 passaram: contratos, entradas, senha/cookies/origem, rate limit, idempotência, credenciais/nós preservados, Code nodes compilam, criação PAUSED |
| npm run check | Passou: sintaxe dos módulos do gateway |
| npm run prepare:vendor | Passou contra commits locais; overlay idempotente |
| Build OpenChatCut integrado | TypeScript + Vite passaram; warnings upstream de imports sem extensão e chunk grande |
| verify:editor upstream | Passou: 20 verificações de timeline, cortes, keyframes, propostas, legendas, transcrição e restauração |
| docker compose --env-file .env.example config --no-interpolate | Passou estruturalmente; não iniciou serviços nem validou segredos |
| Docker Engine | Indisponível: pipe docker_engine não encontrado; Docker Desktop não localizado no caminho padrão |
| Navegador/visual/E2E | Bloqueado: CUA browser access host unavailable; nenhuma captura ou aprovação visual |
| PostgreSQL/n8n/Meta/OpenAI ao vivo | Não executado; serviços/credenciais ausentes |

A instalação npm do editor exigiu nova tentativa com permissão após EPERM no cache. Node host 24.19.0 está abaixo do requisito upstream >=24.22.1; build passou, porém executar com a versão requerida continua obrigatório. Uma tentativa de rebuild falhou por arquivo de log aberto por outro processo. Rebuilds com redirecionamento PowerShell reportaram exit 1; o bundler isolado produziu dist e registrou built, e tsc -b final separado terminou com exit 0. A primeira execução completa npm run build terminou com exit 0. O log do rebuild final também registra built in 3.82s; o código retornado pelo redirecionamento PowerShell não foi tratado como sucesso do comando.

## Revisão independente

Revisão estática encontrou concorrência entre aceite e alteração de copy, falta de visibilidade de falhas de publicação, chave de retry descartável e logout oculto em mobile. Corrigidos. Uma regressão de captura do formulário de marcas foi identificada e corrigida. Revisão final dos itens estáticos corrigidos: SHIP no escopo verificado, sem aprovação visual nem end-to-end. O documenter confirmou coerência das diretrizes com os tokens e navegação; não houve inventário visual completo.

## Pendências e critérios de aceitação

| Critérios | Situação |
|---|---|
| 1 inicializar infraestrutura; 2 autenticação | Código/Compose presentes; falta teste de runtime com banco/Docker |
| 3 chave OpenAI; 4 conta Meta | UI de configuração do editor/ambiente e slots de credenciais; sem conexão real ou OAuth |
| 5 marca | Form/API/migration implementados; falta integração ao vivo |
| 6–12 upload/IA/timeline/manual/chat/versão/render | Funcionalidades upstream reaproveitadas e testes/build parciais; falta validar com mídia real, chave e render |
| 13–16 proposta/textos/preview/aprovação | Código integrado ao workflow de imagem; sem execução n8n real; preview local parcial |
| 17–19 criar PAUSED/ativar/métricas | Código de workflow existente adaptado; bloqueado por padrão; não testado com Meta |
| 20 otimização | Pendente |

Ainda pendentes: vídeo bruto até campanha de vídeo, mídia compartilhada entre projetos, Brand Kit completo editável/logotipos/fontes e contexto automático consistente em todos os chats, isolamento multiempresa/RBAC, contas Meta por marca/OAuth, camadas de imagem, preview oficial/áreas seguras, edição de todos os parâmetros de campanha, retry/reconciliação por objeto externo, métricas completas e recomendações. Configuração de OpenAI no editor e credenciais n8n ainda são separadas. OPENAI_VISION_MODEL é reservado e não roteia um modelo separado.

## Arquivos adicionados/modificados

Novos na raiz: README.md, package.json/package-lock.json, Dockerfile, docker-compose.yml, docker-compose.admin.yml, .env.example, .dockerignore, .gitignore, LICENSE, THIRD_PARTY_NOTICES.md, PRODUCT.md, DESIGN.md, upstream.lock.json.

Novos: docs/*, studio/{server,security,contracts}.mjs, studio/login.html, studio/migrations/001_studio.sql, scripts/{setup,prepare-vendor,build-workflow}.mjs, workflows/studio-ads.json, tests/studio.test.mjs, integrations/openchatcut/* (fontes modificadas).

Overlay OpenChatCut: src/App.tsx, src/app/appShell.ts, src/studio/{Studio.tsx,studio.css,meta-specs.ts}, server/keystore.ts, server/keystore-names.ts, server/plugins/image.ts. Arquivos originais do workspace e alterações locais não foram substituídos. vendor e .local ignorados.

## Próximas ações

Disponibilizar Docker Engine e Node compatível; executar setup/preencher ambiente; iniciar Compose; importar derivado e configurar credenciais; validar login/marcas/upload/edição/versões/render com uma mídia própria; validar n8n sem publicação real; implementar ponte do render para criativo de vídeo; fechar reconciliação/limites de gastos e isolamento antes de produção.

## Restrição de comandos

Compose define STUDIO_RESTRICT_TO_STRUCTURED_TOOLS=true: execução de scripts locais de skills e comandos arbitrários E2B são recusados no servidor do editor. Ferramentas estruturadas de edição e render permanecem reutilizadas. Overlays adicionais: server/plugins/skill-exec.ts e server/plugins/e2b.ts. Fora do Compose, manter essa variável para preservar a restrição.

## Limites adicionais

O orçamento do briefing valida R$10–R$1.000/dia, mas não representa teto vitalício nem controle agregado de gastos. Limites de tokens/custo agregado OpenAI, alertas financeiros e kill switch de campanhas ainda não foram implementados. Publicação e ativação continuam desabilitadas por padrão.

## Ajuste de desenvolvimento

O Vite reportou falha no warmup em /@fs/src/main.tsx. Alterado config/vite.config.ts para clientFiles relativo ./src/main.tsx (overlay incluído). A falha era do pré-carregamento, enquanto build de produção passava. Inicialização repetida: Vite ready em 3319 ms e sem repetir o erro de warmup no período observado. Servidor de teste encerrado após a verificação.

Porta escolhida: 8088. A porta 8080 já é usada pelo container temporal-ui de outro projeto; nenhum desses containers foi interrompido ou modificado. Porta interna do gateway continua 8080.

Build Linux: editor e addons n8n passaram. O empacotamento encontrou invalid user index:-1 em COPY --link --chown=node:node; alterado para UID/GID numéricos 1000:1000. O Docker também apresentou todos os containers anteriores parados em consulta posterior; não houve comando de parada/reinício desses containers nesta tarefa e OOMKilled do postiz estava false. Não foram reiniciados por estarem fora do escopo.

A cópia entre estágios de milhares de arquivos nativos apresentou lentidão/erro do BuildKit. A etapa final foi alterada para herdar diretamente o filesystem compilado e remover compiladores/git desnecessários; evita COPY/chown recursivo de todos os node_modules. O carregamento dos addons é verificado novamente após remover ferramentas de build.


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
