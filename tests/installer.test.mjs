import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const windows = process.platform === 'win32';
const mockDocker = `
function global:docker {
  $global:LASTEXITCODE = 0
  $callArguments = @($args)
  Add-Content -LiteralPath $env:STUDIO_TEST_LOG -Value (ConvertTo-Json -InputObject $callArguments -Compress)
  if ($callArguments[0] -eq 'info') {
    if ($env:STUDIO_TEST_FAILURE -eq 'daemon') { $global:LASTEXITCODE = 1; return }
    Write-Output 'linux'; return
  }
  if ($callArguments -contains 'config' -and $env:STUDIO_TEST_FAILURE -eq 'config') { $global:LASTEXITCODE = 1; return }
  if ($callArguments -contains 'up' -and $env:STUDIO_TEST_FAILURE -eq 'up') { $global:LASTEXITCODE = 1; return }
  if ($callArguments -contains 'port') { Write-Output '127.0.0.1:9088' }
}
& $env:STUDIO_TEST_INSTALLER @installerArguments
`;

async function runInstaller({ check = false, failure = '' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'studio installer '));
  try {
    const installer = join(dir, 'install.ps1');
    const log = join(dir, 'calls.jsonl');
    await copyFile(new URL('../install.ps1', import.meta.url), installer);
    await writeFile(join(dir, 'docker-compose.yml'), 'services: {}\n');
    await writeFile(join(dir, '.env'), 'EXISTING_SETTING=preserve-me\n');
    const script = `$installerArguments = @{${check ? 'Check = $true' : ''}}\n${mockDocker}`;
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      encoding: 'utf8', timeout: 20000,
      env: { ...process.env, STUDIO_TEST_LOG: log, STUDIO_TEST_INSTALLER: installer, STUDIO_TEST_FAILURE: failure },
    });
    if (result.error) throw result.error;
    const calls = (await readFile(log, 'utf8')).trim().split(/\r?\n/).map(line => JSON.parse(line.replace(/^\uFEFF/, '')));
    assert.equal(await readFile(join(dir, '.env'), 'utf8'), 'EXISTING_SETTING=preserve-me\n');
    return { result, calls, installer };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

test('Windows installer builds and waits for health using its own directory, preserving configuration', { skip: !windows }, async () => {
  const { result, calls, installer } = await runInstaller();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const up = calls.find(call => call.includes('up'));
  assert.ok(up.includes('--build'));
  assert.ok(up.includes('--wait'));
  assert.ok(up.includes('--detach'));
  assert.ok(up.includes(installer.replace(/install\.ps1$/, 'docker-compose.yml')));
  assert.match(result.stdout, /http:\/\/localhost:9088/);
  assert.ok(calls.every(call => !call.includes('down') && !call.includes('rm')));
});

test('Windows check mode performs no build or startup', { skip: !windows }, async () => {
  const { result, calls } = await runInstaller({ check: true });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(!calls.some(call => call.includes('up')));
});

for (const failure of ['config', 'up', 'daemon']) {
  test(`Windows installer reports ${failure} failure without claiming success`, { skip: !windows }, async () => {
    const { result, calls } = await runInstaller({ check: failure === 'daemon', failure });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.ok(!result.stdout.includes('Instalacao concluida e servico saudavel'));
    if (failure !== 'up') assert.ok(!calls.some(call => call.includes('up')));
  });
}

const bash = windows ? join(process.env.ProgramFiles || 'C:/Program Files', 'Git/bin/bash.exe') : '/bin/bash';
for (const failure of ['', 'up']) {
  test(`Bash installer ${failure ? 'stops on startup failure' : 'builds and waits for health'} with paths containing spaces`, { skip: !existsSync(bash) }, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'studio bash installer '));
    try {
      const installer = join(dir, 'install.sh');
      const log = join(dir, 'calls.log');
      await copyFile(new URL('../install.sh', import.meta.url), installer);
      await writeFile(join(dir, 'docker-compose.yml'), 'services: {}\n');
      await writeFile(join(dir, '.env'), 'EXISTING_SETTING=preserve-me\n');
      await writeFile(join(dir, 'docker'), `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$STUDIO_TEST_LOG"
case " $* " in
  *' info '*) printf 'linux\\n' ;;
  *' up '*) [[ "$STUDIO_TEST_FAILURE" != up ]] || exit 1 ;;
  *' port '*) printf '127.0.0.1:9088\\n' ;;
esac
`, { mode: 0o755 });
      const result = spawnSync(bash, ['--noprofile', '--norc', '-c', 'export PATH="$(cd "$STUDIO_TEST_BIN" && pwd):$PATH"; exec bash "$STUDIO_TEST_INSTALLER"'], {
        encoding: 'utf8', timeout: 20000,
        env: { ...process.env, STUDIO_TEST_BIN: dir.replaceAll('\\', '/'), STUDIO_TEST_INSTALLER: installer.replaceAll('\\', '/'), STUDIO_TEST_LOG: log.replaceAll('\\', '/'), STUDIO_TEST_FAILURE: failure },
      });
      if (result.error) throw result.error;
      assert.equal(result.status, failure ? 1 : 0, result.stdout + result.stderr);
      const calls = await readFile(log, 'utf8');
      assert.ok(calls.includes('up --build --detach --wait --wait-timeout 600 studio'));
      assert.equal(result.stdout.includes('http://localhost:9088'), !failure);
      assert.equal(await readFile(join(dir, '.env'), 'utf8'), 'EXISTING_SETTING=preserve-me\n');
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
}
