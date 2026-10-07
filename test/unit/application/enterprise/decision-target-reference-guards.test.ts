import { describe, expect, it, vi } from 'vitest'
import {
  decisionEvidenceDataKind,
  resolveDecisionTargetReferences,
} from '@/application/enterprise/decision-target-access'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { FixedDecisionTargetRevision } from '@/application/enterprise/ports/decision-target-reader'
import type { EnterpriseFixedCalculationReference } from '@/application/enterprise/ports/fixed-reference-reader'
import type { DecisionTarget } from '@/domain/enterprise/decision-case'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import type { ResourcePoolRevision } from '@/domain/enterprise/resource-pool'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import { decisionTargetRevision } from '@/domain/enterprise/decision-case'
import {
  caseRevision,
  decisionScope as scope,
  decisionPeriod as period,
  makeAlternative,
  metadata,
  uid,
} from '../../domain/enterprise/decision-fixtures'

const resource = (n: number): ResourcePoolRevision => ({
  ...scope,
  ...metadata(n, n + 10000),
  name: '합성 고정 자원',
  lifecycle: 'planned',
  kind: 'software',
  period,
  currency: 'KRW',
  unit: 'item',
  populationId: 'demo-local',
  capacity: null,
  costLines: [],
})
const portfolio = (n: number): PortfolioRevision => ({
  ...scope,
  ...metadata(n, n + 10000),
  name: '합성 고정 조합',
  purpose: '자료 권한 교집합',
  period,
  currency: 'KRW',
  baselineRevisionId: null,
  choices: [],
  selectedChoiceIds: [],
  resourcePoolRevisionIds: [],
  constraints: [],
})
const contract = (n: number): CommercialContractRevision => ({
  ...scope,
  ...metadata(n, n + 10000),
  name: '합성 고정 계약',
  counterparty: '시연 공급자',
  status: 'hypothesis',
  currency: 'KRW',
  effectivePeriod: period,
  publicPriceReleaseId: null,
  executedAt: null,
  renewalNoticeAt: null,
  renewalNoticeTimeZone: null,
  termination: 'unknown',
  recognitionPolicyRevisionId: null,
  paymentEvents: [],
  evidence: [],
})
const target = (source: FixedDecisionTargetRevision): DecisionTarget => {
  const r = source.revision
  if (source.type === 'resource')
    return { ...scope, type: 'resource', resourceId: r.entityId, resourceRevisionId: r.id }
  if (source.type === 'portfolio')
    return { ...scope, type: 'portfolio', portfolioId: r.entityId, portfolioRevisionId: r.id }
  if (source.type === 'contract')
    return { ...scope, type: 'contract', contractId: r.entityId, contractRevisionId: r.id }
  return { ...scope, type: 'service', serviceId: r.entityId, serviceRevisionId: r.id }
}

/** 그래프의 읽기 projection만 모사한다. DB·현재 actor 권한은 별도 실제 HTTP 시험이 검증한다. */
function fixture(sources: readonly FixedDecisionTargetRevision[]) {
  const sourceMap = new Map(sources.map((s) => [s.revision.id, s]))
  const readRevision = vi.fn<NonNullable<EnterpriseReadPorts['decisionTargets']>['readRevision']>(
    async (_, t) => sourceMap.get(decisionTargetRevision(t).revisionId) ?? null,
  )
  const getCase = vi
    .fn<EnterpriseReadPorts['cases']['getRevision']>()
    .mockResolvedValue(caseRevision)
  const listAlternatives = vi
    .fn<EnterpriseReadPorts['cases']['listAlternativeRevisions']>()
    .mockResolvedValue([makeAlternative(6)])
  const getPool = vi.fn(async (_: unknown, id: string) => {
    const source = sourceMap.get(id)
    return source?.type === 'resource' ? source.revision : null
  })
  const getPortfolio = vi.fn(async (_: unknown, id: string) => {
    const source = sourceMap.get(id)
    return source?.type === 'portfolio' ? source.revision : null
  })
  const readCalculationRun = vi.fn<EnterpriseReadPorts['fixedReferences']['readCalculationRun']>()
  const ports = {
    decisionTargets: { readRevision },
    cases: { getRevision: getCase, listAlternativeRevisions: listAlternatives },
    resources: { getRevision: getPool },
    portfolios: { getRevision: getPortfolio },
    fixedReferences: { readCalculationRun },
  } as unknown as EnterpriseReadPorts
  return {
    ports,
    readRevision,
    getCase,
    listAlternatives,
    getPool,
    getPortfolio,
    readCalculationRun,
  }
}
const choice = {
  id: uid(5000),
  caseRevisionId: caseRevision.id,
  alternativeRevisionId: uid(6),
  evaluationRunId: uid(5001),
  evaluationFingerprint: 'a'.repeat(64),
  startsAt: period.start,
  readyAt: null,
  scale: '1',
  laborRoleId: 'demo-labor',
  required: false,
  dependsOnChoiceIds: [],
  exclusiveGroupId: null,
  resourceUsageRevisionIds: [],
}

describe('고정 안건 대상 그래프의 읽기 보호', () => {
  it.each([
    ['organization_invoice', 'billing'],
    ['telemetry', 'measurement'],
    ['labor_record', 'measurement'],
    ['public_benchmark', 'measurement'],
    ['commercial_contract', 'commercial_contract'],
    ['official_price', 'price_contract'],
    ['public_statistics', 'organization_reference'],
    ['user_assumption', 'organization_reference'],
  ])('원천 %s의 보호 자료군을 %s로 해석한다', (kind, expected) => {
    expect(decisionEvidenceDataKind(kind!)).toBe(expected)
  })

  it.each([
    { ...scope, organizationId: uid(999) },
    { ...scope, dataMode: 'customer' as const },
  ])('조직·모드가 다른 service도 reader 호출 전에 숨긴다: %j', async (other) => {
    const f = fixture([])
    await expect(
      resolveDecisionTargetReferences(f.ports, scope, [{ ...caseRevision.targets[0]!, ...other }]),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(f.readRevision).not.toHaveBeenCalled()
  })

  it('같은 조직의 UUID 대소문자는 허용하고 service의 외부 reader는 호출하지 않는다', async () => {
    const f = fixture([])
    expect(
      await resolveDecisionTargetReferences(f.ports, scope, [
        { ...caseRevision.targets[0]!, organizationId: scope.organizationId.toUpperCase() },
      ]),
    ).toEqual([])
    expect(f.readRevision).not.toHaveBeenCalled()
  })

  it('외부 reader가 없으면 최신 자료로 대체하지 않고 닫힌다', async () => {
    const f = fixture([])
    const without = { ...f.ports, decisionTargets: undefined }
    await expect(
      resolveDecisionTargetReferences(without, scope, [
        target({ type: 'resource', revision: resource(10) }),
      ]),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    expect(f.getPool).not.toHaveBeenCalled()
  })

  it.each(['missing', 'wrong_type'])('고정 ID가 %s이면 NOT_FOUND다', async (kind) => {
    const c = contract(10)
    const f = fixture([])
    if (kind === 'wrong_type')
      f.readRevision.mockResolvedValue({ type: 'resource', revision: resource(10) })
    await expect(
      resolveDecisionTargetReferences(f.ports, scope, [target({ type: 'contract', revision: c })]),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('계약의 공개·조직 근거와 자원 원천을 교집합 자료군으로 중복 없이 모은다', async () => {
    const c = {
      ...contract(10),
      evidence: [
        makeAlternative(6).evidence[0]!,
        {
          ...scope,
          scope: 'organization' as const,
          dataType: 'official_price' as const,
          revisionId: uid(81),
          applicabilityRevisionId: uid(82),
        },
      ],
    }
    const line = makeAlternative(6).components[0]!.costLines[0]!
    const r = {
      ...resource(20),
      costLines: ['synthetic_fixture', 'organization_invoice', 'telemetry', 'labor_record'].map(
        (kind) => ({
          ...line,
          provenance: {
            sourceKind: kind as typeof line.provenance.sourceKind,
            syntheticDependency: true,
          },
        }),
      ),
    }
    const sources = [
      { type: 'contract' as const, revision: c },
      { type: 'resource' as const, revision: r },
    ]
    const f = fixture(sources)
    expect(await resolveDecisionTargetReferences(f.ports, scope, sources.map(target))).toEqual([
      {
        kind: 'organization',
        organizationId: scope.organizationId,
        dataKind: 'commercial_contract',
      },
      { kind: 'public' },
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'price_contract' },
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'measurement' },
    ])
  })

  it('같은 고정 자원을 후보·풀·기준 조합에서 반복해도 한 번 읽는다', async () => {
    const r: FixedDecisionTargetRevision = { type: 'resource', revision: resource(20) }
    const base: FixedDecisionTargetRevision = {
      type: 'portfolio',
      revision: { ...portfolio(30), resourcePoolRevisionIds: [r.revision.id] },
    }
    const p: FixedDecisionTargetRevision = {
      type: 'portfolio',
      revision: {
        ...portfolio(40),
        choices: [choice, { ...choice, id: uid(5002) }],
        resourcePoolRevisionIds: [r.revision.id],
        baselineRevisionId: base.revision.id,
      },
    }
    const f = fixture([p, base, r])
    f.getCase.mockResolvedValue({ ...caseRevision, targets: [target(r)] })
    f.listAlternatives.mockResolvedValue([
      {
        ...makeAlternative(6),
        components: [{ ...makeAlternative(6).components[0]!, target: target(r) }],
      },
    ])
    expect(await resolveDecisionTargetReferences(f.ports, scope, [target(p), target(r)])).toEqual([
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
      { kind: 'public' },
    ])
    expect(f.readRevision).toHaveBeenCalledTimes(3)
    expect(f.readRevision).toHaveBeenCalledWith(scope, target(r))
  })

  it.each(['case', 'pool', 'baseline'])(
    '조합의 고정 %s가 없어지면 불완전 권한으로 통과시키지 않는다',
    async (kind) => {
      const p: FixedDecisionTargetRevision = {
        type: 'portfolio',
        revision: {
          ...portfolio(10),
          choices: kind === 'case' ? [choice] : [],
          resourcePoolRevisionIds: kind === 'pool' ? [uid(99)] : [],
          baselineRevisionId: kind === 'baseline' ? uid(99) : null,
        },
      }
      const f = fixture([p])
      if (kind === 'case') f.getCase.mockResolvedValue(null)
      await expect(
        resolveDecisionTargetReferences(f.ports, scope, [target(p)]),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    },
  )

  it('고정 기준 조합의 순환을 중복 참조와 구분해 거부한다', async () => {
    const p: FixedDecisionTargetRevision = {
      type: 'portfolio',
      revision: { ...portfolio(10), baselineRevisionId: uid(10) },
    }
    const f = fixture([p])
    await expect(
      resolveDecisionTargetReferences(f.ports, scope, [target(p)]),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.readRevision).toHaveBeenCalledTimes(1)
  })

  it.each(['economic', 'unclassified'])(
    '대안 실행 참조가 %s이면 보호 자료를 추정하지 않는다',
    async (kind) => {
      const p: FixedDecisionTargetRevision = {
        type: 'portfolio',
        revision: { ...portfolio(10), choices: [choice] },
      }
      const f = fixture([p])
      const alternative = makeAlternative(6)
      const execution =
        kind === 'economic'
          ? {
              kind: 'economic_evaluation_run' as const,
              economicEvaluationRunId: uid(90),
              resultHash: 'a'.repeat(64),
            }
          : {
              kind: 'calculation_run' as const,
              calculationRunId: uid(90),
              scenarioRevisionId: uid(91),
              resultHash: 'a'.repeat(64),
            }
      f.listAlternatives.mockResolvedValue([
        { ...alternative, components: [{ ...alternative.components[0]!, execution }] },
      ])
      f.readCalculationRun.mockResolvedValue({
        dataReferences: [],
        classification: {
          status: 'unclassified',
          reasonCode: 'LEGACY_RUN_CLASSIFICATION_REQUIRED',
        },
      } as unknown as EnterpriseFixedCalculationReference)
      await expect(
        resolveDecisionTargetReferences(f.ports, scope, [target(p)]),
      ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
      expect(f.readCalculationRun).toHaveBeenCalledTimes(kind === 'economic' ? 0 : 1)
    },
  )

  it('분류된 고정 실행의 원천 자료군도 대상 권한 교집합에 포함한다', async () => {
    const p: FixedDecisionTargetRevision = {
      type: 'portfolio',
      revision: { ...portfolio(10), choices: [choice] },
    }
    const f = fixture([p])
    const alternative = makeAlternative(6)
    const execution = {
      kind: 'calculation_run' as const,
      calculationRunId: uid(90),
      scenarioRevisionId: uid(91),
      resultHash: 'a'.repeat(64),
    }
    f.listAlternatives.mockResolvedValue([
      { ...alternative, components: [{ ...alternative.components[0]!, target: null, execution }] },
    ])
    f.readCalculationRun.mockResolvedValue({
      dataReferences: [
        { kind: 'organization', organizationId: scope.organizationId, dataKind: 'measurement' },
        { kind: 'public' },
      ],
      classification: {
        status: 'classified',
        dataMode: 'demo',
        syntheticDependency: true,
        reviewedBindingRevisionIds: [uid(92)],
      },
    } as unknown as EnterpriseFixedCalculationReference)
    expect(await resolveDecisionTargetReferences(f.ports, scope, [target(p)])).toEqual([
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
      { kind: 'public' },
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'measurement' },
    ])
    expect(f.readCalculationRun).toHaveBeenCalledWith(scope, execution)
  })

  it('깊은 기준 참조는64단계에서 닫고 미확인 대상을 더 읽지 않는다', async () => {
    const sources: FixedDecisionTargetRevision[] = Array.from({ length: 65 }, (_, i) => ({
      type: 'portfolio',
      revision: { ...portfolio(100 + i), baselineRevisionId: i < 64 ? uid(101 + i) : null },
    }))
    const f = fixture(sources)
    await expect(
      resolveDecisionTargetReferences(f.ports, scope, [target(sources[0]!)]),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.readRevision).toHaveBeenCalledTimes(64)
  })

  it('1000개를 초과하는 외부 고정 참조는 조회하기 전에 차단한다', async () => {
    const sources: FixedDecisionTargetRevision[] = Array.from({ length: 1001 }, (_, i) => ({
      type: 'resource',
      revision: resource(100 + i),
    }))
    const f = fixture(sources)
    await expect(
      resolveDecisionTargetReferences(f.ports, scope, sources.map(target)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.readRevision).toHaveBeenCalledTimes(1000)
  })
})
