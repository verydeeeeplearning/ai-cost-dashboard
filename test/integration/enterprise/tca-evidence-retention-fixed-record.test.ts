import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { ManageEvidenceRetention } from '@/application/enterprise/use-cases/evidence-retention'
import { DrizzleEvidenceRetentionUnitOfWork } from '@/infrastructure/db/evidence-retention-unit-of-work'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
const AT = '2026-10-08T00:00:00.000Z'
describe('원문 보존 만료와 고정 TC Result3의 실제 교차 복원', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>> | undefined
  afterEach(async () => {
    await f?.database.close()
  })
  it('원문 bytes를 제거해도 원장·TC·전체 고정 사슬 JSON/hash/fingerprint와 암호화 복원을 유지한다', async () => {
    f = await createEnterpriseLineageFixedRecords()
    const saved = await f.saveRecords(true),
      before = await f.snapshot()
    const unitOfWork = new DrizzleEvidenceRetentionUnitOfWork(
      f.database.db as unknown as PlatformDatabase,
    )
    const useCase = new ManageEvidenceRetention({
      unitOfWork,
      currentAccess: f.currentAccess,
      clock: { now: () => AT },
      ids: { next: randomUUID },
      hasher: f.deps.hasher,
    })
    const context = { actor: f.actor, requestId: randomUUID(), now: new Date(AT) }
    const fixed = await unitOfWork.run((tx) =>
      useCase.setPolicy(
        context,
        f!.scope,
        f!.capture.id,
        {
          expiresAt: '2026-10-07T01:00:00.000Z',
          hold: false,
          reasonCode: 'SYNTHETIC_RETENTION_POLICY',
          expectedGeneration: 0,
        },
        tx,
      ),
    )
    const expiry = await unitOfWork.run((tx) =>
      useCase.expire(context, f!.scope, f!.capture.id, fixed.id, tx),
    )
    expect(expiry.status).toBe('expired')
    const after = await f.snapshot()
    expect(after.raw).toBe(before.raw)
    expect(after.restored).toBe(before.restored)
    expect(after.restoredValues.evaluation?.document).toEqual(saved.record.document)
    expect(saved.line.evidence).toHaveLength(1)
    expect(saved.record.document.inputManifest.evidenceBindings).toHaveLength(1)
    const reader = await useCase.read(context, f.scope, f.capture.id)
    expect(reader).toMatchObject({ availability: 'expired', expiryEventId: expiry.eventId })
    expect(
      (
        await f.database.client.query(
          'select raw_bytes,raw_bytes_hash,byte_length from enterprise_evidence_raw_blobs',
        )
      ).rows[0],
    ).toMatchObject({
      raw_bytes: null,
      raw_bytes_hash: f.bytesHash,
      byte_length: f.evidenceBytes.byteLength,
    })
    const passphrase = 'synthetic-fixed-tca-retention-backup'
    const archive = await createPgliteBackup(f.database.client, passphrase),
      payload = decryptBackup(archive, passphrase)
    expect(await restoreBackup(archive, passphrase)).toEqual(payload.snapshot)
  }, 180000)
})
