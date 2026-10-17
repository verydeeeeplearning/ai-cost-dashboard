import { describe, expect, it, vi } from 'vitest'
import { PlatformError } from '@/application/platform/platform-errors'
import { tcaDecisionInputReferences } from '@/application/tca/decision-input-access'
import { requireTcaEvidenceAccess } from '@/application/tca/evidence-access'
import { requireEnterpriseAccess } from '@/application/enterprise/access'
import { reviewFullAccess } from '@/application/enterprise/use-cases/list-enterprise-reviews'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import { DrizzleEnterpriseReviewReader } from '@/infrastructure/db/repositories/enterprise-review-reader'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { tcaAssumptionLineFieldsSchema } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { fixture, id } from '../../domain/tca/ledger-fixture'

function setup(nestedSupport = false) {
  const { boundary, ledger: original } = fixture()
  const scope = { organizationId: boundary.organizationId, dataMode: boundary.dataMode }
  const pin = {
    sourceId: 'synthetic-feed',
    sourceRecordKey: 'bill',
    sourceRevision: '1',
    payloadHash: 'a'.repeat(64),
  }
  const line: CostLineRevision = {
    ...original.lines[0]!,
    schemaVersion: 3,
    origin: 'organization_record',
    evidence: [],
    sourceDecisionFact: {
      policyVersion: 'decision-fact-costs/1',
      inputFingerprint: 'b'.repeat(64),
      fact: { ...pin, recordId: id(810) },
      mapping: { revisionId: id(811), payloadHash: 'c'.repeat(64) },
      dependencies: [{ ...pin, sourceRecordKey: 'usage', recordId: id(812) }],
      history: [pin],
      limitations: [],
    },
  }
  const billingAndMeasurement = [
    {
      kind: 'organization' as const,
      organizationId: scope.organizationId,
      dataKind: 'billing' as const,
    },
    {
      kind: 'organization' as const,
      organizationId: scope.organizationId,
      dataKind: 'measurement' as const,
    },
  ]
  const validateDecisionFactInputs = vi.fn(
    async (_boundary: CostBoundaryRevision, lines: readonly CostLineRevision[]) =>
      lines.some((value) => value.sourceDecisionFact) ? billingAndMeasurement : [],
  )
  let role: 'admin' | 'viewer' = 'admin'
  const actor = () => ({
    kind: 'user' as const,
    userId: id(2),
    verifiedEmail: null,
    memberships: [{ organizationId: scope.organizationId, roles: [role] }],
    platformRoles: [],
  })
  const currentAccess: EnterpriseCurrentReadAccessReader = {
    requireReadAccess: async (request) => {
      const current = actor()
      requireEnterpriseAccess(current, request.organizationId, request.action, request.references)
      return current
    },
  }
  const context = {
    actor: actor(),
    requestId: 'decision-fact-access',
    now: new Date('2026-10-11T00:00:00Z'),
  }
  const output = (n: number): CostLineRevision => ({
    ...original.lines[0]!,
    id: id(n),
    tags: [`support-charge/1:${id(n + 100)}`],
    sourceLineKey: `support-${n}`,
  })
  const middle = output(820),
    last = output(821)
  const baseLedger = { ...original, id: id(830), lines: [line] }
  const middleLedger = { ...original, id: id(831), lines: [middle] }
  const ledger = { ...original, lines: nestedSupport ? [last] : [line] }
  const policy = { id: id(840), payloadHash: 'a'.repeat(64) }
  const calculation = (
    out: CostLineRevision,
    sourceLedgerId: string,
    dependencies: readonly { id: string; hash: string }[],
  ) => ({
    id: id(Number(out.id.slice(-12)) + 100),
    payloadHash: 'a'.repeat(64),
    outputLine: { id: out.id, hash: out.payloadHash },
    boundary: { id: boundary.id, hash: boundary.payloadHash },
    sourceLedger: { id: sourceLedgerId, hash: original.payloadHash },
    policy,
    dependencyCalculations: dependencies,
  })
  const firstCalculation = calculation(middle, baseLedger.id, [])
  const lastCalculation = calculation(last, middleLedger.id, [
    { id: firstCalculation.id, hash: firstCalculation.payloadHash },
  ])
  // 원천 검증 포트와 고정 문서 로더의 반환을 주입하고 실제 권한·검토 투영 경로를 시험합니다.
  const common = {
    currentAccess,
    inputSnapshots: { getByBoundary: async () => null, requiredReferences: async () => [] },
    evidence: {},
    costLedgers: {
      validateDecisionFactInputs,
      getBoundaryRevision: async () => boundary,
      getLedgerRevision: async (_scope: unknown, revisionId: string) =>
        [ledger, baseLedger, middleLedger].find((value) => value.id === revisionId) ?? null,
      getCostLineRevision: async (_scope: unknown, revisionId: string) =>
        [line, middle, last].find((value) => value.id === revisionId) ?? null,
    },
    supportCharges: {
      getCalculation: async (_scope: unknown, calculationId: string) =>
        [firstCalculation, lastCalculation].find((value) => value.id === calculationId) ?? null,
      getPolicyRevision: async () => policy,
    },
    services: { getById: async () => null },
    tcaEvaluations: {
      getById: async () => ({
        id: id(850),
        createdAt: context.now.toISOString(),
        document: {
          format: 'ai-cost-dashboard/result',
          version: 3,
          engineVersion: 'test',
          inputHash: 'a'.repeat(64),
          resultHash: 'b'.repeat(64),
          fingerprint: 'c'.repeat(64),
          inputManifest: {
            boundaryRevisionId: boundary.id,
            boundaryHash: boundary.payloadHash,
            ledgerRevisionId: ledger.id,
            ledgerHash: ledger.payloadHash,
            costLineRevisions: ledger.lines.map((value) => ({
              id: value.id,
              hash: value.payloadHash,
            })),
            evidenceBindings: [],
          },
          result: { syntheticDependency: true },
        },
      }),
    },
  } as unknown as EnterpriseReadPorts
  const reader = new DrizzleEnterpriseReviewReader({} as PlatformDatabase, common)
  return {
    scope,
    boundary,
    line,
    context,
    common,
    reader,
    currentAccess,
    validateDecisionFactInputs,
    billingAndMeasurement,
    revoke: () => {
      role = 'viewer'
    },
    runId: id(850),
  }
}

describe('고정 fact 비용의 현재 권한과 파생 검토 경로', () => {
  it.each(['read', 'process'] as const)(
    '합성 자료도 %s 시점에 실제 billing·usage 권한을 확인한다',
    async (purpose) => {
      const f = setup()
      expect(
        await requireTcaEvidenceAccess(f.common, f.context, f.boundary, [f.line], purpose),
      ).toEqual([])
      f.revoke()
      await expect(
        requireTcaEvidenceAccess(f.common, f.context, f.boundary, [f.line], purpose),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    },
  )
  it('고정 fact 검증 포트가 없으면 계산·조회에서 허용하지 않는다', async () => {
    const f = setup()
    delete f.common.costLedgers.validateDecisionFactInputs
    await expect(
      requireTcaEvidenceAccess(f.common, f.context, f.boundary, [f.line], 'read'),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
  it.each([false, true])(
    '지원료 재귀 여부 %s에서도 Review·보고서의 현재권한에 원천을 포함한다',
    async (nested) => {
      const f = setup(nested)
      const packet = await f.reader.getFixed(f.scope, 'tca', f.runId)
      expect(packet?.references).toEqual(expect.arrayContaining(f.billingAndMeasurement))
      for (const report of [false, true])
        expect(
          await reviewFullAccess(
            { currentAccess: f.currentAccess, enterpriseReviews: f.reader },
            f.context,
            f.scope,
            packet!,
            report,
            f.context.now,
          ),
        ).toBe(true)
      f.revoke()
      for (const report of [false, true])
        expect(
          await reviewFullAccess(
            { currentAccess: f.currentAccess, enterpriseReviews: f.reader },
            f.context,
            f.scope,
            packet!,
            report,
            f.context.now,
          ),
        ).toBe(false)
    },
  )
  it.each([false, true])(
    'Review 검증 포트가 없으면 직접·지원료(%s) 자료를 반환하지 않는다',
    async (nested) => {
      const f = setup(nested)
      delete f.common.costLedgers.validateDecisionFactInputs
      await expect(f.reader.getFixed(f.scope, 'tca', f.runId)).rejects.toMatchObject({
        code: 'ENGINE_VERSION_UNAVAILABLE',
      })
    },
  )
  it.each(['read', 'process'] as const)(
    '전체 입력에서 제외된 계약도 %s 권한을 검사한다',
    async (purpose) => {
      const f = setup()
      const contract = {
        kind: 'organization' as const,
        organizationId: f.scope.organizationId,
        dataKind: 'commercial_contract' as const,
      }
      const snapshot = {
        ...f.scope,
        boundaryRevisionId: f.boundary.id,
        sourceFingerprint: f.line.sourceDecisionFact!.inputFingerprint,
      }
      f.common.inputSnapshots!.getByBoundary = vi.fn(async () => snapshot as never)
      f.common.inputSnapshots!.requiredReferences = vi.fn(async () => [contract])
      const access = vi.spyOn(f.currentAccess, 'requireReadAccess')
      await requireTcaEvidenceAccess(f.common, f.context, f.boundary, [f.line], purpose)
      expect(access).toHaveBeenCalledWith(
        expect.objectContaining({ references: expect.arrayContaining([contract]) }),
      )
      access.mockImplementation(async (request) => {
        if (
          request.references?.some(
            (ref) => ref.kind === 'organization' && ref.dataKind === 'commercial_contract',
          )
        )
          throw new PlatformError('FORBIDDEN')
        return f.context.actor
      })
      await expect(
        requireTcaEvidenceAccess(f.common, f.context, f.boundary, [f.line], purpose),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    },
  )
  it.each([false, true])(
    '직접·지원료(%s) 검토도 제외된 snapshot 계약 권한을 포함한다',
    async (nested) => {
      const f = setup(nested)
      const contract = {
        kind: 'organization' as const,
        organizationId: f.scope.organizationId,
        dataKind: 'commercial_contract' as const,
      }
      f.common.inputSnapshots!.getByBoundary = vi.fn(
        async () =>
          ({
            ...f.scope,
            boundaryRevisionId: f.boundary.id,
            sourceFingerprint: f.line.sourceDecisionFact!.inputFingerprint,
          }) as never,
      )
      f.common.inputSnapshots!.requiredReferences = vi.fn(async () => [contract])
      const packet = await f.reader.getFixed(f.scope, 'tca', f.runId)
      expect(packet?.references).toEqual(expect.arrayContaining([contract]))
      vi.spyOn(f.currentAccess, 'requireReadAccess').mockImplementation(async (request) => {
        if (
          request.references?.some(
            (ref) => ref.kind === 'organization' && ref.dataKind === 'commercial_contract',
          )
        )
          throw new PlatformError('FORBIDDEN')
        return f.context.actor
      })
      for (const report of [false, true])
        expect(
          await reviewFullAccess(
            { currentAccess: f.currentAccess, enterpriseReviews: f.reader },
            f.context,
            f.scope,
            packet!,
            report,
            f.context.now,
          ),
        ).toBe(false)
    },
  )
  it('대사 v2 비용은 실제 snapshot 부재도 구 원장으로 허용하지 않는다', async () => {
    const f = setup()
    const line = {
      ...f.line,
      sourceDecisionFact: {
        ...f.line.sourceDecisionFact!,
        policyVersion: 'decision-fact-costs/2' as const,
      },
    }
    await expect(
      requireTcaEvidenceAccess(f.common, f.context, f.boundary, [line], 'read'),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('native snapshot reader가 없으면 허용하지 않는다', async () => {
    const f = setup()
    delete (f.common as { inputSnapshots?: unknown }).inputSnapshots
    await expect(
      requireTcaEvidenceAccess(f.common, f.context, f.boundary, [f.line], 'read'),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    await expect(f.reader.getFixed(f.scope, 'tca', f.runId)).rejects.toMatchObject({
      code: 'ENGINE_VERSION_UNAVAILABLE',
    })
  })
  it.each(['boundaryRevisionId', 'sourceFingerprint', 'organizationId', 'dataMode'])(
    'snapshot %s가 다르면 반환하지 않는다',
    async (key) => {
      const f = setup()
      f.common.inputSnapshots!.getByBoundary = vi.fn(
        async () =>
          ({
            ...f.scope,
            boundaryRevisionId: f.boundary.id,
            sourceFingerprint: f.line.sourceDecisionFact!.inputFingerprint,
            [key]: 'wrong',
          }) as never,
      )
      await expect(
        requireTcaEvidenceAccess(f.common, f.context, f.boundary, [f.line], 'read'),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      await expect(f.reader.getFixed(f.scope, 'tca', f.runId)).rejects.toMatchObject({
        code: 'INTEGRITY_VIOLATION',
      })
    },
  )
  it('수동 원장 입력으로 자동 원천 참조를 주입할 수 없다', () => {
    const f = setup(),
      original = fixture().ledger.lines[0]!
    const excluded = new Set([
      'organizationId',
      'dataMode',
      'id',
      'entityId',
      'revisionNo',
      'parentRevisionId',
      'schemaVersion',
      'payloadHash',
      'createdAt',
      'createdBy',
      'boundaryRevisionId',
      'economicEventId',
      'origin',
      'provenance',
      'evidenceLevel',
      'includedInLineId',
    ])
    const fields = {
      ...Object.fromEntries(
        Object.entries(JSON.parse(JSON.stringify(original))).filter(([key]) => !excluded.has(key)),
      ),
      includedInLineKey: null,
    }
    expect(tcaAssumptionLineFieldsSchema.safeParse(fields).success).toBe(true)
    expect(
      tcaAssumptionLineFieldsSchema.safeParse({
        ...fields,
        sourceDecisionFact: f.line.sourceDecisionFact,
      }).success,
    ).toBe(false)
  })
})

describe('고정 입력 snapshot과 참조의 명시적 단일 조회', () => {
  it('batch 포트가 있으면 이중 재현 없이 참조를 받고 다음 호출은 다시 조회합니다', async () => {
    const f = setup()
    const snapshot = {
      ...f.boundary,
      boundaryRevisionId: f.boundary.id,
      sourceFingerprint: 'b'.repeat(64),
    }
    const reference = {
      kind: 'organization' as const,
      organizationId: f.boundary.organizationId,
      dataKind: 'billing' as const,
    }
    const batch = vi.fn(async () => ({ snapshot, references: [reference] }))
    const legacy = vi.fn(async () => snapshot)
    const references = vi.fn(async () => [reference])
    Object.assign(f.common.inputSnapshots!, {
      getByBoundaryWithReferences: batch,
      getByBoundary: legacy,
      requiredReferences: references,
    })
    await expect(
      tcaDecisionInputReferences(f.common, f.boundary, [f.line]),
    ).resolves.toContainEqual(reference)
    await tcaDecisionInputReferences(f.common, f.boundary, [f.line])
    expect(batch).toHaveBeenCalledTimes(2)
    expect(legacy).not.toHaveBeenCalled()
    expect(references).not.toHaveBeenCalled()
    await requireTcaEvidenceAccess(f.common, f.context, f.boundary, [f.line], 'read')
    f.revoke()
    await expect(
      requireTcaEvidenceAccess(f.common, f.context, f.boundary, [f.line], 'read'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(batch).toHaveBeenCalledTimes(4)
    snapshot.sourceFingerprint = 'f'.repeat(64)
    await expect(tcaDecisionInputReferences(f.common, f.boundary, [f.line])).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
})
