# AI Marketing Studio

Uma aplicação, uma imagem e um container: painel, editor OpenChatCut, backend, PostgreSQL e n8n integrados.

## Iniciar

Com Docker instalado, execute **um comando na pasta do projeto**. No Windows (PowerShell):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

No Linux/macOS:

```bash
bash install.sh
```

O instalador valida Docker/Compose e a configuração, constrói a imagem, inicia banco, n8n, editor e painel e só informa sucesso quando o container estiver saudável. No Windows, tenta iniciar o Docker Desktop se estiver parado. Docker com suporte a containers Linux e Compose é o único pré-requisito; [instalação oficial](https://docs.docker.com/get-started/get-docker/).

O comando pode ser repetido para atualizar o código local, preservando `.env` e o volume de dados. Não baixa atualizações do Git automaticamente. Para apenas verificar o ambiente: `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -Check` ou `bash install.sh --check`.

Alternativamente, use o Compose diretamente:

```bash
docker compose up -d --build
```

Abra **http://localhost:8088**. No primeiro acesso, crie seu administrador. Depois abra **Integrações** para configurar a OpenAI e a Meta. Não é necessário instalar Node/npm no host, clonar projetos manualmente, criar bancos ou acessar o painel do n8n. O primeiro build baixa dependências, modelos e Chromium e pode demorar.

O .env é opcional. Para personalizar a porta/origem, copie .env.example; STUDIO_ORIGIN deve corresponder ao endereço usado no navegador.

Se o build ficar muito tempo na compilação do editor, execute `docker compose --progress plain build studio` para ver o log completo. A imagem verifica os dois projetos TypeScript em processos sucessivos, com diagnóstico de tempo e memória, e depois executa o Vite. Isso reduz o pico de memória em relação a `tsc -b`. O `mem_limit` do Compose limita o container em execução; ele não reserva memória para construir a imagem. Em Linux, confira `free -h` e `vmstat 1` durante o build: memória disponível baixa e atividade contínua nas colunas `si`/`so` indicam pressão de memória com uso de swap. Nesse caso, libere RAM ou construa a imagem em uma máquina com mais memória.

Em VPS, a porta permanece privada em `127.0.0.1`. Use um proxy HTTPS existente ou um túnel `ssh -L 8088:127.0.0.1:8088 usuario@servidor` para abrir o endereço local. O instalador não modifica Nginx, firewall ou outros containers. `install-n8n-vps.sh` é o instalador legado apenas do n8n; para a aplicação completa, use `install.sh`.

Para acesso direto pelo IP da VPS, configure `STUDIO_BIND_ADDRESS=0.0.0.0`, `STUDIO_PORT=8088` e `STUDIO_ORIGIN=http://SEU_IP:8088` no `.env`. Aplique com `docker compose up -d studio` e abra `http://SEU_IP:8088`, incluindo a porta. O firewall da VPS e do provedor deve permitir TCP 8088. Para uso contínuo, prefira um domínio com proxy HTTPS e mantenha o bind em `127.0.0.1`.

O editor requer um contexto seguro: acesso remoto por IP com HTTP não habilita Web Crypto e WebCodecs. Para publicar esta instalação em **https://ads.revizeautocenter.shop**, crie o registro DNS A `ads` apontando para `207.58.153.194` e permita TCP 80/443. Se houver um registro AAAA, ele também precisa alcançar esta VPS. Na pasta do projeto na VPS Debian/Ubuntu, com a aplicação já iniciada, execute:

```bash
sudo bash install-studio-nginx.sh
```

O script instala Nginx/Certbot, configura o proxy com suporte a uploads e conexões persistentes, emite o certificado Let's Encrypt, redireciona HTTP para HTTPS e habilita renovação automática. Atualiza `STUDIO_ORIGIN=https://ads.revizeautocenter.shop` e o bind para `127.0.0.1`, recriando apenas o serviço Studio sem rebuild e preservando o volume. Faz backup do `.env` e do site anterior em `/var/backups/studio-nginx.*`. Pode receber o e-mail de avisos por `sudo CERTBOT_EMAIL=seu@email.com bash install-studio-nginx.sh`; sem essa opção, registra o certificado sem e-mail. Depois abra o domínio HTTPS e entre novamente. Não use esse script caso as portas 80/443 pertençam a outro proxy em container; nesse caso configure o domínio no proxy existente.

## O que inicia automaticamente

- PostgreSQL privado, bancos e usuários separados para aplicação/n8n.
- Migrations e armazenamento persistente de mídias, projetos e versões.
- n8n com credenciais internas, workflow importado e automação publicada.
- Servidor de produção original do OpenChatCut, com o painel integrado.
- Gateway com primeiro acesso, autenticação, auditoria e configuração central.

Somente a porta 8088 do host é publicada, por padrão em loopback. Editor, banco e n8n ficam internos. A habilitação do workflow não cria anúncios nem dispara chamadas pagas.

## Configurar provedores

Em Integrações, salve sua chave OpenAI e os modelos disponíveis na sua conta para texto/visão, imagem, transcrição e narração. A mesma configuração vale para editor e automações; não precisa editar credenciais no n8n ou reiniciar para atualizar os provedores. Chaves vazias preservam a configuração anterior.

Para Meta, informe token, ID da conta de anúncios sem act_, ID da página e ID do Instagram profissional. A aplicação diferencia chave presente de conexão efetivamente validada. Nenhuma chamada paga ou publicação real é executada durante testes automáticos.

A criação na Meta e ativação vêm desabilitadas. Você pode habilitar essas permissões no painel, mas cada campanha continua exigindo aprovação individual. Criação usa PAUSED; ativação é uma ação separada que pode gerar gastos.

## Uso

Cadastre uma marca, crie um projeto no formato desejado e abra o editor real para importar arquivos, editar pela timeline/chat, revisar versões e renderizar. Campanhas reaproveitam o workflow existente para propostas de texto/imagem editáveis, revisão e publicação controlada.

O empacotamento único não encerra todas as funcionalidades do produto: vídeo renderizado até campanha de vídeo, isolamento multiempresa/RBAC, Brand Kit completo, previews oficiais e relatórios completos continuam pendentes. Veja o [estado de implementação](docs/IMPLEMENTATION_STATUS.md).

## Dados e manutenção

No chat do editor, abra **Criar anúncio para Instagram** para informar produto, público, objetivo, duração, estilo, oferta confirmada e chamada para ação. O padrão é **Reels dinâmico**, com gancho imediato, cortes motivados, B-roll, design e legendas durante a fala. Também há UGC natural, produto em ação e problema → solução. O botão adiciona um briefing editável à mensagem; revise e envie para iniciar a edição. O texto que já estiver na mensagem é preservado.

Em **Origem do material**, o modo automático orienta o agente a usar primeiro os assets do projeto e a biblioteca de design, depois buscar/importar B-roll com uso comercial verificado e, por último, gerar com IA somente o que faltar. Também é possível limitar a edição aos próprios arquivos/biblioteca, permitir bancos públicos sem geração paga, ou usar os próprios assets com IA sem baixar stock. A busca depende das credenciais dos bancos configurados; uma URL pública não comprova licença comercial. A configuração OpenAI de texto/imagem das campanhas, por si só, não configura um provedor de vídeo. Chamadas pagas seguem o modo de aprovação ativo.

O briefing solicita a edição inteira sem pausas entre etapas reversíveis: seleção e corte dos melhores trechos, reenquadramento vertical, design da marca distribuído nas cenas, transcrição da fala final, legendas sincronizadas do primeiro ao último trecho falado, áudio e revisão de frames reais. As legendas podem ser dinâmicas com destaque de palavras ou limpas; não são uma cartela no final. A entrega padrão solicita **MP4 + timeline editável**, incluindo acompanhamento da renderização até o arquivo final. Escolha **Timeline para revisar antes de exportar** para não autorizar renderização. Essas opções orientam o agente usando as ferramentas existentes; execução e resultado dependem dos materiais, provedores e ferramentas disponíveis. O agente deve informar bloqueios e verificações que não conseguiu executar. Não há garantia de viralização nem publicação automática de campanhas.

Para um n8n externo, importe e publique também `workflows/studio-result-status.json` nessa instância. No nó **Ler proposta existente**, use a mesma credencial PostgreSQL do nó **Salvar rascunho** do workflow de anúncios. O workflow de consulta usa o mesmo segredo dos webhooks de anúncios e expõe `POST /webhook/studio/ai-ads/status`. O Studio consulta esse endereço no host do webhook de briefing configurado, importa a proposta existente e libera a revisão sem gerar outro anúncio. Os bancos dos dois containers podem permanecer separados. Se trocar o segredo, atualize também o nó **Configurar autenticação** do workflow de consulta.

O volume studio_data persiste bancos, mídias, projetos, versões, administrador e segredos internos. Faça backup do volume inteiro; perder config/system.json ou trocar a encryption key impede recuperar credenciais existentes. Não use docker compose down -v para atualizar.

```bash
docker compose logs -f studio
docker compose ps
docker compose restart studio
docker compose down
# Para atualizar, preservando o volume:
docker compose up -d --build
```

A composição anterior, com serviços separados, foi preservada em docker-compose.services.yml e Dockerfile.services. Os volumes antigos não são apagados nem migrados automaticamente. Nunca conecte n8n 2.x a um banco migrado por 3.x.

O workflow de execução `workflows/studio-ads.json` é versionado e validado durante o build. Se uma imagem antiga registrar `ENOENT` nesse caminho, atualize os arquivos do projeto e reconstrua com `docker compose up -d --build`; preserve o volume existente. O script histórico `scripts/build-workflow.mjs --legacy-output` gera apenas um arquivo de comparação e não substitui o workflow atual.

Os nós Code JavaScript usam um processo externo supervisionado, com usuário próprio e ambiente sem as credenciais da aplicação. O broker fica em loopback e o token é gerado em cada inicialização. O teste de prontidão executa um nó Code e consulta o banco. Esta imagem não fornece runner Python; workflows com Python exigem um runner separado. Os timeouts de tarefas (300 segundos) e limites de descompressão (2 GiB e 5000 entradas) estão explícitos. Pacotes comunitários não verificados ficam desabilitados por padrão; para habilitá-los, defina `N8N_UNVERIFIED_PACKAGES_ENABLED=true`.

## Desenvolvimento e testes

```bash
npm install
npm run prepare:vendor
npm test
npm run check
npm run build:editor
```

No Windows, use npm.cmd quando o PowerShell bloquear npm.ps1. O código customizado está em integrations/openchatcut e é aplicado aos commits de upstream.lock.json. Alterações locais divergentes em vendor são recusadas para evitar sobrescrita.

## Arquitetura e licenças

[Container único](docs/SINGLE_CONTAINER.md), [diagnóstico](docs/PROJECT_ANALYSIS.md), [workflows](docs/N8N_WORKFLOW_ANALYSIS.md), [licenças](docs/DEPENDENCY_LICENSES.md), [runtime n8n](docs/N8N_RUNTIME_LICENSES.md) e [avisos de terceiros](THIRD_PARTY_NOTICES.md).

A imagem usa n8n 2.50.6, ramo npm que recebe correções de segurança; n8n 3.x é distribuído apenas como Docker. O editor é AGPL-3.0-or-later; a fonte correspondente deve permanecer disponível. Meta Publisher é MIT; n8n/Remotion/FFmpeg possuem condições próprias para o uso pretendido.
