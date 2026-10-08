import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import type { BillingConfirmationChange } from '@/application/platform/ports/billing-confirmation-signals'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { ReviewConditionRevision } from '@/domain/enterprise/review-condition'
import { billingCorrectionSignalFields } from '@/domain/enterprise/billing-scope-comparison'
import { PrepareBillingImport } from '@/application/platform/use-cases/billing/prepare-billing-import'
import { ConfirmBillingImport } from '@/application/platform/use-cases/billing/confirm-billing-import'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createObservationTransactionalPorts } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { BillingCsvParser } from '@/infrastructure/import/billing-csv-parser'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createObservationGapEconomicFixture } from '../../../support/observations-gap-economic-fixture'
import { billingScopeCsvRow, BILLING_SCOPE_HEADER } from '../../../support/billing-scope-fixture'

describe('청구 확정과 후속 신호의 같은 transaction hook', () => {
  let f: Awaited<ReturnType<typeof createObservationGapEconomicFixture>>
  let condition: ReviewConditionRevision
  let currentImportId: string
  let calls = 0
  let failSignal = false
  let lastChange: BillingConfirmationChange | null = null
  let hooked: DrizzleUnitOfWork
  let plain: DrizzleUnitOfWork
  beforeAll(async () => {
    f = await createObservationGapEconomicFixture()
    const saved = await f.observations.revise(f.context, {
      scope: f.scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'review_condition',
        serviceId: f.service.service.id,
        targetRevisionId: f.service.revision.id,
        condition: { kind: 'evidence_event', event: 'corrected' },
      },
    })
    condition = saved.revision as ReviewConditionRevision
    plain = new DrizzleUnitOfWork(f.database.db)
    // 영향 대상은 합성 fixture로 주입한다. production mapping/admission reader의 증거가 아니다.
    hooked = new DrizzleUnitOfWork(f.database.db, (database) => ({
      confirmed: async (context, change) => {
        calls += 1
        lastChange = change
        expect(change.confirmedImport.status).toBe('confirmed')
        expect(change.records.every((record) => record.valid && record.included)).toBe(true)
        const actual = await database.execute(
          sql`select current_import_id from billing_dataset_heads where organization_id=${f.scope.organizationId}`,
        )
        expect(actual.rows).toEqual([{ current_import_id: change.confirmedImport.id }])
        for (const previousId of change.replacedImportIds) {
          const fields = billingCorrectionSignalFields(
            condition,
            previousId,
            change.confirmedImport.id,
            true,
          )!
          const tx = createObservationTransactionalPorts(database)
          const command = {
            scope: f.scope,
            expectedRevisionId: null,
            expectedGeneration: 0,
            fields,
          }
          const first = await f.observations.revise(context, command, tx)
          // 같은 정정 사건의 자연키는 신호를 두 번 저장하지 않는다.
          expect(await f.observations.revise(context, command, tx)).toEqual(first)
        }
        if (failSignal) throw new Error('합성 signal sink failure')
      },
    }))
    const initial = await upload('20')
    await new ConfirmBillingImport(plain).execute(f.context, initial.import.id, {
      fileHash: initial.import.fileHash,
      expectedCurrentImportIds: [],
    })
    currentImportId = initial.import.id
  }, 180_000)
  afterAll(async () => f?.database.close())

  async function upload(amount: string) {
    const importer = new PrepareBillingImport({
      unitOfWork: plain,
      parser: new BillingCsvParser(),
      ids: new CryptoIdGenerator(),
      hasher: new Sha256Hasher(),
    })
    const prepared = await importer.prepare({
      organizationId: f.scope.organizationId,
      provider: 'openai',
      fileName: 'billing-confirmation-atomic-synthetic.csv',
      bytes: new TextEncoder().encode(
        [BILLING_SCOPE_HEADER, billingScopeCsvRow(amount)].join('\n'),
      ),
    })
    return importer.execute(f.context, prepared)
  }
  async function snapshot() {
    const values = await f.database.client.query<{
      heads: unknown
      signals: number
      audits: number
    }>(`select
      (select jsonb_agg(to_jsonb(h) order by range_start) from billing_dataset_heads h) heads,
      (select count(*)::int from observation_revisions where record_kind='review_signal') signals,
      (select count(*)::int from audit_events) audits`)
    const row = values.rows[0]
    if (!row) throw new Error('DB snapshot 행 필요')
    return row
  }
  function replace(
    record: Awaited<ReturnType<typeof upload>>,
    unit: UnitOfWork<BillingTransactionalPorts> = hooked,
  ) {
    return new ConfirmBillingImport(unit).execute(f.context, record.import.id, {
      fileHash: record.import.fileHash,
      expectedCurrentImportIds: [currentImportId],
      replace: true,
    })
  }
  it('확정된 행·head를 sink가 읽고 원천 교체와 등록 신호·감사를 함께 commit한다', async () => {
    const replacement = await upload('22')
    const before = await snapshot()
    const result = await replace(replacement)
    expect(calls).toBe(1)
    expect(lastChange!.replacedImportIds).toEqual([currentImportId])
    expect(lastChange!.confirmedImport.id).toBe(result.import.id)
    const after = await snapshot()
    expect(after.signals).toBe(before.signals + 1)
    expect(after.audits).toBe(before.audits + 2)
    currentImportId = replacement.import.id
  })
  it('실제 신호를 쓴 뒤 sink 실패하면 head·신호·감사와 included 모두 rollback한다', async () => {
    const replacement = await upload('24')
    const before = await snapshot()
    const beforeRows = await plain.run((tx) =>
      tx.billing.listAllRecords(f.scope.organizationId, replacement.import.id),
    )
    failSignal = true
    try {
      await expect(replace(replacement)).rejects.toThrow('signal sink failure')
    } finally {
      failSignal = false
    }
    expect(await snapshot()).toEqual(before)
    expect(
      (await plain.run((tx) =>
        tx.billing.findImport(f.scope.organizationId, replacement.import.id),
      ))!.status,
    ).toBe('previewed')
    expect(
      await plain.run((tx) =>
        tx.billing.listAllRecords(f.scope.organizationId, replacement.import.id),
      ),
    ).toEqual(beforeRows)
  })
  it('등록 신호 후 billing 감사 실패도 같은 DB 변경을 전부 rollback한다', async () => {
    const replacement = await upload('26')
    const before = await snapshot()
    const failing: UnitOfWork<BillingTransactionalPorts> = {
      run: (work) =>
        hooked.run((tx) =>
          work({
            ...tx,
            audit: {
              ...tx.audit,
              list: tx.audit.list.bind(tx.audit),
              append: async () => {
                throw new Error('합성 billing 감사 실패')
              },
            },
          }),
        ),
    }
    await expect(replace(replacement, failing)).rejects.toThrow('합성 billing 감사 실패')
    expect(await snapshot()).toEqual(before)
    expect(
      (await plain.run((tx) =>
        tx.billing.findImport(f.scope.organizationId, replacement.import.id),
      ))!.status,
    ).toBe('previewed')
  })
})
