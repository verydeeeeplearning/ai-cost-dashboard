import { createHash, randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import { DrizzleEnterpriseReviewExportRepository } from '@/infrastructure/db/repositories/enterprise-review-export-repository'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { ExportPortfolioReview } from '@/application/enterprise/use-cases/export-portfolio-review'
import type { StoredEnterpriseReviewExport } from '@/application/enterprise/ports/enterprise-review-export'
import { createEnterpriseReviewFixture } from '../../../support/enterprise-reviews'
import { seedReviewFixedEngines } from '../../../support/enterprise-reviews-fixed-engines'

let f: Awaited<ReturnType<typeof createEnterpriseReviewFixture>>
afterEach(async () => {
  vi.restoreAllMocks()
  await f?.database.close()
})
async function ready() {
  f = await createEnterpriseReviewFixture('demo')
  const uow = new DrizzleEnterpriseReviewExportUnitOfWork(f.database.db)
  const report = await new ExportPortfolioReview({ ...f.dependencies, unitOfWork: uow }).csv(
    f.context,
    {
      scope: f.scope,
      kind: 'portfolio',
      runId: f.frozen.id,
      expectedFingerprint: f.frozen.document.fingerprint,
      projection: 'full',
    },
  )
  const id = randomUUID(),
    bytes = new TextEncoder().encode(report.content)
  if (f.context.actor.kind !== 'user') throw new Error('합성 사용자 필요')
  const stored: StoredEnterpriseReviewExport = {
    receipt: {
      ...f.scope,
      format: 'ai-cost-dashboard/enterprise-review-export',
      version: 1,
      id,
      actorUserId: f.context.actor.userId,
      logicalCommandId: randomUUID(),
      commandHash: 'a'.repeat(64),
      fixed: report.report.fixed,
      engineRefs: report.report.engineRefs,
      projectionHash: report.report.projectionHash,
      contentHash: createHash('sha256').update(bytes).digest('hex'),
      outputPolicy: report.report.outputPolicy,
      artifactFormat: 'csv',
      storageReference: `enterprise-review-export/${id}`,
      returnPosition: report.report.returnPosition,
      syntheticDependency: report.report.syntheticDependency,
      createdAt: f.time,
    },
    artifact: { mimeType: 'text/csv; charset=utf-8', bytes },
  }
  return { uow, stored }
}
describe('정식 영속 출력 저장과 원본 bytes 불변', () => {
  it('receipt·artifact를 같은 production tx로 저장하고 두 조회에서 정확한 원본 bytes를 복원한다', async () => {
    const { uow, stored } = await ready()
    await uow.writeSnapshot((tx) => tx.reviewExports.insert(stored))
    const byId = await uow.readSnapshot((tx) =>
      tx.reviewExports.getById(f.scope, stored.receipt.id),
    )
    const byCommand = await uow.readSnapshot((tx) =>
      tx.reviewExports.getByCommand(
        f.scope,
        stored.receipt.actorUserId,
        stored.receipt.logicalCommandId,
      ),
    )
    expect(byId).toEqual(stored)
    expect(byCommand).toEqual(stored)
    expect(
      await uow.readSnapshot((tx) =>
        tx.reviewExports.getById({ ...f.scope, dataMode: 'customer' }, stored.receipt.id),
      ),
    ).toBeNull()
    await expect(
      f.database.client.exec(
        `update enterprise_review_export_artifacts set artifact_base64='' where receipt_id='${stored.receipt.id}'`,
      ),
    ).rejects.toThrow()
    await expect(
      f.database.client.exec('truncate enterprise_review_export_receipts cascade'),
    ).rejects.toThrow()
  })
  it('원본 bytes 해시 위조·scope/ref 변조·readonly write·tx 실패는 receipt와 파일을 남기지 않는다', async () => {
    const { uow, stored } = await ready()
    await expect(
      uow.writeSnapshot((tx) =>
        tx.reviewExports.insert({
          ...stored,
          artifact: { ...stored.artifact, bytes: new Uint8Array([1, 2, 3]) },
        }),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      new DrizzleEnterpriseReviewExportRepository(f.database.db).insert(stored),
    ).rejects.toThrow('쓰기 transaction')
    for (const altered of [
      { ...stored.receipt, fixed: { ...stored.receipt.fixed, runId: randomUUID() } },
      { ...stored.receipt, projectionHash: '0'.repeat(64) },
      { ...stored.receipt, dataMode: 'customer' as const },
    ]) {
      await expect(
        uow.writeSnapshot((tx) => tx.reviewExports.insert({ ...stored, receipt: altered })),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    }
    await expect(
      uow.writeSnapshot(async (tx) => {
        await tx.reviewExports.insert(stored)
        throw new Error('합성 감사 실패')
      }),
    ).rejects.toThrow('합성 감사 실패')
    expect(
      await uow.readSnapshot((tx) => tx.reviewExports.getById(f.scope, stored.receipt.id)),
    ).toBeNull()
    await uow.writeSnapshot((tx) => tx.reviewExports.insert(stored))
    await expect(
      uow.writeSnapshot((tx) =>
        tx.reviewExports.insert({ ...stored, receipt: { ...stored.receipt, id: randomUUID() } }),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('네 typed 고정 형식과 원본 CSV를 정식0037·production UoW·암호화 backup strict reader로 복원한다', async () => {
    const { uow, stored } = await ready(),
      engines = await seedReviewFixedEngines(f)
    const records = [
      ['portfolio', f.frozen.id, f.frozen.document.fingerprint],
      ['decision', f.evaluation.id, f.evaluation.document.fingerprint],
      ['tca', engines.tca.id, engines.tca.document.fingerprint],
      ['economic', engines.economic.id, engines.economic.payloadHash],
    ] as const
    const saved: StoredEnterpriseReviewExport[] = []
    for (const [kind, runId, expectedFingerprint] of records) {
      const csv = await new ExportPortfolioReview({ ...f.dependencies, unitOfWork: uow }).csv(
        f.context,
        {
          scope: f.scope,
          kind,
          runId,
          expectedFingerprint,
          projection: 'full',
        },
      )
      const id = randomUUID(),
        bytes = new TextEncoder().encode(csv.content)
      const value: StoredEnterpriseReviewExport = {
        receipt: {
          ...stored.receipt,
          id,
          logicalCommandId: randomUUID(),
          storageReference: `enterprise-review-export/${id}`,
          fixed: csv.report.fixed,
          engineRefs: csv.report.engineRefs,
          projectionHash: csv.report.projectionHash,
          contentHash: createHash('sha256').update(bytes).digest('hex'),
          outputPolicy: csv.report.outputPolicy,
          returnPosition: csv.report.returnPosition,
          syntheticDependency: csv.report.syntheticDependency,
        },
        artifact: { mimeType: 'text/csv; charset=utf-8', bytes },
      }
      await uow.writeSnapshot((tx) => tx.reviewExports.insert(value))
      saved.push(value)
    }
    for (const value of saved)
      expect(
        await uow.readSnapshot((tx) => tx.reviewExports.getById(f.scope, value.receipt.id)),
      ).toEqual(value)
    const reader = vi.spyOn(DrizzleEnterpriseReviewExportRepository.prototype, 'getById')
    const archive = await createPgliteBackup(
      f.database.client,
      'synthetic-local-review-export-check',
    )
    const payload = decryptBackup(archive, 'synthetic-local-review-export-check')
    expect(await restoreBackup(archive, 'synthetic-local-review-export-check')).toEqual(
      payload.snapshot,
    )
    expect(reader).toHaveBeenCalledTimes(4)
    const tableCounts = Object.fromEntries(payload.snapshot.tables.map((t) => [t.name, t.count]))
    expect(tableCounts).toMatchObject({
      enterprise_review_export_receipts: 4,
      enterprise_review_export_artifacts: 4,
    })
  }, 120_000)
  it.each(['extra_receipt_field', 'forged_projection', 'forged_csv'] as const)(
    '전체행·payload·파일hash가 자기일치해도 %s 손상을 실제 strict backup reader가 거부한다',
    async (kind) => {
      const { uow, stored } = await ready()
      await uow.writeSnapshot((tx) => tx.reviewExports.insert(stored))
      let receipt: Record<string, unknown> = { ...stored.receipt }
      if (kind === 'extra_receipt_field') receipt = { ...receipt, unregisteredField: '합성 손상' }
      if (kind === 'forged_projection') receipt = { ...receipt, projectionHash: '0'.repeat(64) }
      const bytes = new TextEncoder().encode('\uFEFF"field","value"\r\n"amount","999999"\r\n')
      if (kind === 'forged_csv')
        receipt = { ...receipt, contentHash: createHash('sha256').update(bytes).digest('hex') }
      // 격리 fixture에서만 쓰기 보호를 내려 자기일치 손상 archive를 만든다. 복원은 정상 strict reader다.
      await f.database.client.exec(
        'alter table enterprise_review_export_receipts disable trigger review_export_receipts_immutable; alter table enterprise_review_export_artifacts disable trigger review_export_artifacts_immutable',
      )
      try {
        await f.database.client.query(
          'update enterprise_review_export_receipts set payload=$1::jsonb,payload_hash=$2,projection_hash=$3,content_hash=$4 where id=$5',
          [
            JSON.stringify(receipt),
            createHash('sha256').update(canonicalJson(receipt)).digest('hex'),
            receipt.projectionHash,
            receipt.contentHash,
            stored.receipt.id,
          ],
        )
        if (kind === 'forged_csv')
          await f.database.client.query(
            'update enterprise_review_export_artifacts set artifact_base64=$1,byte_length=$2,content_hash=$3 where receipt_id=$4',
            [
              Buffer.from(bytes).toString('base64'),
              bytes.length,
              receipt.contentHash,
              stored.receipt.id,
            ],
          )
      } finally {
        await f.database.client.exec(
          'alter table enterprise_review_export_receipts enable trigger review_export_receipts_immutable; alter table enterprise_review_export_artifacts enable trigger review_export_artifacts_immutable',
        )
      }
      const archive = await createPgliteBackup(
        f.database.client,
        'synthetic-local-review-export-check',
      )
      const reader = vi.spyOn(DrizzleEnterpriseReviewExportRepository.prototype, 'getById')
      await expect(
        restoreBackup(archive, 'synthetic-local-review-export-check'),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      expect(reader).toHaveBeenCalled()
    },
    120_000,
  )
})
