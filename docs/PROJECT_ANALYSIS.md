# Diagnóstico — AI Marketing Studio

Data: 2026-12-02. Inspeção antes de alterar fontes.

## Estado inicial
Workspace: dois JSON n8n, ai_ads_schema.sql, instalador Bash e README. Git já tinha alterações em README_instagram_ads.md, install-n8n-vps.sh e n8n_instagram_ads_ai.json; n8n_waia_promocoes.json não rastreado. Preservar integralmente. Não havia frontend/backend, autenticação ou Docker Compose na raiz.

## Fontes verificadas
OpenChatCut: https://github.com/0xsline/OpenChatCut — 0ad177bc45c8784b51e9c54c0266009ad4f910dd, AGPL-3.0-or-later. Meta Publisher: https://github.com/smplas/meta-publisher — 8167e289839c2c8e5163c043d5fdd0eaf95c9130, MIT. Repositórios clonados em vendor após verificar disponibilidade, README, requisitos e licença. Nenhum AGENTS.md nos clones. n8n-meta-ads já é o workspace; não clonar sobre alterações locais.

## OpenChatCut — implementação inspecionada
React 19, TypeScript, Vite 8, Electron opcional; Node >=24.22.1 <25. src/App.tsx usa app/appShell e AppViews, dashboard e editor via hash. src/editor/types.ts contém ProjectDoc com assets, mediaFolders, timelines e activeTimelineId; timeline contém tracks/items, propriedades e configurações. src/editor e src/components implementam timeline, preview, inspector, chat, undo/redo e exportação; src/persist implementa projetos, versões e propostas. Persistência: IndexedDB/cache + armazenamento servidor SQLite e arquivos em OPENCHATCUT_DATA_DIR. server/plugins/index.ts monta middleware compartilhado entre Vite e Electron. Endpoints incluem /api/project-store, /api/keys, upload, transcription, image, voice, export, agent-runs e MCP. Remotion 4 e FFmpeg realizam processamento; IA chama ferramentas estruturadas, não edita MP4 diretamente. Server render e fila já existem; não adicionar outro motor.

Autenticação existente: loopback + Host/Origin e token MCP, adequada a app local, não a SaaS multiempresa. Configuração de chaves server-side com whitelist e persistência; respostas expõem apenas indicadores. Provedores incluem OpenAI, Anthropic, Google, xAI, fal e outros. OpenAI já suportado por AI SDK; reutilizar configuração, sem reescrever agente. Recursos existentes identificados em código não equivalem a testes executados neste ambiente. Há ferramentas de execução de skills, agentes CLI e E2B; não expor serviço diretamente na internet.

## Meta Publisher — implementação inspecionada
Next.js 16/React 19, NextAuth Google com allowlist de domínio, Supabase Postgres/Storage, Anthropic SDK, Stripe opcional. src/app/admin contém assets, launch, performance, settings; src/lib contém meta, assets, audiences, campaigns, performance, settings e IA. SQL migrations: publisher_settings singleton, publisher_assets, publisher_campaigns, publisher_campaign_alerts e publisher_ad_performance. RLS apenas service_role, explicitamente single-tenant. Biblioteca meta.ts implementa campanhas, adsets, criativos imagem/vídeo, uploads, insights e posicionamentos. Default PAUSED existe; publicação parcial e dependência Supabase precisam tratamento antes de integrar na camada comum. Não adotar outra autenticação ou outro frontend só para reutilizar telas. Reaproveitar o detector de proporção, mantendo licença; restante fica como fonte auditada, não anunciar integração completa.

## Workflows e banco local
Tabela ai_ads: briefing/copy JSONB, image_b64, vídeo e IDs Meta, status e latest_insights. Não há tenant/user/project/version ou auditoria. n8n é o orquestrador de anúncios; gateway deve validar, persistir operação e traduzir contratos, sem duplicar chamadas Meta. Ver análise individual em N8N_WORKFLOW_ANALYSIS.md.

## Decisões
1. Integrar painel como componente React no OpenChatCut, mesma aplicação, projetos e editor real; nenhum iframe.
2. Gateway autenticado na frente de TODAS as rotas do editor e endpoints do painel. Primeiro recorte é um administrador/uma organização; não afirmar isolamento multiempresa até adaptar todos os stores. Marcas dentro da organização são metadados, não fronteira de segurança.
3. PostgreSQL para marcas/operações/auditoria e ai_ads existente; mídia e timeline permanecem no store original, sem duplicação/base64 nova. Sem Redis/MinIO adicionais até necessidade demonstrada.
4. Workflow derivado opt-in, mantendo IDs, nomes, nós e referências de credenciais; original preservado. Publicação e ativação desabilitadas por padrão. Sem retry automático de mutações externas ambíguas.
5. Modelos via ambiente e settings existentes; preservar suporte upstream opcional sem afirmar que todos provedores já foram removidos.

## Limitações e riscos
Node instalado 24.19.0 abaixo do requisito upstream; Docker deve usar Node compatível. Não há credenciais externas fornecidas. Editor é grande e exige downloads de modelos/Chromium/FFmpeg; build e render têm custo de CPU/memória. Render local e APIs reais precisam validação específica. Multiempresa/RBAC, Brand Kit completo, biblioteca entre projetos, editor de imagem em camadas, aceite/rejeição contextual de campanhas, contas Meta por marca e 20 critérios ainda exigem implementação.

## Licenças
Preservar LICENSE upstream e avisos. Modificações do OpenChatCut mantêm AGPL; disponibilizar fonte correspondente a usuários em rede conforme licença. Meta Publisher MIT exige aviso. n8n tem Sustainable Use License, não licença OSI; verificar uso incorporado/serviço comercial com fornecedor antes de distribuição. Remotion tem licença própria e pode exigir licença comercial conforme organização/uso; FFmpeg depende do build e codecs (LGPL/GPL). Isso não é auditoria jurídica. Inventário de dependências e licenças declaradas no lockfile em DEPENDENCY_LICENSES.md; ausência não prova permissão.

## Referências oficiais consultadas
https://developers.facebook.com/docs/graph-api/changelog/ (v24 suportada até 2028-02-18; manter versão configurável)
https://developers.facebook.com/docs/marketing-api/reference/ad-campaign-group/
https://developers.facebook.com/docs/marketing-api/reference/ad-campaign/
https://developers.openai.com/api/docs/guides/structured-outputs

## Evolução: implantação em um único container

Por solicitação explícita do usuário, o modelo padrão passou de múltiplos serviços Docker a uma imagem com supervisor e processos internos. Decisões e limites atualizados em SINGLE_CONTAINER.md. Reutiliza o servidor de produção embedded-server.ts do OpenChatCut; não usa Vite no runtime. n8n npm 2.50.6 evita incompatibilidade de binários entre a imagem oficial 3.x e Debian; usa um banco novo, nunca downgrade do banco anterior.

Configuração de provedores centralizada no backend, com relay interno autenticado para n8n e atualização do keystore do editor. Importação/publicação e credenciais internas são automáticas. O setup do administrador ocorre no primeiro acesso, com criação atômica e senhas scrypt. Um único volume preserva bancos, chaves, mídias e versões.
