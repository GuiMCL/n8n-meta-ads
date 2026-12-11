#!/usr/bin/env bash
set -Eeuo pipefail

# Execute na VPS, na pasta da aplicacao: sudo bash install-studio-nginx.sh
project_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
domain=ads.revizeautocenter.shop
die() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
[[ "$EUID" -eq 0 ]] || die 'Execute com sudo.'
command -v apt-get >/dev/null || die 'Este instalador requer Debian/Ubuntu.'
command -v docker >/dev/null || die 'Instale e inicie a aplicacao com install.sh primeiro.'
cd -- "$project_directory"
compose=(docker compose --project-directory "$project_directory" -f "$project_directory/docker-compose.yml")
"${compose[@]}" config --quiet
published_address="$("${compose[@]}" port studio 8080)"
port="${published_address##*:}"
[[ "$port" =~ ^[0-9]+$ ]] || die 'Container studio sem porta publicada. Inicie a aplicacao primeiro.'
getent ahostsv4 "$domain" >/dev/null || die "Crie primeiro o DNS A $domain apontando para 207.58.153.194."
if ! command -v nginx >/dev/null && command -v ss >/dev/null; then
  if ss -ltnH | awk '{print $4}' | grep -Eq ':(80|443)$'; then
    die 'Portas 80/443 ocupadas por outro servico. Configure o dominio no proxy existente.'
  fi
fi
"${compose[@]}" exec -T studio node /app/docker/healthcheck.mjs

# Nao substitui outros sites do Nginx ou modifica o firewall.
apt-get update
apt-get install -y nginx certbot python3-certbot-nginx curl
printf 'O DNS A de %s deve apontar para 207.58.153.194, com TCP 80 e 443 acessiveis.\n' "$domain"
site="/etc/nginx/sites-available/$domain"
enabled="/etc/nginx/sites-enabled/$domain"
backup_directory="$(mktemp -d /var/backups/studio-nginx.XXXXXX)"
if [[ -e "$site" ]]; then cp -a -- "$site" "$backup_directory/site"; fi
if [[ -e .env ]]; then cp -a -- .env "$backup_directory/studio.env"; fi
printf 'Backup: %s\n' "$backup_directory"
cat > "$site" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    client_max_body_size 1024m;

    location / {
        proxy_pass http://127.0.0.1:$port;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_buffering off;
    }
}
EOF
ln -sfn -- "$site" "$enabled"
if ! nginx -t; then
  if [[ -e "$backup_directory/site" ]]; then
    cp -a -- "$backup_directory/site" "$site"
  else
    rm -- "$enabled" "$site"
  fi
  die 'Configuracao rejeitada; site anterior restaurado.'
fi
systemctl enable --now nginx
systemctl reload nginx
email_args=(--register-unsafely-without-email)
if [[ -n "${CERTBOT_EMAIL:-}" ]]; then email_args=(--email "$CERTBOT_EMAIL"); fi
certbot --nginx --non-interactive --agree-tos --redirect --keep-until-expiring \
  "${email_args[@]}" -d "$domain"
nginx -t

# Preserva demais configuracoes e o volume existente, inclusive segredos.
umask 077
temporary_env="$(mktemp "$project_directory/.env.XXXXXX")"
if [[ -f .env ]]; then
  awk '!/^(STUDIO_ORIGIN|STUDIO_BIND_ADDRESS)=/' .env > "$temporary_env"
fi
printf '\nSTUDIO_ORIGIN=https://%s\nSTUDIO_BIND_ADDRESS=127.0.0.1\n' "$domain" >> "$temporary_env"
mv -- "$temporary_env" .env
"${compose[@]}" up -d --no-build --wait --wait-timeout 180 studio
systemctl enable --now certbot.timer
curl --fail --silent --show-error --resolve "$domain:443:127.0.0.1" "https://$domain/healthz" >/dev/null
printf '\nHTTPS configurado: https://%s\nAbra este endereco e entre novamente no painel.\n' "$domain"
