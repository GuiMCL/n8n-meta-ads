#!/usr/bin/env bash
set -Eeuo pipefail

# Aplicacao completa; install-n8n-vps.sh e o instalador legado apenas de n8n.
project_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
timeout="${STUDIO_INSTALL_TIMEOUT:-600}"
check_only=false
case "${1:-}" in
  --check) check_only=true ;;
  '') ;;
  *) printf 'Uso: bash install.sh [--check]\n' >&2; exit 1 ;;
esac
[[ "$timeout" =~ ^[0-9]+$ ]] && (( timeout >= 60 && timeout <= 3600 )) || {
  printf 'STUDIO_INSTALL_TIMEOUT deve estar entre 60 e 3600 segundos.\n' >&2; exit 1;
}
trap 'printf "\nInstalacao nao concluida. Os dados existentes foram preservados.\nDiagnostico: cd %q && docker compose logs --tail 80 studio\n" "$project_directory" >&2' ERR
[[ -f "$project_directory/docker-compose.yml" ]] || {
  printf 'Execute o instalador da pasta completa da aplicacao.\n' >&2; exit 1;
}
command -v docker >/dev/null 2>&1 || {
  printf 'Docker nao encontrado. Instale Docker Engine + Compose: https://docs.docker.com/engine/install/\n' >&2; exit 1;
}
cd -- "$project_directory"
compose=(docker compose --project-directory "$project_directory" -f "$project_directory/docker-compose.yml")
docker compose version
"${compose[@]}" config --quiet
docker_os="$(docker info --format '{{.OSType}}')"
[[ "$docker_os" == linux ]] || {
  printf 'Docker precisa estar iniciado com suporte a containers Linux.\n' >&2; exit 1;
}
if "$check_only"; then
  printf 'Verificacao concluida. Docker, Compose e configuracao disponiveis.\n'
  exit 0
fi
printf 'Instalando AI Marketing Studio. O primeiro build pode demorar.\n'
printf 'Banco, n8n, editor e painel serao iniciados. O volume e o .env existentes serao preservados.\n'
"${compose[@]}" up --build --detach --wait --wait-timeout "$timeout" studio
published_address="$("${compose[@]}" port studio 8080)"
[[ -n "$published_address" ]] || { printf 'Nao foi possivel consultar a porta da aplicacao.\n' >&2; exit 1; }
local_port="${published_address##*:}"
printf '\nInstalacao concluida e servico saudavel.\n'
printf 'Abra http://localhost:%s e crie seu administrador no primeiro acesso.\n' "$local_port"
printf 'Configure as chaves de IA e Meta em Integracoes.\n'
printf 'Em uma VPS, acesse por tunel SSH ou pelo seu proxy HTTPS.\n'
printf 'Para atualizar, execute este mesmo comando novamente.\n'
