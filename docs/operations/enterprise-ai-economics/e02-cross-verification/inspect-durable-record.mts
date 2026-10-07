import { strict as assert } from 'node:assert'
import { stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import type { ResultDocument3 } from '../../../../src/application/tca/documents'
import { DrizzleEnterpriseUnitOfWork } from '../../../../src/infrastructure/db/enterprise-unit-of-work'

/** 종료한 합성 교차 DB를 다시 열어 strict 복원 결과와 저장 문서를 대사한다. */
const databaseId = process.argv[2]
assert.ok(
  databaseId && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(databaseId),
  '전용 교차 DB UUID가 필요합니다',
)
const dataDir = resolve('.data/evidence-cross', databaseId)
assert.ok((await stat(dataDir)).isDirectory(), '기존 전용 교차 DB가 필요합니다')
const client = new PGlite(dataDir)
await client.waitReady
try {
  const { rows } = await client.query<{
    id: string
    organization_id: string
    data_mode: 'demo' | 'customer'
    boundary_revision_id: string
    ledger_revision_id: string
    input_hash: string
    result_hash: string
    fingerprint: string
    document: ResultDocument3
  }>('select * from tca_evaluations')
  assert.equal(rows.length, 1)
  const row = rows[0]!
  assert.equal(row.data_mode, 'demo')
  const uow = new DrizzleEnterpriseUnitOfWork(drizzle({ client }))
  const scope = { organizationId: row.organization_id, dataMode: row.data_mode }
  const restored = await uow.readSnapshot((tx) => tx.tcaEvaluations.getById(scope, row.id))
  assert.deepEqual(restored?.document, row.document)
  const heads = (
    await client.query<{ current_revision_id: string; generation: number }>(
      'select current_revision_id,generation from tca_ledgers',
    )
  ).rows
  assert.equal(heads[0]?.generation, 2)
  assert.notEqual(heads[0]?.current_revision_id, row.ledger_revision_id)
  const controls = (
    await client.query<{
      source_revision_id: string
      state: string
      current_rights_revision_id: string
    }>(
      'select source_revision_id,state,current_rights_revision_id from enterprise_evidence_source_controls order by source_revision_id',
    )
  ).rows
  assert.ok(controls.some((value) => value.state === 'superseded'))
  const sample = {
    verification: '종료한 디스크 PGlite 재개방; 실제 strict UoW 복원과 저장 불변 문서 일치',
    databaseId,
    dataDir,
    scope,
    syntheticDependency: true,
    record: {
      id: row.id,
      version: row.document.version,
      boundaryRevisionId: row.boundary_revision_id,
      ledgerRevisionId: row.ledger_revision_id,
      inputHash: row.input_hash,
      resultHash: row.result_hash,
      fingerprint: row.fingerprint,
      inputManifest: row.document.inputManifest,
      total: row.document.result.total,
    },
    currentLedgerHeads: heads,
    currentSourceControls: controls,
  }
  await writeFile(
    'docs/operations/enterprise-ai-economics/e02-cross-verification/durable-fixed-record-sample.json',
    JSON.stringify(sample, null, 2) + '\n',
    'utf8',
  )
  console.log(JSON.stringify({ strictRestored: true, recordId: row.id, inputHash: row.input_hash }))
} finally {
  await client.close()
}
