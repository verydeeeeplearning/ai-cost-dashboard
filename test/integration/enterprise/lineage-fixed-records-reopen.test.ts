import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { expect, it } from 'vitest'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'

it('한정된 새 디스크에서 원장 head·출처 정정 후 닫고 열어도 고정 TC와 근거를 strict 복원한다', async () => {
  const f = await createEnterpriseLineageFixedRecords({ durable: true })
  try {
    const saved = await f.saveRecords(true)
    await f.advanceLedgerHead()
    await new ReviseEnterpriseEvidence(f.deps).execute(f.actor, f.context, {
      sourceId: f.source.entityId,
      expected: { revisionId: f.source.id, generation: 1 },
      fields: { ...f.source, publisher: '재개방 oracle 합성 정정' },
      correction: {
        expected: { revisionId: f.state.id, generation: 1 },
        reasonCode: 'REOPEN_CORRECTED',
      },
    })
    const before = await f.snapshot()
    await f.database.close()
    expect(f.dataDir).not.toBeNull()
    const reopened = new PGlite(f.dataDir!)
    await reopened.waitReady
    try {
      const uow = new DrizzleEnterpriseUnitOfWork(drizzle({ client: reopened }))
      const after = await uow.readSnapshot(async (tx) => ({
        ledger: await tx.costLedgers.getLedgerRevision(f.scope, saved.ledger.id),
        evaluation: await tx.tcaEvaluations.getById(f.scope, saved.record.id),
        binding: await tx.evidence.readFixedEvidenceBinding(
          f.context,
          f.evidence.id,
          f.applicability.id,
          f.query.targetRevisionId,
        ),
      }))
      expect(after).toEqual(before.restoredValues)
      expect(after.evaluation?.document.inputManifest.evidenceBindings).toHaveLength(1)
    } finally {
      await reopened.close()
    }
  } finally {
    await f.database.close()
  }
}, 120000)
