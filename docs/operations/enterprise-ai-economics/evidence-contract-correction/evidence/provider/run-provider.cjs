const fs = require('node:fs')
const path = require('node:path')
const cp = require('node:child_process')
const crypto = require('node:crypto')
const root = process.cwd()
const expectedHead = '69661030a4fc5fad4cf4249fb7804d91d99e89ea'
const git = ['-c', 'core.longpaths=true', '-c', 'safe.directory=' + root]
const executionHead = cp.execFileSync('git', [...git, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
if (executionHead !== expectedHead) throw new Error('Authorized execution HEAD changed: ' + executionHead)
const runId = 'run-' + new Date().toISOString().replace(/[^0-9TZ]/g, '')
const directory = path.resolve('.data/evidence-contract-correction/provider', runId)
fs.mkdirSync(directory, { recursive: true })
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')
const protectedFiles = new Set([
  'test/support/enterprise-evidence-provider-full-oracle.ts',
  'test/integration/db/enterprise/evidence-provider-full-oracle.test.ts',
  'test/support/evidence-d4-provider-public.ts',
  'test/integration/db/enterprise/evidence-d4-provider-public.test.ts',
  'src/infrastructure/reference-data/gpu-prices/2026-10.json',
  '.data/evidence-d4-reverify/provider-fixture-before.ts',
])
const roots = [
  '.data/evidence-d4-reverify/provider-and-rights-regression',
  '.data/evidence-d4-reverify/provider-canonical-rerun',
]
function collect(directory) {
  if (!fs.existsSync(directory)) return
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) collect(file)
    else if (entry.isFile()) protectedFiles.add(file.replaceAll('\\', '/'))
  }
}
roots.forEach(collect)
const before = [...protectedFiles].sort().filter((file) => fs.existsSync(file)).map((file, index) => {
  const bytes = fs.readFileSync(file)
  const backup = path.join(directory, 'preserved-before', String(index).padStart(3, '0') + '-' + path.basename(file))
  fs.mkdirSync(path.dirname(backup), { recursive: true })
  fs.writeFileSync(backup, bytes)
  return { path: file, bytes: bytes.length, sha256: sha256(bytes), backup: path.relative(directory, backup).replaceAll('\\', '/') }
})
fs.writeFileSync(path.join(directory, 'protected-before.json'), JSON.stringify(before, null, 2) + '\n')
const args = [
  'exec', 'vitest', 'run',
  'test/integration/http/enterprise/evidence-correction-provider-http.test.ts',
  'test/integration/db/enterprise/evidence-d4-provider-public.test.ts',
  'test/integration/db/enterprise/evidence-provider-full-oracle.test.ts',
  '--maxWorkers=1', '--reporter=default', '--reporter=json',
  '--outputFile=' + path.join(directory, 'vitest-results.json'),
]
fs.writeFileSync(path.join(directory, 'command.json'), JSON.stringify({
  executionHead, runId, cwd: root, executable: process.execPath,
  pnpm: 'C:/Users/aquap/AppData/Roaming/npm/node_modules/pnpm/bin/pnpm.cjs',
  args, startedAt: new Date().toISOString(),
  expectedTestInventory: { newHttp: 5, canonicalRegression: 3, originalProvider: 8, uniqueTotal: 16 },
  limitations: ['typed Request adapter; no Next TCP', 'PGlite; no native PostgreSQL', 'customer and rights policy are synthetic'],
}, null, 2) + '\n')
const log = fs.openSync(path.join(directory, 'vitest.log'), 'w')
let result
try {
  result = cp.spawnSync(process.execPath, ['C:/Users/aquap/AppData/Roaming/npm/node_modules/pnpm/bin/pnpm.cjs', ...args], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', log, log],
    env: { ...process.env, EVIDENCE_CORRECTION_PROVIDER_RUN_ID: runId, EVIDENCE_CORRECTION_EXECUTION_HEAD: executionHead },
  })
} finally {
  fs.closeSync(log)
}
const canonicalPath = '.data/evidence-d4-reverify/provider-canonical-rerun/canonical-findings.json'
if (fs.existsSync(canonicalPath))
  fs.copyFileSync(canonicalPath, path.join(directory, 'canonical-regression-new-findings.json'))
const receipts = before.map((old) => {
  const executed = fs.readFileSync(old.path)
  const executedHash = sha256(executed)
  const changedDuringRun = executedHash !== old.sha256
  if (changedDuringRun && old.path !== canonicalPath)
    throw new Error('Unexpected modification to preserved evidence: ' + old.path)
  if (changedDuringRun) {
    fs.copyFileSync(old.path, path.join(directory, 'protected-during-run-' + path.basename(old.path)))
    fs.writeFileSync(old.path, fs.readFileSync(path.join(directory, old.backup)))
  }
  const restored = fs.readFileSync(old.path)
  return {
    path: old.path, beforeSha256: old.sha256, executedSha256: executedHash,
    afterSha256: sha256(restored), beforeBytes: old.bytes, afterBytes: restored.length,
    changedDuringRun, restoredExactBytes: Buffer.compare(restored, fs.readFileSync(path.join(directory, old.backup))) === 0,
  }
})
fs.writeFileSync(path.join(directory, 'protected-after-receipts.json'), JSON.stringify(receipts, null, 2) + '\n')
const finalHead = cp.execFileSync('git', [...git, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
fs.writeFileSync(path.join(directory, 'exit.json'), JSON.stringify({
  executionHead, finalHead, runId, status: result.status, signal: result.signal,
  error: result.error ? String(result.error) : null, finishedAt: new Date().toISOString(),
  protectedCount: receipts.length, allProtectedBytesPreserved: receipts.every((row) => row.restoredExactBytes),
}, null, 2) + '\n')
console.log(JSON.stringify({ runId, directory, executionHead, status: result.status, protectedCount: receipts.length, allProtectedBytesPreserved: receipts.every((row) => row.restoredExactBytes) }, null, 2))
console.log(fs.readFileSync(path.join(directory, 'vitest.log'), 'utf8').slice(-18000))
process.exit(result.status ?? 1)
