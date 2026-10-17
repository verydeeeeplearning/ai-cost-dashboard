import 'next/dist/server/node-environment.js'
import { createRequire } from 'node:module'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const {
  reopenPresentationRuntimeDatabase,
} = require('../../src/infrastructure/db/presentation-runtime-database.ts')
const {
  EnterpriseDiskFixtureBudget,
  enterpriseTestStorageBytes,
} = require('./enterprise-test-storage.ts')
const runId = process.argv[2]
assert.match(runId ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const descriptor = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', runId, 'presentation-runtime.json'), 'utf8'),
)
assert.equal(descriptor.runId, runId)
const db = await reopenPresentationRuntimeDatabase({
  runId,
  directory: descriptor.directory,
  datasetVersion: descriptor.datasetVersion,
  budget: new EnterpriseDiskFixtureBudget(runId),
  storageBytes: enterpriseTestStorageBytes,
  createClient: (directory) => new PGlite(directory),
})
try {
  const tables = (
    await db.client.query(
      "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by table_name",
    )
  ).rows
  assert.ok(tables.length > 150)
  assert.ok(tables.every((t) => /^[a-z_][a-z0-9_]*$/.test(t.table_name)))
  const rows = (
    await db.client.query(
      tables
        .map(
          (t) =>
            `select '${t.table_name}' name,(select count(*)::text from "${t.table_name}") count`,
        )
        .join(' union all '),
    )
  ).rows
  await writeFile(
    'docs/operations/customer-presentation-scenarios/verification-20261016/storage-before-read-compat.json',
    JSON.stringify(
      { runId, counts: Object.fromEntries(rows.map((r) => [r.name, r.count])) },
      null,
      2,
    ),
    { flag: 'wx' },
  )
  console.log('STORAGE_SNAPSHOT', runId, tables.length)
} finally {
  await db.close()
}
