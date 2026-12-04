# Aplicação em um único container

## Arquitetura implementada

O Compose principal contém apenas studio. A imagem executa PostgreSQL 15, n8n 2.50.6, servidor de produção original do OpenChatCut e gateway. Apenas 8080 é publicado; os demais listeners usam 127.0.0.1 dentro do container. Um supervisor Node inicia os processos em ordem, verifica prontidão, encerra dependentes se algum serviço falhar e trata SIGTERM; tini recolhe processos órfãos.

O n8n 3.x é distribuído somente como imagem Docker, com runtime/base próprios. O pacote npm 2.50.6 permanece no ramo que recebe correções de segurança, conforme registry e documentação oficiais consultados em 2026-12-02. A composição antiga com n8n 3.4.2 permanece em docker-compose.services.yml e Dockerfile.services, com volumes antigos intactos. Não fazer downgrade de um banco n8n 3.x para 2.x: a imagem única usa banco/volume novos.

## Inicialização

```bash
docker compose up -d --build
```

Não exige Node/npm nem clones no host. O Dockerfile baixa as fontes nos commits fixados, aplica o overlay, instala versões travadas em lockfiles, gera dist e prepara Chromium. Primeiro build faz downloads grandes e pode demorar. O volume studio_data guarda bancos, mídias, versões, configurações e chaves. Nunca usar down -v para atualizar.

Abra http://localhost:8088. No primeiro acesso, crie o administrador. Em Integrações, informe chave/modelos OpenAI e conta/token Meta. Sem credenciais externas, biblioteca e editor abrem, mas operações de IA e Meta exibem configuração pendente. Chaves vazias preservam as existentes; segredos nunca são devolvidos ao navegador.

## Automação já conectada

Na primeira inicialização, o bootstrap cria bancos/roles separados studio e n8n, migra tabelas, deixa o n8n aplicar suas migrations, importa três credenciais internas, importa o workflow derivado e publica a automação pelo CLI oficial. A publicação do workflow não cria anúncios nem dispara geração paga. Uma chamada autenticada ao webhook health confirma registro sem chamar provedores.

Nodes OpenAI/Meta usam um relay privado com lista de rotas permitidas e autenticação própria. O relay injeta as chaves da configuração única: o n8n não recebe chaves de provedores na entrada de execução e não precisa importar novas credenciais quando o administrador as altera. O n8n continua responsável por montar e orquestrar as operações.

Ramos históricos WAIA/fal não fazem parte do pacote automático e ficam desabilitados na cópia gerenciada. Os JSON originais e o derivado auditável permanecem intactos. Credenciais/workflows existentes fora do volume novo não são alterados.

## Persistência e manutenção

/data/postgres: bancos; /data/editor: mídia/projetos/versões; /data/n8n: estado n8n; /data/config: segredos internos, administrador e integrações. O backup precisa cobrir o volume inteiro, especialmente system.json e N8N encryption key. Não substituir o arquivo de segredos de um banco existente.

```bash
docker compose logs -f studio
docker compose ps
docker compose restart studio
```

O healthcheck testa banco e serviços HTTP internos. Alterar STUDIO_PORT exige ajustar STUDIO_ORIGIN para o endereço exato usado no navegador. Para acesso remoto, usar HTTPS e concluir setup antes de expor a aplicação.

## Limites

Empacotamento único não cria isolamento multiempresa nem implementa automaticamente publicação de vídeos. Esses requisitos continuam no status geral. A ativação de campanhas segue dependendo de configuração e autorização humana individual. Não foram autorizados gastos durante os testes.

## Fontes de runtime verificadas

https://docs.n8n.io/hosting/installation/npm/
https://docs.n8n.io/hosting/cli-commands/
https://registry.npmjs.org/n8n/2.50.6

## Scripts nativos no build

O npm 11.19 incluído na imagem bloqueia scripts de dependências por padrão. O Dockerfile aprova e recompila somente isolated-vm/sqlite3 necessários ao n8n, verificando o carregamento dos addons. FFmpeg/FFprobe usam os binários Debian instalados no container. Não há aprovação global de scripts de terceiros.
