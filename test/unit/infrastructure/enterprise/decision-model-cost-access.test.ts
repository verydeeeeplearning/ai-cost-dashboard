import { describe, expect, it, vi } from 'vitest'
import { DecisionModelCostAccess } from '@/infrastructure/enterprise/decision-model-cost-access'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { HydrateDecisionSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-sensitivity'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'

const id = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`
const scope = { organizationId: id(201), dataMode: 'demo' as const }
const context = {
  actor: {
    kind: 'user' as const,
    userId: id(101),
    verifiedEmail: null,
    memberships: [],
    platformRoles: [],
  },
  requestId: 'model-access',
  now: new Date('2026-10-11T00:00:00.000Z'),
}
const boundary = { ...scope, id: id(301) } as CostBoundaryRevision
function model(index = 1): DecisionAnalysisModel {
  return {
    ...scope,
    id: id(400 + index),
    payloadHash: 'a'.repeat(64),
    sourceManifestHash: index.toString(16).padStart(64, '0'),
    evaluationFingerprint: 'e'.repeat(64),
    selection: {
      scope,
      caseId: id(501),
      caseRevisionId: id(502),
      evaluationRunId: id(503),
      alternatives: [{ alternativeRevisionId: id(504) }],
    },
  } as unknown as DecisionAnalysisModel
}
function line(fixed: DecisionAnalysisModel): CostLineRevision {
  return {
    ...scope,
    schemaVersion: 4,
    boundaryRevisionId: boundary.id,
    sourceDecisionModel: {
      model: {
        id: fixed.id,
        hash: fixed.payloadHash,
        sourceManifestHash: fixed.sourceManifestHash,
      },
      sourceEvaluation: {
        id: fixed.selection.evaluationRunId,
        fingerprint: fixed.evaluationFingerprint,
      },
      case: { id: fixed.selection.caseId, revisionId: fixed.selection.caseRevisionId },
      alternativeRevisionId: fixed.selection.alternatives[0]!.alternativeRevisionId,
    },
  } as CostLineRevision
}
function setup(models = [model()]) {
  const read = vi.fn(
    async (_scope: unknown, hash: string) =>
      models.find((value) => value.sourceManifestHash === hash) ?? null,
  )
  let tx = { analysisModels: { getByManifestHash: read } } as unknown as EnterpriseReadPorts
  const authorize = vi.fn<HydrateDecisionSensitivity['requireFixedAccess']>(
    async (_context, fixed) => fixed,
  )
  const adapter = new DecisionModelCostAccess({
    ports: () => tx,
    hydrator: { requireFixedAccess: authorize },
  })
  return {
    adapter,
    authorize,
    read,
    tx,
    replaceSnapshot: () => {
      tx = { ...tx }
    },
    fixed: models[0]!,
  }
}
describe('고정 v4 모델 원천의 현재 권리와 유한 부모 DAG', () => {
  it('보고는 별도 원천 목적을 전달하며 일반 읽기 cache로 보고 거부를 우회하지 않습니다', async () => {
    const f = setup(),
      source = line(f.fixed)
    await f.adapter.requireAccess(context, boundary, [source], 'read')
    f.authorize.mockImplementation(async (_context, fixed, _tx, purpose) => {
      if (purpose === 'internal_report') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return fixed
    })
    await expect(
      f.adapter.requireAccess(context, boundary, [source], 'internal_report'),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    f.authorize.mockResolvedValue(f.fixed)
    await f.adapter.requireAccess(context, boundary, [source], 'internal_report')
    expect(f.authorize).toHaveBeenLastCalledWith(context, f.fixed, f.tx, 'internal_report')
  })
  it('동일 snapshot의 중복 모델 검사는 재사용하고 actor/purpose/새 snapshot은 분리한다', async () => {
    const f = setup(),
      source = line(f.fixed)
    await f.adapter.requireAccess(context, boundary, [source, source], 'read')
    await f.adapter.requireAccess(context, boundary, [source], 'read')
    expect(f.authorize).toHaveBeenCalledTimes(1)
    await f.adapter.requireAccess(context, boundary, [source], 'process')
    await f.adapter.requireAccess(
      { ...context, actor: { ...context.actor, userId: id(102) } },
      boundary,
      [source],
      'read',
    )
    f.replaceSnapshot()
    await f.adapter.requireAccess(context, boundary, [source], 'read')
    expect(f.authorize).toHaveBeenCalledTimes(4)
  })
  it('현재 권리 거부·잘못된 false 반환은 성공 cache로 남기지 않는다', async () => {
    const f = setup(),
      source = line(f.fixed)
    f.authorize.mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(
      f.adapter.requireAccess(context, boundary, [source], 'process'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    f.authorize.mockResolvedValueOnce(false as unknown as DecisionAnalysisModel)
    await expect(
      f.adapter.requireAccess(context, boundary, [source], 'process'),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await f.adapter.requireAccess(context, boundary, [source], 'process')
    expect(f.authorize).toHaveBeenCalledTimes(3)
  })
  it('모델 부재·부모 평가/안건/대안/경계 불일치는 최신 평가 조회 없이 거부한다', async () => {
    const f = setup(),
      source = line(f.fixed)
    const corruptions = [
      { ...source, boundaryRevisionId: id(999) },
      {
        ...source,
        sourceDecisionModel: {
          ...source.sourceDecisionModel!,
          sourceEvaluation: { ...source.sourceDecisionModel!.sourceEvaluation, id: id(999) },
        },
      },
      {
        ...source,
        sourceDecisionModel: {
          ...source.sourceDecisionModel!,
          case: { ...source.sourceDecisionModel!.case, revisionId: id(999) },
        },
      },
      {
        ...source,
        sourceDecisionModel: { ...source.sourceDecisionModel!, alternativeRevisionId: id(999) },
      },
      line(model(999)),
    ]
    for (const value of corruptions)
      await expect(
        f.adapter.requireAccess(context, boundary, [value], 'read'),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.authorize).not.toHaveBeenCalled()
  })
  it('A→B→A 순환과 32단계 초과는 유한하게 거부한다', async () => {
    const models = Array.from({ length: 33 }, (_, index) => model(index + 1)),
      f = setup(models)
    f.authorize.mockImplementation(async (ctx, fixed) => {
      const next = fixed.id === models[0]!.id ? models[1]! : models[0]!
      await f.adapter.requireAccess(ctx, boundary, [line(next)], 'read')
      return fixed
    })
    await expect(
      f.adapter.requireAccess(context, boundary, [line(models[0]!)], 'read'),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    f.authorize.mockImplementation(async (ctx, fixed) => {
      const index = models.indexOf(fixed)
      if (models[index + 1])
        await f.adapter.requireAccess(ctx, boundary, [line(models[index + 1]!)], 'read')
      return fixed
    })
    await expect(
      f.adapter.requireAccess(context, boundary, [line(models[0]!)], 'read'),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('독립 concurrent 호출은 같은 검사를 기다리고 순환으로 오인하지 않는다', async () => {
    const f = setup()
    await Promise.all([
      f.adapter.requireAccess(context, boundary, [line(f.fixed)], 'read'),
      f.adapter.requireAccess(context, boundary, [line(f.fixed)], 'read'),
    ])
    expect(f.authorize).toHaveBeenCalledTimes(1)
  })
})
