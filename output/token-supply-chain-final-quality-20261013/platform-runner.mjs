import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'

const names = ['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_SECRET_KEY', 'PLATFORM_TEST_ADMIN_EMAIL', 'PLATFORM_TEST_EDITOR_EMAIL', 'PLATFORM_TEST_APPROVER_EMAIL', 'PLATFORM_TEST_VIEWER_EMAIL', 'PLATFORM_TEST_OTHER_EDITOR_EMAIL']
const source = parseEnv(readFileSync('C:/Users/aquap/Desktop/AI Cost Dashboard/.env.platform.local', 'utf8'))
assert.ok(names.every(name => source[name]?.trim()), '플랫폼 시험 설정 항목이 필요합니다.')
assert.ok(source.CLERK_SECRET_KEY.startsWith('sk_test_') && source.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.startsWith('pk_test_'), '테스트용 인증 설정만 사용합니다.')
const mode = process.argv[2]
assert.ok(mode === 'readiness' || mode === 'full', 'readiness 또는 full 검증을 지정합니다.')
assert.match(process.env.ENTERPRISE_TEST_STORAGE_RUN_ID ?? '', /^[a-f0-9-]{36}$/)
const values = names.map(name => source[name]).sort((a,b) => b.length - a.length)
const scrub = line => values.reduce((text,value) => text.replaceAll(value, '[redacted-test-setting]'), line)
  .replace(/\b(?:sk|pk)_(?:test|live)_[A-Za-z0-9_-]+/g, '[redacted-clerk-key]')
  .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted-token]')
  .replace(/((?:__clerk_testing_token|ticket|token)=)[^&\s"']+/g, '$1[redacted-token]')
assert.equal(scrub('sk_test_redaction_oracle'), '[redacted-clerk-key]')
const env = { ...process.env, ...Object.fromEntries(names.map(name => [name, source[name]])), DATABASE_URL: 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable', DATABASE_URL_UNPOOLED: 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable', PLATFORM_VERIFY_MODE: mode }
env.PLATFORM_TEST_CAPTURE_ROOT = resolve(`.data/enterprise-test-runs/${env.ENTERPRISE_TEST_STORAGE_RUN_ID}/platform-captures`)
const args = [resolve('node_modules/@playwright/test/cli.js'), 'test', '--config', 'output/token-supply-chain-final-quality-20261013/platform-isolated.config.ts']
if (mode === 'readiness') args.push('--project=clerk-setup')
const child = spawn(process.execPath, args, { cwd: process.cwd(), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
for (const stream of [child.stdout, child.stderr]) {
  const lines = createInterface({ input: stream })
  lines.on('line', line => process.stdout.write(`${scrub(line)}\n`))
}
child.on('error', () => { console.error('격리 플랫폼 시험 프로세스를 시작하지 못했습니다.'); process.exitCode = 1 })
child.on('exit', code => {
  const resultFile = resolve(`docs/operations/enterprise-decision-workflow/implementation-20261010/native/platform-${env.ENTERPRISE_TEST_STORAGE_RUN_ID}/playwright-results.json`)
  if (existsSync(resultFile)) writeFileSync(resultFile, scrub(readFileSync(resultFile, 'utf8')))
  process.exitCode = code ?? 1
})
