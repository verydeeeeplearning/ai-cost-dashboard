import { afterEach, describe, expect, it, vi } from 'vitest'
import * as mappingAccess from '@/application/enterprise/evidence-reference-access'
import { ReadInvestmentCommandOptions } from '@/application/enterprise/use-cases/read-investment-command-options'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { decisionPortfolioUiFixture, uid } from '../../../support/decision-portfolio-ui'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'

const mock = vi.hoisted(() => ({ read: vi.fn(), fixed: vi.fn() }))
vi.mock('@/application/enterprise/evidence-reference-access', () => ({
  requireEvidenceReferenceAccess: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/application/enterprise/use-cases/read-decision-portfolio', () => ({
  ReadDecisionPortfolio: class {
    readInSnapshot = mock.read
  },
}))
vi.mock('@/application/enterprise/use-cases/investments', () => ({
  EnterpriseInvestments: class {
    readEvaluationInSnapshot = mock.fixed
  },
}))

function fixture() {
  const view = decisionPortfolioUiFixture()
  const user = {
    kind: 'user' as const,
    userId: uid(1),
    verifiedEmail: null,
    memberships: [{ organizationId: view.organizationId, roles: ['admin' as const] }],
    platformRoles: [],
  }
  const now = new Date('2026-10-11T00:00:00Z')
  const context = { actor: user, requestId: 'command-options', now }
  const input = {
    scope: { organizationId: view.organizationId, dataMode: 'demo' as const },
    portfolioId: view.portfolio.identity.id,
    evaluationId: view.evaluation!.id,
    fingerprint: view.evaluation!.document.fingerprint,
  }
  const mapping = {
    ...view.portfolio.revision,
    id: uid(901),
    entityId: uid(900),
    baselineId: uid(902),
    projectId: uid(903),
    sourceSnapshotHash: 'a'.repeat(64),
    selectedPeriodIds: ['year'],
    budgetBasis: 'period_cost' as const,
    interpretation: '합성 시연의 명시적 기간 해석',
    evidence: [
      {
        scope: 'public' as const,
        dataType: 'user_assumption' as const,
        revisionId: uid(931),
        applicabilityRevisionId: uid(932),
      },
    ],
  }
  const source = {
    projectId: mapping.projectId,
    projectName: '합성 프로젝트',
    baselineId: mapping.baselineId,
    mapping,
    baseline: {
      ...input.scope,
      id: mapping.baselineId,
      projectId: mapping.projectId,
      status: 'approved' as const,
      amount: Money.of(Decimal.parse('1000'), view.portfolio.revision.currency),
      period: mapping.period,
      budgetBasis: mapping.budgetBasis,
    },
    evidenceTargets: [{ type: 'catalog_reference' as const, revisionId: uid(933) }],
  }
  const list = vi.fn().mockResolvedValue([source])
  const access = vi.fn().mockResolvedValue(user)
  const tx = {
    currentAccess: { requireReadAccess: access },
    budgetLinks: { listCurrentProjectBaselines: list },
  } as unknown as EnterpriseReadPorts
  const readSnapshot = vi.fn(async (work: (ports: EnterpriseReadPorts) => Promise<unknown>) =>
    work(tx),
  )
  const deps = {
    unitOfWork: { readSnapshot },
    capabilities: enterpriseCapabilities({ portfolios: true }),
    requestNow: () => now,
  } as unknown as ConstructorParameters<typeof EnterpriseInvestments>[0]
  mock.read.mockReset().mockImplementation(async () => structuredClone(view))
  mock.fixed.mockReset().mockResolvedValue({})
  return { view, user, source, input, context, deps, tx, list, access, readSnapshot }
}

describe('고정 투자 승인·프로젝트 예산 명령 옵션', () => {
  afterEach(() => vi.restoreAllMocks())
  it('금액·매핑·현재 승인 head를 서버 선택 목록으로 제공하고 GET은 쓰지 않습니다', async () => {
    const f = fixture()
    const result = await new ReadInvestmentCommandOptions(f.deps).execute(f.context, f.input)
    expect(result).toMatchObject({
      budgetTargets: [
        {
          projectId: f.source.projectId,
          baselineId: f.source.baselineId,
          periodMappingRevisionId: f.source.mapping.id,
          amount: { amount: '1000', currency: f.source.baseline.amount.currency },
        },
      ],
    })
    expect(f.readSnapshot).toHaveBeenCalledTimes(2)
    expect(f.list).toHaveBeenCalledTimes(2)
    expect(mock.read).toHaveBeenCalledWith(f.context, expect.objectContaining({ limit: 1 }), f.tx)
    expect(mock.fixed).toHaveBeenCalledTimes(2)
  })

  it('매핑이 없거나 기간·통화가 다르면 금액을 재입력하는 연결 옵션을 만들지 않습니다', async () => {
    const f = fixture()
    f.list.mockResolvedValue([
      { ...f.source, mapping: null, baseline: null },
      {
        ...f.source,
        projectId: uid(910),
        baseline: { ...f.source.baseline, amount: Money.of(Decimal.parse('1000'), 'USD') },
      },
    ])
    const result = await new ReadInvestmentCommandOptions(f.deps).execute(f.context, f.input)
    expect(result.budgetTargets).toMatchObject([
      { allowed: false, reasonCode: 'BASELINE_MAPPING_REQUIRED', amount: null },
      { allowed: false, reasonCode: 'COMPARISON_SCOPE_MISMATCH' },
    ])
  })

  it('프로젝트 권한이 없으면 후보를 조회하지 않고 투자 조회를 보존합니다', async () => {
    const f = fixture()
    f.user.memberships[0]!.roles = []
    const result = await new ReadInvestmentCommandOptions(f.deps).execute(f.context, f.input)
    expect(result.budgetTargets).toEqual([])
    expect(f.list).not.toHaveBeenCalled()
    expect(result.actions.approve.allowed).toBe(false)
  })

  it('두 번째 snapshot에서 현재 head가 바뀌면 원래 옵션을 반환하지 않습니다', async () => {
    const f = fixture()
    mock.read.mockResolvedValueOnce(structuredClone(f.view)).mockImplementationOnce(async () => ({
      ...f.view,
      portfolio: {
        ...f.view.portfolio,
        identity: { ...f.view.portfolio.identity, generation: 2 },
      },
    }))
    await expect(
      new ReadInvestmentCommandOptions(f.deps).execute(f.context, f.input),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
  })

  it('두 번째 snapshot에서 현재 권한이 회수되면 자료를 반환하지 않습니다', async () => {
    const f = fixture()
    f.access.mockResolvedValueOnce(f.user).mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(
      new ReadInvestmentCommandOptions(f.deps).execute(f.context, f.input),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('응답 직전의 source 검사에는 새 현재 시각을 전달합니다', async () => {
    const f = fixture()
    const freshTime = new Date('2026-10-11T00:01:00Z')
    await new ReadInvestmentCommandOptions({ ...f.deps, requestNow: () => freshTime }).execute(
      f.context,
      f.input,
    )
    expect(mock.read.mock.calls[0]![0].now).toEqual(f.context.now)
    expect(mock.read.mock.calls[1]![0].now).toEqual(freshTime)
  })

  it('다른 current revision의 과거 평가에는 새 선택·승인·배정 명령을 제공하지 않습니다', async () => {
    const f = fixture()
    mock.read.mockResolvedValue({
      ...f.view,
      portfolio: {
        ...f.view.portfolio,
        identity: { ...f.view.portfolio.identity, currentRevisionId: uid(950) },
      },
    })
    const value = await new ReadInvestmentCommandOptions(f.deps).execute(f.context, f.input)
    expect(value.actions).toMatchObject({
      select: { allowed: false, reasonCode: 'STALE_REVISION' },
      approve: { allowed: false, reasonCode: 'STALE_REVISION' },
      reserve: { allowed: false, reasonCode: 'STALE_REVISION' },
    })
  })

  it('현재 포트폴리오 개정이 바뀌어도 현재 승인과 유효 배정의 명시적 해제를 허용합니다', async () => {
    const f = fixture()
    const budget = f.view.current.budget!
    const reservation = {
      id: uid(961),
      allocationId: uid(962),
      status: 'reserved',
      amount: { amount: '1000', currency: f.source.baseline.amount.currency },
    } as (typeof budget.links)[number]
    mock.read.mockResolvedValue({
      ...f.view,
      portfolio: {
        ...f.view.portfolio,
        identity: { ...f.view.portfolio.identity, currentRevisionId: uid(950) },
      },
      current: { ...f.view.current, budget: { ...budget, links: [reservation] } },
    })
    const value = await new ReadInvestmentCommandOptions(f.deps).execute(f.context, f.input)
    expect(value.actions).toMatchObject({
      reserve: { allowed: false, reasonCode: 'STALE_REVISION' },
      link: { allowed: false },
      release: { allowed: true },
    })
    expect(mock.fixed).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({
        evaluationRunId: f.view.current.authorization!.evaluationRunId,
        fingerprint: f.view.current.authorization!.fingerprint,
      }),
      f.tx,
      'portfolio.approve',
    )
  })

  it.each(['0', '-1'])(
    '프로젝트 예산의 %s원 배정은 연결 가능한 옵션이 아닙니다',
    async (amount) => {
      const f = fixture()
      f.list.mockResolvedValue([
        {
          ...f.source,
          baseline: {
            ...f.source.baseline,
            amount: Money.of(Decimal.parse(amount), f.source.baseline.amount.currency),
          },
        },
      ])
      const value = await new ReadInvestmentCommandOptions(f.deps).execute(f.context, f.input)
      expect(value.budgetTargets[0]).toMatchObject({
        allowed: false,
        reasonCode: 'POSITIVE_BASELINE_AMOUNT_REQUIRED',
      })
    },
  )

  it('기간 매핑의 원천 권리가 부족하면 금액과 매핑 연결을 노출하지 않습니다', async () => {
    const f = fixture()
    vi.spyOn(mappingAccess, 'requireEvidenceReferenceAccess').mockRejectedValue(
      new PlatformError('EVIDENCE_ACCESS_REVOKED'),
    )
    const value = await new ReadInvestmentCommandOptions(f.deps).execute(f.context, f.input)
    expect(value.budgetTargets[0]).toMatchObject({
      allowed: false,
      reasonCode: 'EVIDENCE_ACCESS_REVOKED',
      amount: null,
      periodMappingRevisionId: null,
      period: null,
      budgetBasis: null,
    })
  })
})
