#!/usr/bin/env bash
set -Eeuo pipefail

# Instala o n8n com Docker Compose, Caddy/HTTPS e PostgreSQL externo.
# Uso:
#   chmod +x install-n8n-vps.sh
#   sudo ./install-n8n-vps.sh
#
# O script não altera containers existentes. Por padrão, cria um PostgreSQL
# dedicado, em outro container e volume, exclusivo para o n8n.

APP_DIR="${APP_DIR:-/opt/n8n}"
N8N_DOMAIN="${N8N_DOMAIN:-n8n.revizeautocenter.shop}"
N8N_DIRECT_PORT="${N8N_DIRECT_PORT:-5680}"
N8N_DIRECT_BIND="${N8N_DIRECT_BIND:-127.0.0.1}"
POSTGRES_HOST="${POSTGRES_HOST:-postgres}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_DB="${POSTGRES_DB:-n8n}"
POSTGRES_USER="${POSTGRES_USER:-n8n}"
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-}"
POSTGRES_SSL="${POSTGRES_SSL:-false}"
USE_CADDY="${USE_CADDY:-auto}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-}"
ADS_WEBHOOK_SECRET="${ADS_WEBHOOK_SECRET:-}"
WAIA_WEBHOOK_SECRET="${WAIA_WEBHOOK_SECRET:-}"
OPENAI_API_KEY="${OPENAI_API_KEY:-}"
META_ACCESS_TOKEN="${META_ACCESS_TOKEN:-}"
META_AD_ACCOUNT_ID="${META_AD_ACCOUNT_ID:-}"
META_PAGE_ID="${META_PAGE_ID:-}"
META_INSTAGRAM_ACTOR_ID="${META_INSTAGRAM_ACTOR_ID:-}"
META_GRAPH_VERSION="${META_GRAPH_VERSION:-v24.0}"
WAIA_API_URL="${WAIA_API_URL:-https://api.waiaconnect.com}"
WAIA_API_KEY="${WAIA_API_KEY:-}"
WAIA_CONNECTION_ID="${WAIA_CONNECTION_ID:-}"

die() { echo "ERRO: $*" >&2; exit 1; }
need_root() { [[ "${EUID}" -eq 0 ]] || die "execute com sudo"; }
command_exists() { command -v "$1" >/dev/null 2>&1; }

install_docker() {
  if command_exists docker && docker compose version >/dev/null 2>&1; then
    if ! command_exists openssl; then
      apt-get update
      apt-get install -y openssl
    fi
    return
  fi
  echo "Instalando Docker e Docker Compose..."
  if ! command_exists curl || ! command_exists openssl; then
    apt-get update
    apt-get install -y ca-certificates curl openssl
  fi
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
  docker compose version >/dev/null 2>&1 || die "Docker Compose não está disponível"
}

random_hex() { openssl rand -hex 32; }

write_files() {
  mkdir -p "${APP_DIR}/caddy_data" "${APP_DIR}/caddy_config"
  chmod 700 "${APP_DIR}"

  local encryption_key
  encryption_key="$(random_hex)"
  if [[ -f "${APP_DIR}/.env" ]]; then
    # Preserve a chave e a senha existentes em reinstalações.
    encryption_key="$(sed -n 's/^N8N_ENCRYPTION_KEY=//p' "${APP_DIR}/.env" | head -n1)"
    [[ -n "${encryption_key}" ]] || encryption_key="$(random_hex)"
    local old_password
    old_password="$(sed -n 's/^POSTGRES_PASSWORD=//p' "${APP_DIR}/.env" | head -n1)"
    [[ -n "${old_password}" ]] && POSTGRES_PASSWORD="${old_password}"
  fi
  if [[ -z "${POSTGRES_PASSWORD}" ]]; then
    read -r -s -p "Senha do usuário PostgreSQL do n8n: " POSTGRES_PASSWORD
    echo
  fi
  [[ -n "${POSTGRES_PASSWORD}" ]] || die "POSTGRES_PASSWORD não pode ficar vazio"

  cat > "${APP_DIR}/.env" <<EOF
N8N_DOMAIN=${N8N_DOMAIN}
N8N_DIRECT_PORT=${N8N_DIRECT_PORT}
N8N_DIRECT_BIND=${N8N_DIRECT_BIND}
POSTGRES_HOST=${POSTGRES_HOST}
POSTGRES_PORT=${POSTGRES_PORT}
POSTGRES_DB=${POSTGRES_DB}
POSTGRES_USER=${POSTGRES_USER}
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
POSTGRES_SSL=${POSTGRES_SSL}
N8N_ENCRYPTION_KEY=${encryption_key}
GENERIC_TIMEZONE=America/Sao_Paulo
N8N_BLOCK_ENV_ACCESS_IN_NODE=false
ADS_WEBHOOK_SECRET=${ADS_WEBHOOK_SECRET}
WAIA_WEBHOOK_SECRET=${WAIA_WEBHOOK_SECRET}
OPENAI_API_KEY=${OPENAI_API_KEY}
META_ACCESS_TOKEN=${META_ACCESS_TOKEN}
META_AD_ACCOUNT_ID=${META_AD_ACCOUNT_ID}
META_PAGE_ID=${META_PAGE_ID}
META_INSTAGRAM_ACTOR_ID=${META_INSTAGRAM_ACTOR_ID}
META_GRAPH_VERSION=${META_GRAPH_VERSION}
WAIA_API_URL=${WAIA_API_URL}
WAIA_API_KEY=${WAIA_API_KEY}
WAIA_CONNECTION_ID=${WAIA_CONNECTION_ID}
EOF
  chmod 600 "${APP_DIR}/.env"

  cat > "${APP_DIR}/compose.yml" <<'EOF'
services:
  postgres:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      - POSTGRES_DB=${POSTGRES_DB}
      - POSTGRES_USER=${POSTGRES_USER}
      - POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}"]
      interval: 5s
      timeout: 5s
      retries: 20

  n8n:
    image: docker.n8n.io/n8nio/n8n:latest
    restart: unless-stopped
    ports:
      - "${N8N_DIRECT_BIND}:${N8N_DIRECT_PORT}:5678"
    environment:
      - DB_TYPE=postgresdb
      - DB_POSTGRESDB_HOST=${POSTGRES_HOST}
      - DB_POSTGRESDB_PORT=${POSTGRES_PORT}
      - DB_POSTGRESDB_DATABASE=${POSTGRES_DB}
      - DB_POSTGRESDB_USER=${POSTGRES_USER}
      - DB_POSTGRESDB_PASSWORD=${POSTGRES_PASSWORD}
      - DB_POSTGRESDB_SSL_ENABLED=${POSTGRES_SSL}
      - N8N_ENCRYPTION_KEY=${N8N_ENCRYPTION_KEY}
      - N8N_HOST=${N8N_DOMAIN}
      - N8N_PROTOCOL=https
      - N8N_EDITOR_BASE_URL=https://${N8N_DOMAIN}/
      - WEBHOOK_URL=https://${N8N_DOMAIN}/
      - N8N_SECURE_COOKIE=true
      - N8N_PAYLOAD_SIZE_MAX=128
      - N8N_FORMDATA_FILE_SIZE_MAX=100
      - GENERIC_TIMEZONE=${GENERIC_TIMEZONE}
      - TZ=${GENERIC_TIMEZONE}
      - N8N_BLOCK_ENV_ACCESS_IN_NODE=${N8N_BLOCK_ENV_ACCESS_IN_NODE}
      - ADS_WEBHOOK_SECRET=${ADS_WEBHOOK_SECRET}
      - WAIA_WEBHOOK_SECRET=${WAIA_WEBHOOK_SECRET}
      - OPENAI_API_KEY=${OPENAI_API_KEY}
      - META_ACCESS_TOKEN=${META_ACCESS_TOKEN}
      - META_AD_ACCOUNT_ID=${META_AD_ACCOUNT_ID}
      - META_PAGE_ID=${META_PAGE_ID}
      - META_INSTAGRAM_ACTOR_ID=${META_INSTAGRAM_ACTOR_ID}
      - META_GRAPH_VERSION=${META_GRAPH_VERSION}
      - WAIA_API_URL=${WAIA_API_URL}
      - WAIA_API_KEY=${WAIA_API_KEY}
      - WAIA_CONNECTION_ID=${WAIA_CONNECTION_ID}
    volumes:
      - n8n_data:/home/node/.n8n
    depends_on:
      postgres:
        condition: service_healthy

  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    environment:
      - N8N_DOMAIN=${N8N_DOMAIN}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      - n8n

volumes:
  postgres_data:
  n8n_data:
  caddy_data:
  caddy_config:
EOF

  cat > "${APP_DIR}/Caddyfile" <<'EOF'
{$N8N_DOMAIN} {
  encode gzip
  reverse_proxy n8n:5678
}
EOF

write_ads_schema() {
  local script_dir
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  if [[ -f "${script_dir}/ai_ads_schema.sql" ]]; then
    cp "${script_dir}/ai_ads_schema.sql" "${APP_DIR}/ai_ads_schema.sql"
  else
    cat > "${APP_DIR}/ai_ads_schema.sql" <<'SQL'
CREATE TABLE IF NOT EXISTS ai_ads (
 id TEXT PRIMARY KEY,
 nome TEXT NOT NULL,
 briefing JSONB NOT NULL,
 copy JSONB NOT NULL,
 image_b64 TEXT,
 video_request_id TEXT,
 video_status TEXT DEFAULT 'NOT_STARTED',
 video_url TEXT,
 status TEXT NOT NULL DEFAULT 'DRAFT',
 meta_campaign_id TEXT,
 meta_adset_id TEXT,
 meta_ad_id TEXT,
 latest_insights JSONB,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ai_ads_active_idx ON ai_ads(status);
CREATE INDEX IF NOT EXISTS ai_ads_video_idx ON ai_ads(video_status);
SQL
  fi
}

apply_ads_schema() {
  echo "Criando/validando a tabela ai_ads..."
  docker compose --env-file .env -f compose.yml exec -T postgres \
    psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" \
    < "${APP_DIR}/ai_ads_schema.sql"
}
check_ports() {
  [[ "${USE_CADDY}" == "1" ]] || return 0
  command_exists ss || return 0
  if ss -ltn | awk '{print $4}' | grep -Eq "(:80|:443)$"; then
    echo "Aviso: a porta 80 ou 443 já está ocupada. Caddy não poderá iniciar até liberar o serviço existente."
  fi
}

configure_nginx() {
  command_exists nginx || die "Nginx não foi encontrado"
  if [[ -z "${CERTBOT_EMAIL}" ]]; then
    read -r -p "E-mail para o certificado HTTPS do n8n: " CERTBOT_EMAIL
  fi
  [[ -n "${CERTBOT_EMAIL}" ]] || die "informe um e-mail para o Let's Encrypt"

  local nginx_site="/etc/nginx/sites-available/${N8N_DOMAIN}"
  local nginx_enabled="/etc/nginx/sites-enabled/${N8N_DOMAIN}"
  cat > "${nginx_site}" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${N8N_DOMAIN};
    client_max_body_size 128m;

    location / {
        proxy_pass http://127.0.0.1:${N8N_DIRECT_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600;
    }
}
EOF
  ln -sfn "${nginx_site}" "${nginx_enabled}"
  nginx -t
  systemctl reload nginx

  if ! command_exists certbot; then
    apt-get update
    apt-get install -y certbot python3-certbot-nginx
  fi
  certbot --nginx --non-interactive --agree-tos --redirect \
    -m "${CERTBOT_EMAIL}" -d "${N8N_DOMAIN}"
}

main() {
  need_root
  command_exists apt-get || die "este script pressupõe Debian/Ubuntu"
  if [[ "${USE_CADDY}" == "auto" ]]; then
    if command_exists nginx; then
      USE_CADDY=0
    else
      USE_CADDY=1
    fi
  fi
  install_docker
  check_ports
  write_files
  write_ads_schema
  if [[ "${USE_CADDY}" == "0" ]]; then
    configure_nginx
  fi

  if [[ "${USE_CADDY}" == "1" ]]; then
    echo "Subindo n8n e Caddy..."
  else
    echo "Subindo n8n atrás do Nginx existente..."
  fi
  cd "${APP_DIR}"
  docker compose --env-file .env -f compose.yml pull postgres n8n
  if [[ "${USE_CADDY}" == "1" ]]; then
    docker compose --env-file .env -f compose.yml up -d
  else
    docker compose --env-file .env -f compose.yml up -d n8n
  fi
  apply_ads_schema

  echo
  echo "Instalação concluída."
  echo "URL: https://${N8N_DOMAIN}"
  echo "Porta interna: ${N8N_DIRECT_BIND}:${N8N_DIRECT_PORT}"
  echo "Logs: cd ${APP_DIR} && docker compose logs -f n8n"
  echo "Arquivo de configuração: ${APP_DIR}/.env"
  echo "Credencial PostgreSQL no n8n: host=postgres, porta=5432, banco=${POSTGRES_DB}, usuário=${POSTGRES_USER}, SSL=false"
  echo "A senha não é exibida; consulte com: sudo grep '^POSTGRES_PASSWORD=' ${APP_DIR}/.env"
  echo
  echo "Antes de acessar, crie o DNS A ${N8N_DOMAIN} apontando para o IP desta VPS."
}

main "$@"
