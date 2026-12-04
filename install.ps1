[CmdletBinding()]
param([ValidateRange(60, 3600)][int]$Timeout = 600, [switch]$Check)

$ErrorActionPreference = 'Stop'
$projectDirectory = $PSScriptRoot
$composeFile = Join-Path $projectDirectory 'docker-compose.yml'

function Invoke-StudioDocker {
    param([string[]]$DockerArguments)
    & docker @DockerArguments
    if ($LASTEXITCODE -ne 0) { throw "Docker falhou (codigo $LASTEXITCODE). Os dados existentes foram preservados." }
}
function Test-StudioDocker {
    $ErrorActionPreference = 'Continue'
    & docker info --format '{{.OSType}}' 2>$null | Out-Null
    return $LASTEXITCODE -eq 0
}

try {
    if (-not (Test-Path -LiteralPath $composeFile)) { throw 'Execute o instalador da pasta completa da aplicacao, com docker-compose.yml.' }
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Instale Docker Desktop: https://docs.docker.com/desktop/setup/install/windows-install/ e execute novamente.'
    }
    Push-Location -LiteralPath $projectDirectory
    try {
        Invoke-StudioDocker -DockerArguments @('compose', 'version')
        $composeArguments = @('compose', '--project-directory', $projectDirectory, '-f', $composeFile)
        Invoke-StudioDocker -DockerArguments ($composeArguments + @('config', '--quiet'))
        $dockerReady = Test-StudioDocker
        if (-not $dockerReady -and -not $Check) {
            $desktopExecutable = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
            if (-not (Test-Path -LiteralPath $desktopExecutable)) { throw 'Inicie o servico Docker e execute novamente.' }
            Write-Host 'Iniciando Docker Desktop...'
            Start-Process -FilePath $desktopExecutable -WindowStyle Hidden
            $deadline = [DateTime]::UtcNow.AddSeconds(180)
            do {
                Start-Sleep -Seconds 3
                $dockerReady = Test-StudioDocker
            } until ($dockerReady -or [DateTime]::UtcNow -ge $deadline)
        }
        if (-not $dockerReady) { throw 'Docker indisponivel. Abra Docker Desktop, aguarde iniciar e tente novamente.' }
        $dockerOperatingSystem = & docker info --format '{{.OSType}}'
        if ($LASTEXITCODE -ne 0 -or "$dockerOperatingSystem".Trim() -ne 'linux') { throw 'Selecione Linux containers no Docker Desktop e tente novamente.' }
        if ($Check) {
            Write-Host 'Verificacao concluida. Docker, Compose e configuracao disponiveis.'
        } else {
            Write-Host 'Instalando AI Marketing Studio. O primeiro build pode demorar.'
            Write-Host 'Banco, n8n, editor e painel serao iniciados. O volume e o .env existentes serao preservados.'
            Invoke-StudioDocker -DockerArguments ($composeArguments + @('up', '--build', '--detach', '--wait', '--wait-timeout', "$Timeout", 'studio'))
            $publishedAddress = & docker @composeArguments port studio 8080
            if ($LASTEXITCODE -ne 0 -or -not $publishedAddress) { throw 'Aplicacao iniciada, mas nao foi possivel consultar a porta. Execute docker compose ps.' }
            $localPort = ("$publishedAddress".Trim() -split ':')[-1]
            Write-Host "`nInstalacao concluida e servico saudavel."
            Write-Host "Abra http://localhost:$localPort e crie seu administrador no primeiro acesso."
            Write-Host 'Configure as chaves de IA e Meta em Integracoes.'
            Write-Host 'Para atualizar, execute este mesmo comando novamente.'
        }
    } finally { Pop-Location }
} catch {
    Write-Host "`nInstalacao nao concluida: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'Diagnostico: docker compose logs --tail 80 studio (na pasta da aplicacao).'
    exit 1
}
