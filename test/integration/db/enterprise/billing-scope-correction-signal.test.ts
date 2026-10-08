import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createObservationGapEconomicFixture } from '../../../support/observations-gap-economic-fixture'
import { EvaluateEconomicValue } from '@/application/enterprise/use-cases/evaluate-economic-value'
import { billingCorrectionSignalFields } from '@/domain/enterprise/billing-scope-comparison'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { PrepareBillingImport } from '@/application/platform/use-cases/billing/prepare-billing-import'
import { ConfirmBillingImport } from '@/application/platform/use-cases/billing/confirm-billing-import'
import { BillingCsvParser } from '@/infrastructure/import/billing-csv-parser'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { billingScopeCsvRow, BILLING_SCOPE_HEADER } from '../../../support/billing-scope-fixture'
import type { ReviewConditionRevision } from '@/domain/enterprise/review-condition'
import type { ObservationFields } from '@/application/enterprise/dtos/observations'

describe('V14: 실제 청구 교체/가치 반려와 Economic1 불변 신호 연결', () => {
  let f: Awaited<ReturnType<typeof createObservationGapEconomicFixture>>
  beforeAll(async () => {
    f = await createObservationGapEconomicFixture()
  }, 180000)
  afterAll(async () => {
    await f?.database.close()
  })
  it('실제 고정 결과의 참조·hash를 유지하며 동일 정정 사건은 open 신호를 1회만 저장한다', async () => {
    // 이 시험의 원문·측정·청구·가치는 모두 합성이다. 실제 고객 인수 증거가 아니다.
    const ledger = await f.ledger(true),
      dataset = await f.dataset(true),
      claim = await f.claim(true)
    const fixed = await new EvaluateEconomicValue(f.dependencies).execute(f.context, {
      scope: f.scope,
      serviceId: f.service.service.id,
      costLedgerRevisionId: ledger.id,
      outcomeDatasetRevisionId: dataset.revision.id,
      valueRevisionIds: [claim.revision.id],
      investmentAssumption: '10000000',
    })
    const condition = await f.observations.revise(f.context, {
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
    const legacy = new DrizzleUnitOfWork(f.database.db)
    const importer = new PrepareBillingImport({
      unitOfWork: legacy,
      parser: new BillingCsvParser(),
      ids: new CryptoIdGenerator(),
      hasher: new Sha256Hasher(),
    })
    const confirm = new ConfirmBillingImport(legacy)
    async function upload(amount: string) {
      const prepared = await importer.prepare({
        organizationId: f.scope.organizationId,
        provider: 'openai',
        fileName: 'billing-correction-synthetic.csv',
        bytes: new TextEncoder().encode(
          [BILLING_SCOPE_HEADER, billingScopeCsvRow(amount)].join('\n'),
        ),
      })
      return importer.execute(f.context, prepared)
    }
    const old = await upload('20')
    await confirm.execute(f.context, old.import.id, {
      fileHash: old.import.fileHash,
      expectedCurrentImportIds: [],
    })
    const correction = await upload('22')
    await confirm.execute(f.context, correction.import.id, {
      fileHash: correction.import.fileHash,
      expectedCurrentImportIds: [old.import.id],
      replace: true,
    })
    const fields = billingCorrectionSignalFields(
      condition.revision as ReviewConditionRevision,
      old.import.id,
      correction.import.id,
      true,
    )!
    const command = { scope: f.scope, expectedRevisionId: null, expectedGeneration: 0, fields }
    const signal = await f.observations.revise(f.context, command)
    expect(await f.observations.revise(f.context, command)).toEqual(signal)
    expect(signal.revision).toMatchObject({
      state: 'open',
      newEvaluationRunId: null,
      targetRevisionId: f.service.revision.id,
    })
    const unchanged = await f.observations.read(f.context, {
      scope: f.scope,
      recordKind: 'economic_evaluation',
      revisionId: fixed.id,
    })
    expect(unchanged.revision).toEqual(fixed)
    expect(unchanged.revision.payloadHash).toBe(fixed.payloadHash)
    expect(
      (
        await f.database.client.query(
          'select current_import_id from billing_dataset_heads where organization_id=$1',
          [f.scope.organizationId],
        )
      ).rows,
    ).toEqual([{ current_import_id: correction.import.id }])
    expect(
      (await f.database.client.query('select id from billing_imports where id=$1', [old.import.id]))
        .rows,
    ).toHaveLength(1)
    const previous = claim.revision
    const rejected = await f.observations.revise(f.context, {
      scope: f.scope,
      entityId: previous.entityId,
      expectedRevisionId: previous.id,
      expectedGeneration: previous.revisionNo,
      fields: { ...previous, state: 'rejected' } as ObservationFields,
    })
    expect(rejected.revision).toMatchObject({ state: 'rejected', parentRevisionId: previous.id })
    expect(
      (
        await f.observations.read(f.context, {
          scope: f.scope,
          recordKind: 'economic_evaluation',
          revisionId: fixed.id,
        })
      ).revision,
    ).toEqual(fixed)
    const events = await f.database.client.query<{
      action: string
      details: { targetId?: string; recordKind?: string }
    }>('select action,details from audit_events where organization_id=$1', [f.scope.organizationId])
    expect(events.rows.filter((e) => e.details.recordKind === 'review_signal')).toHaveLength(1)
  })
})
