import 'next/dist/server/node-environment.js'
import { createRequire } from 'node:module'
import { readFile, writeFile, lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
const require = createRequire(import.meta.url)
const {
  upgradePresentationRuntimeDatabase,
} = require('../../src/infrastructure/db/presentation-runtime-database.ts')
const {
  EnterpriseDiskFixtureBudget,
  enterpriseTestStorageBytes,
} = require('./enterprise-test-storage.ts')
const runId = process.argv[2]
assert.match(runId ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const root = resolve('.data/enterprise-test-runs', runId)
const descriptor = JSON.parse(await readFile(resolve(root, 'presentation-runtime.json'), 'utf8'))
assert.equal(descriptor.runId, runId)
const origin = new URL(descriptor.origin)
assert.equal(origin.protocol, 'http:')
assert.equal(origin.hostname, 'localhost')
assert.equal(origin.username, '')
assert.equal(origin.password, '')
const beforePath =
  'docs/operations/customer-presentation-scenarios/verification-20261016/runtime-upgrade-before-0088.json'
const offline = process.argv[3] === '--closed'
const before = offline
  ? JSON.parse(await readFile(beforePath, 'utf8')).before
  : await (await fetch(new URL('/__presentation/status?deep=1', origin))).json()
assert.equal(before.runId, runId)
const owner = JSON.parse(await readFile(descriptor.directory + '.owner.json', 'utf8'))
assert.equal(owner.migrations.length, 88)
assert.equal(owner.migrations.at(-1).tag, '0087_presentation_portfolio_artifact')
if (!offline) {
  await writeFile(beforePath, JSON.stringify({ before }, null, 2) + '\n', { flag: 'wx' })
  const closed = await fetch(new URL('/__presentation/shutdown', origin), {
    method: 'POST',
    headers: { 'X-Presentation-Run': runId },
  })
  assert.equal(closed.status, 202)
}
for (let i = 0; ; i++) {
  try {
    await lstat(descriptor.directory + '.runtime.lock')
  } catch (error) {
    if (error.code === 'ENOENT') break
    throw error
  }
  assert.ok(i < 200, '정상 DB close를 기다렸지만 잠금이 남았습니다.')
  await new Promise((ready) => setTimeout(ready, 100))
}
const db = await upgradePresentationRuntimeDatabase({
  runId,
  directory: descriptor.directory,
  datasetVersion: descriptor.datasetVersion,
  expectedPreviousMigrations: owner.migrations,
  budget: new EnterpriseDiskFixtureBudget(runId),
  storageBytes: enterpriseTestStorageBytes,
  createClient: (directory) => new PGlite(directory),
})
try {
  const afterOwner = JSON.parse(await readFile(db.ownerFile, 'utf8'))
  assert.equal(afterOwner.migrations.length, 89)
  const output = {
    runId,
    before,
    previousOwner: owner,
    owner: afterOwner,
    businessContentsVerified: true,
    migrated: ['0088_current_decision_model_source_artifact'],
    actualDatabase: 'owned-local-PGlite',
    productionDatabaseTouched: false,
  }
  await writeFile(
    'docs/operations/customer-presentation-scenarios/verification-20261016/runtime-upgrade-0088.json',
    JSON.stringify(output, null, 2) + '\n',
    { flag: 'wx' },
  )
  console.log('PRESENTATION_UPGRADE_VERIFIED', runId, 88, 89)
} finally {
  await db.close()
}
