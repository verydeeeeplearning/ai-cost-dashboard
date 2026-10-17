import { afterEach, describe, it, expect, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { createBillingProductionFixture } from '../../../support/billing-production'
import { CompareBillingScope } from '@/application/enterprise/use-cases/compare-billing-scope'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { DrizzleBillingScopeMappingRepository } from '@/infrastructure/db/repositories/billing-scope-mapping-repository'
import { createEnterpriseReadPorts } from '@/infrastructure/db/enterprise-unit-of-work'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { billingRevisionHash } from '@/infrastructure/persistence/billing-scope-mapping-schema'
import { PrepareBillingImport } from '@/application/platform/use-cases/billing/prepare-billing-import'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
let f: Awaited<ReturnType<typeof createBillingProductionFixture>>
afterEach(async () => {
  vi.restoreAllMocks()
  await f?.database.close()
})
async function ready() {
  f = await createBillingProductionFixture()
  const preview = await f.commands.preview(f.context, f.scope.organizationId, 'B-CASH-BASE'),
    mapping = await f.commands.save(
      f.context,
      f.scope.organizationId,
      f.fields([preview.admission.id]),
    )
  await f.confirmation.execute(f.context, preview.import.id, {
    fileHash: preview.import.fileHash,
    expectedCurrentImportIds: [],
  })
  return { preview, mapping }
}
function compare(revision: Awaited<ReturnType<typeof f.commands.save>>['revision']) {
  return new CompareBillingScope(f.deps).execute(f.context, {
    ...f.scope,
    serviceId: revision.serviceId,
    provider: revision.provider,
    externalAccountId: revision.externalAccountId,
    costKind: revision.costKind,
    period: revision.period,
    mappingRevisionId: revision.id,
    join: 'cost_only',
  })
}
describe('정식0045 청구 매핑 저장 경계', () => {
  it('같은 번들 bytes/hash의 기존 legacy import도 서버 admission 없이 demo로 채택하지 않는다', async () => {
    f = await createBillingProductionFixture()
    const fixture = f.deps.fixtureReader.get('B-CASH-BASE'),
      importer = new PrepareBillingImport({
        unitOfWork: new DrizzleUnitOfWork(f.database.db),
        parser: f.deps.parser,
        ids: f.deps.ids,
        hasher: f.deps.hasher,
      }),
      prepared = await importer.prepare({
        organizationId: f.scope.organizationId,
        provider: fixture.provider,
        fileName: 'synthetic-looking-name.csv',
        bytes: fixture.bytes,
      })
    await importer.execute(f.context, prepared)
    await expect(
      f.commands.preview(f.context, f.scope.organizationId, fixture.fixtureId),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect(
      (
        await f.database.client.query<{ n: number }>(
          'select count(*)::int n from enterprise_billing_admissions',
        )
      ).rows[0]!.n,
    ).toBe(0)
  }, 180000)
  it('partial 하루 자료와 tax/credit 중복 위험은 금액0/wholeTCA로 대체하지 않는다', async () => {
    f = await createBillingProductionFixture()
    const partial = await f.commands.preview(f.context, f.scope.organizationId, 'B-CASH-PARTIAL'),
      mapping = await f.commands.save(
        f.context,
        f.scope.organizationId,
        f.fields([partial.admission.id]),
      )
    await f.confirmation.execute(f.context, partial.import.id, {
      fileHash: partial.import.fileHash,
      expectedCurrentImportIds: [],
    })
    expect((await compare(mapping.revision)).costComparison).toMatchObject({
      status: 'unknown',
      reasonCode: 'INCOMPLETE_SCOPE',
      wholeTca: false,
    })
    const taxes = await f.commands.preview(f.context, f.scope.organizationId, 'B-CASH-TAX-CREDIT'),
      taxMapping = await f.commands.save(f.context, f.scope.organizationId, {
        ...f.fields([taxes.admission.id]),
        components: ['charge', 'tax', 'credit'],
        rowRules: [
          { sourceRecordId: 'synthetic-invoice-1', economicEventId: 'synthetic-billing-event-1' },
          { sourceRecordId: 'synthetic-tax-1', economicEventId: 'synthetic-billing-event-1' },
          { sourceRecordId: 'synthetic-credit-1', economicEventId: 'synthetic-billing-event-1' },
        ],
      })
    await f.confirmation.execute(f.context, taxes.import.id, {
      fileHash: taxes.import.fileHash,
      expectedCurrentImportIds: [partial.import.id],
      replace: true,
    })
    expect((await compare(taxMapping.revision)).costComparison.status).toBe('unknown')
  }, 180000)
  it('미확인 고정 비용행은 계획 금액null/PLAN_COST_UNKNOWN을 유지한다', async () => {
    const { preview } = await ready(),
      meta = {
        ...f.line,
        id: randomUUID(),
        entityId: randomUUID(),
        sourceLineKey: 'missing-price',
        originalAmount: unknownCost('PRICE_MISSING', ['price']),
      },
      line = { ...meta, payloadHash: computeTcaRevisionHash(meta) },
      ledgerInput = { ...f.ledger, id: randomUUID(), entityId: randomUUID(), lines: [line] },
      ledger = { ...ledgerInput, payloadHash: computeTcaRevisionHash(ledgerInput) }
    await f.deps.unitOfWork.run(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...f.scope,
        id: ledger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: ledger.createdAt,
        updatedAt: ledger.createdAt,
        createdBy: ledger.createdBy,
      })
      await tx.costLedgers.insertCostLineRevision(line)
      await tx.costLedgers.saveLedgerRevision(f.scope, {
        revision: ledger,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    const mapping = await f.commands.save(f.context, f.scope.organizationId, {
      ...f.fields([preview.admission.id]),
      planLedgerRevisionId: ledger.id,
      selectedCostLineRevisionIds: [line.id],
    })
    expect((await compare(mapping.revision)).costComparison).toMatchObject({
      status: 'unknown',
      reasonCode: 'PLAN_COST_UNKNOWN',
    })
  }, 180000)
  it('현재 source read/process 회수 후 신규 비교/저장은 차단하고 과거 strict 개정은 보존한다', async () => {
    const { preview, mapping } = await ready(),
      a = preview.admission,
      rights = await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.evidence.getRightsRevision({ scope: 'organization', ...f.scope }, a.rights.id),
      )
    expect(rights).not.toBeNull()
    await new ReviewEnterpriseSourceRights({
      uow: f.deps.unitOfWork,
      clock: f.deps.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    }).execute(
      f.context.actor,
      { scope: 'organization', ...f.scope },
      a.source.id,
      { ...rights!, permissions: { ...rights!.permissions, process: 'denied' } },
      { revisionId: a.rights.id, generation: 1 },
    )
    await expect(compare(mapping.revision)).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    const historical = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.billingMappings.revision(f.scope, mapping.revision.id),
    )
    expect(historical).toEqual(mapping.revision)
    await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.billingMappings.validateCurrentSources(mapping.revision, 'read'),
    )
    expect((await f.commands.read(f.context, f.scope, mapping.mappingId)).revision).toEqual(
      mapping.revision,
    )
  }, 180000)
  it('청구 교체·current condition 신호·등록 감사가 모두 같은 transaction에서 rollback/commit한다', async () => {
    const { preview, mapping } = await ready(),
      observations = new Observations({
        unitOfWork: new DrizzleEnterpriseObservationUnitOfWork(f.database.db),
        ids: f.deps.ids,
        hasher: f.deps.hasher,
        capabilities: enterpriseCapabilities({ values: true, measurements: true }),
        measurementParser: new EnterpriseMeasurementParser(),
        revenueParser: new EnterpriseRevenueParser(),
        recordObservationAudit: recordEnterpriseObservationAudit,
      })
    const condition = await observations.revise(f.context, {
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
    const corrected = await f.commands.preview(
        f.context,
        f.scope.organizationId,
        'B-CASH-CORRECTED',
      ),
      before = await snapshot()
    const append = DrizzleAuditLog.prototype.append,
      spy = vi.spyOn(DrizzleAuditLog.prototype, 'append').mockImplementation(async function (
        this: DrizzleAuditLog,
        event,
      ) {
        if (event.action === 'billing.import_confirmed')
          throw new Error('synthetic registered audit failure')
        return append.call(this, event)
      })
    await expect(
      f.confirmation.execute(f.context, corrected.import.id, {
        fileHash: corrected.import.fileHash,
        expectedCurrentImportIds: [preview.import.id],
        replace: true,
      }),
    ).rejects.toThrow()
    expect(await snapshot()).toEqual(before)
    spy.mockRestore()
    await f.confirmation.execute(f.context, corrected.import.id, {
      fileHash: corrected.import.fileHash,
      expectedCurrentImportIds: [preview.import.id],
      replace: true,
    })
    const after = await snapshot()
    expect(after.signals).toBe(before.signals + 1)
    expect(after.workSignals).toBe(before.workSignals + 1)
    expect(after.audits).toBe(before.audits + 3)
    for (const action of [
      'billing.import_confirmed',
      'enterprise.observation.revised',
      'enterprise.work_signal_changed',
    ])
      expect(after.auditActions[action]).toBe((before.auditActions[action] ?? 0) + 1)
    const row = (
      await f.database.db.execute(
        sql`select payload from observation_revisions where record_kind='review_signal'`,
      )
    ).rows[0]!
    expect(row.payload).toMatchObject({
      conditionRevisionId: condition.revision.id,
      state: 'open',
      newEvaluationRunId: null,
      causeKey: `billing-corrected:${preview.import.id}:${corrected.import.id}`,
      syntheticDependency: true,
    })
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.billingMappings.revision(f.scope, mapping.revision.id),
      ),
    ).toEqual(mapping.revision)
  }, 180000)
  it('암호화 backup은 실제 strict reader로 admission/매핑/기존 원장을 복원한다', async () => {
    const { preview, mapping } = await ready(),
      passphrase = 'local-synthetic-billing-production-backup-2026',
      archive = await createPgliteBackup(f.database.client, passphrase),
      payload = decryptBackup(archive, passphrase),
      spy = vi.spyOn(DrizzleBillingScopeMappingRepository.prototype, 'revision')
    expect(await restoreBackup(archive, passphrase)).toEqual(payload.snapshot)
    expect(spy).toHaveBeenCalled()
    const actualTables = await f.database.client.query<{ count: string }>(
      "select count(*)::text as count from information_schema.tables where table_schema='public' and table_type='BASE TABLE'",
    )
    expect(payload.snapshot.tables.filter((t) => t.schema === 'public')).toHaveLength(
      Number(actualTables.rows[0]!.count),
    )
    expect(payload.snapshot.tables.some((t) => t.name === 'enterprise_billing_admissions')).toBe(
      true,
    )
    expect(
      payload.snapshot.tables.find((t) => t.name === 'enterprise_billing_admissions')?.count,
    ).toBe(1)
    expect(preview.admission.origin).toBe('bundled_synthetic_fixture')
    expect(mapping.revision.syntheticDependency).toBe(true)
  }, 180000)
  it('자기일치 미등록 필드 payload는 실제SQL INSERT에서 거부한다', async () => {
    const { mapping } = await ready(),
      poison = {
        ...mapping.revision,
        id: randomUUID(),
        revisionNo: 2,
        parentRevisionId: mapping.revision.id,
        hiddenAmount: '1',
      },
      hash = billingRevisionHash(poison),
      v = { ...poison, payloadHash: hash }
    await expect(
      f.database.db.execute(
        sql`insert into enterprise_billing_mapping_revisions(organization_id,data_mode,id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by,service_id,service_revision_id)values(${v.organizationId},'demo',${v.id},${v.entityId},2,${v.parentRevisionId},1,${v.payloadHash},${JSON.stringify(v)}::jsonb,${v.createdAt},${v.createdBy},${v.serviceId},${v.service.id})`,
      ),
    ).rejects.toThrow()
    expect(
      await new DrizzleBillingScopeMappingRepository(
        f.database.db,
        false,
        createEnterpriseReadPorts(f.database.db),
      ).revision(f.scope, mapping.revision.id),
    ).toEqual(mapping.revision)
  }, 180000)
})
async function snapshot() {
  const rows = await f.database.client.query<{
    heads: unknown
    signals: number
    workSignals: number
    audits: number
    auditActions: Record<string, number>
  }>(
    `select (select jsonb_agg(to_jsonb(h) order by range_start) from billing_dataset_heads h) heads,(select count(*)::int from observation_revisions where record_kind='review_signal') signals,(select count(*)::int from enterprise_work_signal_revisions) "workSignals",(select count(*)::int from audit_events) audits,(select coalesce(jsonb_object_agg(action,n),'{}') from (select action,count(*)::int n from audit_events group by action) a) "auditActions"`,
  )
  return rows.rows[0]!
}
