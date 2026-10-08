import { canonicalJson } from '@/application/mappers/canonical-json'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { projectLegacyPlanCostLines } from '@/application/tca/project-legacy-plan-cost-lines'
import { DrizzleCostLedgerRepository } from '@/infrastructure/db/repositories/tca-ledger-repository'
import { DrizzleTcaEvaluationRepository } from '@/infrastructure/db/repositories/tca-evaluation-repository'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { TCA_POLICY_VERSION } from '@/application/tca/documents'
import { readTcaProjectionBindings } from '@/application/tca/fixed-projections'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { DrizzleLegacyPlanProjectionRepository } from '@/infrastructure/db/repositories/legacy-plan-projection-repository'
import { legacyPlanReplayDependencies } from '@/infrastructure/db/repositories/legacy-plan-replay-dependencies'
import { projectionPayloadHash } from '@/infrastructure/persistence/legacy-plan-projection-schema'
import { DrizzleFxRevisionStore } from '@/infrastructure/db/repositories/fx-revision-store'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { buildLegacyPlanProjection } from '@/application/tca/build-legacy-plan-projection'
import { parseLegacyPlanProjection } from '@/infrastructure/persistence/legacy-plan-projection-schema'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleLegacyPlanSourceReader } from '@/infrastructure/db/repositories/legacy-plan-source-reader'
import { createEnterpriseReadPorts } from '@/infrastructure/db/enterprise-unit-of-work'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { DbCatalogMetadata } from '@/infrastructure/db/repositories/db-catalog-metadata'
import { WorkloadMappings } from '@/application/enterprise/use-cases/workload-mappings'
import { replayFixedLegacyPlan } from '@/application/tca/legacy-plan-replay'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
import { createWorkloadMappingFixture } from '../../../support/enterprise-workload-mapping'
import { mappingSource } from '../../../support/workload-mapping-fixtures'
import { SECOND_ORG_ID } from '../../../support/platform-db'

let f: Awaited<ReturnType<typeof createWorkloadMappingFixture>>
beforeEach(async () => {
  f = await createWorkloadMappingFixture()
})
afterEach(async () => {
  await f?.database.close()
})
const reader = () =>
  new DrizzleLegacyPlanSourceReader(f.database.db, createEnterpriseReadPorts(f.database.db))
async function registerAll(limit = Number.POSITIVE_INFINITY) {
  const commands = new WorkloadMappings(f.deps)
  const source = await f.unitOfWork.readSnapshot((tx) =>
    tx.workloadMappings.readScenarioSource(f.scope, {
      projectId: f.project.id,
      scenarioRevisionId: f.saved.revision.id,
    }),
  )
  expect(source).not.toBeNull()
  for (const templateWorkloadId of source!.templateWorkloadIds.slice(0, limit)) {
    await commands.register(f.context, {
      scope: f.scope,
      fields: {
        projectId: f.project.id,
        scenarioRevisionId: f.saved.revision.id,
        expectedScenarioHeadRevisionId: source!.scenarioHeadRevisionId!,
        expectedInputHash: source!.inputHash,
        templateWorkloadId,
        quantity: mappingSource.quantity,
        assumptionReason: '고정 계획의 명시 합성 수량 분류',
      },
    })
  }
  return source!
}
async function snapshot() {
  return (
    await f.database.client.query(
      'select r.input::text,r.input_hash,c.result_document::text,c.result_hash,c.manifest::text from scenario_revisions r join calculation_runs c on c.revision_id=r.id where c.id=$1',
      [f.saved.run.id],
    )
  ).rows
}
describe('실제 구형 실행의 mode 등록 proof reader', () => {
  it('구형 실행에 mode를 자동 붙이지 않고 모든 업무 등록을 요구한다', async () => {
    expect(await reader().readRun(f.scope, f.saved.run.id)).toBeNull()
    const source = await registerAll(1)
    expect(source.templateWorkloadIds.length).toBeGreaterThan(1)
    expect(await reader().readRun(f.scope, f.saved.run.id)).toBeNull()
  })
  it('명시적 전체 demo 등록 뒤만 재현하고 customer·다른 조직으로 전용하지 않는다', async () => {
    const before = await snapshot()
    const registered = await registerAll()
    const fixed = await reader().readRun(f.scope, f.saved.run.id)
    expect(fixed).not.toBeNull()
    expect(fixed!.classifications).toHaveLength(registered.templateWorkloadIds.length)
    expect(
      fixed!.classifications.every(
        (x) => x.quantityBasis === 'declared_assumption' && x.syntheticDependency === true,
      ),
    ).toBe(true)
    expect(await reader().readRun({ ...f.scope, dataMode: 'customer' }, f.saved.run.id)).toBeNull()
    expect(
      await reader().readRun({ ...f.scope, organizationId: SECOND_ORG_ID }, f.saved.run.id),
    ).toBeNull()
    const context = { kind: 'public' as const }
    const replay = await replayFixedLegacyPlan(f.scope, fixed!, 'selected', {
      referenceData: new DbReferenceDataRepository(f.database.db, undefined, context),
      catalogMetadata: new DbCatalogMetadata(f.database.db, context),
      hasher: f.deps.hasher,
      projectionArtifactHash: '2'.repeat(64),
      parseScenario: (raw) => scenarioInputSchema.parse(raw),
      parseResult: parseResultDocument,
    })
    expect(replay.sourceResultHash).toBe(fixed!.run.resultHash)
    expect(replay.nativeMix.periods.length).toBeGreaterThan(0)
    expect(replay.sourceEngineArtifactTag).toBe('development')
    expect(await snapshot()).toEqual(before)
  })
  it('고정 reader 재방문은 원본·등록·감사·멱등을 새로 저장하지 않는다', async () => {
    await registerAll()
    const counts = async () =>
      (
        await f.database.client.query(
          'select (select count(*) from project_workload_registration_revisions) as registrations,(select count(*) from audit_events) as audits,(select count(*) from idempotency_keys) as keys,(select count(*) from calculation_runs) as runs',
        )
      ).rows
    const before = await counts()
    const source = await reader().readRun(f.scope, f.saved.run.id)
    expect(await reader().readRun(f.scope, f.saved.run.id)).toEqual(source)
    expect(await counts()).toEqual(before)
  })
})

describe('고정 계산에서 새로운 원장 출처 proof 생성', () => {
  it('원래 금액·가정·기간·업무 등록을 대사하고 현금일을 미확인으로 유지한다', async () => {
    await registerAll()
    const fixed = (await reader().readRun(f.scope, f.saved.run.id))!
    const deps = {
      referenceData: new DbReferenceDataRepository(f.database.db),
      catalogMetadata: new DbCatalogMetadata(f.database.db),
      hasher: f.deps.hasher,
      projectionArtifactHash: '2'.repeat(64),
      parseScenario: (raw: unknown) => scenarioInputSchema.parse(raw),
      parseResult: parseResultDocument,
    }
    const replay = await replayFixedLegacyPlan(f.scope, fixed, 'selected', deps)
    const periods = replay.nativePeriods.map((p, i) => ({
      periodId: p.periodId,
      nativeMonths: p.months,
      servicePeriod: {
        start: `2026-${String(i + 1).padStart(2, '0')}-01T00:00:00Z`,
        end: `2027-${String(i + 1).padStart(2, '0')}-01T00:00:00Z`,
        timeZone: 'UTC',
      },
      cashDate: null,
      mappingPolicy: 'calendar_months' as const,
      mappingReason: '명시적 합성 계획 기간',
    }))
    const input = {
      id: randomUUID(),
      createdBy: fixed.revision.createdBy,
      createdAt: '2026-10-08T00:00:00Z',
      periods,
    }
    const proof = await buildLegacyPlanProjection(fixed, replay, input, f.deps.hasher)
    expect(proof.rows.length).toBeGreaterThan(0)
    expect(proof.rows.every((r) => r.cashDate === null)).toBe(true)
    expect(
      proof.rows.every((r) =>
        r.classificationRevisionIds.every((id) =>
          proof.classificationRevisions.some((c) => c.id === id),
        ),
      ),
    ).toBe(true)
    expect(parseLegacyPlanProjection(JSON.parse(JSON.stringify(proof)))).toEqual(proof)
    await expect(
      buildLegacyPlanProjection(
        fixed,
        replay,
        {
          ...input,
          periods: periods.map((p) => ({
            ...p,
            servicePeriod: { ...p.servicePeriod, end: '2028-01-01T00:00:00Z' },
          })),
        },
        f.deps.hasher,
      ),
    ).rejects.toThrow()
    await expect(
      buildLegacyPlanProjection(fixed, replay, { ...input, periods: [] }, f.deps.hasher),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(
      buildLegacyPlanProjection(
        fixed,
        replay,
        { ...input, periods: periods.map((p) => ({ ...p, nativeMonths: '999' })) },
        f.deps.hasher,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
})

async function projection() {
  await registerAll()
  const fixed = (await reader().readRun(f.scope, f.saved.run.id))!
  const deps = legacyPlanReplayDependencies(
    f.database.db,
    f.scope,
    fixed.revision.createdBy,
    'process',
  )
  const replay = await replayFixedLegacyPlan(f.scope, fixed, 'selected', deps)
  return buildLegacyPlanProjection(
    fixed,
    replay,
    {
      id: randomUUID(),
      createdBy: fixed.revision.createdBy,
      createdAt: '2026-10-08T00:00:00.000Z',
      periods: replay.nativePeriods.map((p, i) => ({
        periodId: p.periodId,
        nativeMonths: p.months,
        servicePeriod: {
          start: `2026-${String(i + 1).padStart(2, '0')}-01T00:00:00Z`,
          end: `2027-${String(i + 1).padStart(2, '0')}-01T00:00:00Z`,
          timeZone: 'UTC',
        },
        cashDate: null,
        mappingPolicy: 'calendar_months' as const,
        mappingReason: '합성 계획 달력 명시',
      })),
    },
    deps.hasher,
  )
}
describe('정식0039 migration과 계산 원장 출처의 같은 DB transaction', () => {
  it('실제 source 재현·자식 참조를 저장하고 조회가 새 기록을 만들지 않는다', async () => {
    const p = await projection()
    const before = await snapshot()
    await f.database.db.transaction(async (tx) =>
      new DrizzleLegacyPlanProjectionRepository(tx, true).insert(p),
    )
    const repository = new DrizzleLegacyPlanProjectionRepository(f.database.db)
    expect(await repository.getById(f.scope, p.id)).toEqual(p)
    expect(await repository.getById({ ...f.scope, dataMode: 'customer' }, p.id)).toBeNull()
    expect(await repository.getById({ ...f.scope, organizationId: SECOND_ORG_ID }, p.id)).toBeNull()
    expect(await snapshot()).toEqual(before)
    await expect(
      f.database.client.query(
        'update tca_legacy_plan_projections set payload_hash=$1 where id=$2',
        ['0'.repeat(64), p.id],
      ),
    ).rejects.toMatchObject({ code: 'P0001' })
    expect(await repository.getById(f.scope, p.id)).toEqual(p)
  })
  it('row 금액과 record hash를 함께 위조해도 원래 계산 source에서 복원해 거부한다', async () => {
    const p = await projection()
    const row = p.rows.find((r) => r.calculation.cost.status === 'calculated')!
    const forged = {
      ...p,
      rows: p.rows.map((r) =>
        r === row
          ? {
              ...r,
              calculation: {
                ...r.calculation,
                cost: {
                  status: 'calculated' as const,
                  value: Money.of(Decimal.parse('999999'), p.calculationCurrency),
                },
              },
            }
          : r,
      ),
    }
    const corrupt = { ...forged, payloadHash: projectionPayloadHash(forged) }
    await expect(
      f.database.db.transaction(async (tx) =>
        new DrizzleLegacyPlanProjectionRepository(tx, true).insert(corrupt),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      (await f.database.client.query('select id from tca_legacy_plan_projections')).rows,
    ).toHaveLength(0)
  })
  it('저장 실패는 proof·rows·classification을 함께 rollback한다', async () => {
    const p = await projection()
    await expect(
      f.database.db.transaction(async (tx) => {
        await new DrizzleLegacyPlanProjectionRepository(tx, true).insert(p)
        throw new Error('atomic audit failure')
      }),
    ).rejects.toThrow('atomic audit failure')
    for (const name of [
      'tca_legacy_plan_projections',
      'tca_legacy_projection_rows',
      'tca_legacy_projection_classifications',
    ])
      expect(
        (
          await f.database.client.query<{ count: number }>(
            'select count(*)::integer as count from ' + name,
          )
        ).rows[0]!.count,
      ).toBe(0)
  })
  it('계획 보관 뒤 과거 고정 proof는 유지하고 신규 처리만 거부한다', async () => {
    const p = await projection()
    await f.database.db.transaction(async (tx) =>
      new DrizzleLegacyPlanProjectionRepository(tx, true).insert(p),
    )
    await f.database.client.query(
      "update projects set status='archived',archived_by=$2,archived_at=$3 where id=$1",
      [p.projectId, p.createdBy, p.createdAt],
    )
    const repository = new DrizzleLegacyPlanProjectionRepository(f.database.db)
    expect(await repository.getById(f.scope, p.id)).toEqual(p)
    await expect(repository.requireCurrentProcessing(p, p.createdBy)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })
})

describe('원래 비용 요소 → 원장 → TC3 저장의 strict bridge', () => {
  it.each([false, true])(
    'fixed plan elements retain original currency and fixed FX=%s',
    async (convert) => {
      const p = await projection(),
        selected = p.periods[0]!
      const meta = () => ({
        organizationId: p.organizationId,
        dataMode: p.dataMode,
        id: randomUUID(),
        entityId: randomUUID(),
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: p.createdAt,
        createdBy: p.createdBy,
      })
      const fxId = randomUUID()
      const reportingCurrency = convert
        ? p.calculationCurrency === 'KRW'
          ? 'USD'
          : 'KRW'
        : p.calculationCurrency
      const fxPayload = {
        from: p.calculationCurrency,
        to: reportingCurrency,
        rate: '2',
        asOf: '2026-10-05',
        provider: 'ECB' as const,
      }
      if (convert)
        await new DrizzleFxRevisionStore(f.database.db).addVerified([
          {
            id: fxId,
            scope: { kind: 'public' },
            logicalKey: 'fx:' + fxPayload.from + ':' + fxPayload.to,
            payload: fxPayload,
            contentHash: await f.deps.hasher.sha256Hex(canonicalJson(fxPayload)),
            evidenceIds: [],
            createdBy: { kind: 'system', source: 'catalog_cron' },
            createdAt: new Date('2026-10-05T00:00:00Z'),
          },
        ])
      const rawBoundary: CostBoundaryRevision = {
        ...meta(),
        target: {
          type: 'project',
          projectId: p.projectId,
          workloadIds: p.classificationRevisions.map((c) => c.projectWorkloadId),
        },
        period: selected.servicePeriod,
        reportingCurrency,
        recognitionBasis: 'period_cost',
        taxonomyVersion: 'tca-taxonomy/1',
        taxPolicy: 'reported',
        fxPolicyRevisionId: convert ? fxId : null,
        allocationPolicyRevisionId: null,
        categoryScope: TCA_CATEGORIES.map((categoryId) => ({
          categoryId,
          status: p.rows.some((r) => r.categoryId === categoryId) ? 'included' : 'not_applicable',
          reason: p.rows.some((r) => r.categoryId === categoryId)
            ? null
            : '이 고정 구형 계획의 명시적 범위 밖',
          ownerRole: 'plan_owner',
        })),
        expectedInputs: [],
      }
      const boundary = { ...rawBoundary, payloadHash: computeTcaRevisionHash(rawBoundary) }
      const fixedFx = convert
        ? await new DrizzleCostLedgerRepository(f.database.db).readFxReference(p, fxId)
        : null
      if (convert)
        await expect(
          projectLegacyPlanCostLines(p, boundary, [selected.periodId], {
            uuid: randomUUID,
            createdBy: p.createdBy,
            createdAt: p.createdAt,
            hasher: f.deps.hasher,
          }),
        ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
      const lines = await projectLegacyPlanCostLines(p, boundary, [selected.periodId], {
        uuid: randomUUID,
        createdBy: p.createdBy,
        createdAt: p.createdAt,
        hasher: f.deps.hasher,
        fixedFx,
      })
      expect(lines.every((line) => line.fx?.revisionId === (convert ? fxId : undefined))).toBe(true)
      expect(lines.map((line) => line.originalAmount)).toEqual(
        p.rows
          .filter((row) => row.source.periodId === selected.periodId)
          .map((row) => row.calculation.cost),
      )
      const rawLedger: CostLedgerRevision = { ...meta(), boundaryRevisionId: boundary.id, lines }
      const ledger = { ...rawLedger, payloadHash: computeTcaRevisionHash(rawLedger) }
      const fixed = await reader().readRun(f.scope, p.sourceRunId)
      const document = await f.database.db.transaction(async (tx) => {
        const proofs = new DrizzleLegacyPlanProjectionRepository(tx, true)
        await proofs.insert(p)
        const repo = new DrizzleCostLedgerRepository(tx, true)
        await repo.insertLedger({
          id: ledger.entityId,
          organizationId: p.organizationId,
          dataMode: p.dataMode,
          currentRevisionId: null,
          generation: 0,
          createdBy: p.createdBy,
          createdAt: p.createdAt,
          updatedAt: p.createdAt,
        })
        await repo.insertBoundaryRevision(boundary)
        for (const line of lines) await repo.insertCostLineRevision(line)
        expect(
          await repo.saveLedgerRevision(p, {
            revision: ledger,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }),
        ).toBe(true)
        const projectionBindings = await readTcaProjectionBindings(proofs, lines)
        const result = await evaluateTca(
          {
            boundary,
            ledger,
            projectionBindings,
            input: {
              ...scenarioInputSchema.parse(fixed!.revision.input),
              schemaVersion: 7,
              tca: {
                organizationId: p.organizationId,
                dataMode: p.dataMode,
                boundaryRevisionId: boundary.id,
                boundaryHash: boundary.payloadHash,
                ledgerRevisionId: ledger.id,
                ledgerHash: ledger.payloadHash,
                policyVersion: TCA_POLICY_VERSION,
                outcomeDefinitionRevisionId: null,
                outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
              },
            },
          },
          f.deps.hasher,
        )
        await new DrizzleTcaEvaluationRepository(tx, true).insert({
          organizationId: p.organizationId,
          dataMode: p.dataMode,
          id: randomUUID(),
          document: result,
          createdBy: p.createdBy,
          createdAt: p.createdAt,
        })
        return result
      })
      expect(document.inputManifest.projectionBindings).toHaveLength(lines.length)
      expect(
        document.inputManifest.projectionBindings!.every(
          (b) =>
            b.source.documentHash === p.sourceDocumentHash &&
            b.source.manifestHash === p.sourceManifestHash &&
            b.classifications.every((c) =>
              p.classificationRevisions.some((r) => r.id === c.id && r.hash === c.hash),
            ),
        ),
      ).toBe(true)
      const record = (
        await f.database.client.query<{ id: string }>('select id from tca_evaluations')
      ).rows[0]!
      expect(
        (await new DrizzleTcaEvaluationRepository(f.database.db).getById(p, record.id))!.document,
      ).toEqual(document)
      expect(
        (await f.database.client.query('select id from tca_cost_line_revisions')).rows,
      ).toHaveLength(lines.length)
      expect(document.result.syntheticDependency).toBe(true)

      const commands = new TcaEvaluations({
        unitOfWork: new DrizzleEnterpriseUnitOfWork(f.database.db),
        hasher: f.deps.hasher,
        ids: { next: randomUUID },
        capabilities: enterpriseCapabilities({ tca: true }),
        currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
      })
      expect(await commands.preview(f.context, document.scenario)).toEqual(document)
      const restoredView = await commands.read(f.context, p, record.id)
      expect(restoredView.access).toBe('available')
      expect(restoredView.document).toEqual(document)
      await f.database.client.query(
        "update projects set status='archived',archived_by=$2,archived_at=$3 where id=$1",
        [p.projectId, p.createdBy, p.createdAt],
      )
      expect((await commands.read(f.context, p, record.id)).document).toEqual(document)
      await expect(commands.preview(f.context, document.scenario)).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      })
      expect(
        (await new DrizzleTcaEvaluationRepository(f.database.db).getById(p, record.id))!.document,
      ).toEqual(document)
    },
  )
})
