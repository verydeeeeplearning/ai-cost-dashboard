import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DecisionInvestmentCommands } from '@/app/enterprise/decision-investment-commands'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { decisionPortfolioUiFixture, uid } from '../../../support/decision-portfolio-ui'

function fixture(writeFailure = 0) {
  const seed = decisionPortfolioUiFixture()
  const portfolio = { ...seed, current: { ...seed.current } }
  portfolio.current = {
    ...portfolio.current,
    authorization: null,
    budget: null,
    matchesAuthorizedEvaluation: false,
  }
  const evaluation = {
    id: portfolio.evaluation!.id,
    fingerprint: portfolio.evaluation!.document.fingerprint,
  }
  const target = {
    projectId: uid(901),
    projectName: '합성 고객상담 개선',
    baselineId: uid(902),
    periodMappingRevisionId: uid(903),
    amount: { amount: '9007199254740993.25', currency: 'KRW' },
    period: portfolio.portfolio.revision.period,
    budgetBasis: 'cash',
    allowed: true,
    reasonCode: null,
  }
  const options = {
    organizationId: portfolio.organizationId,
    dataMode: portfolio.dataMode,
    portfolio,
    actions: Object.fromEntries(
      ['select', 'approve', 'reserve', 'link', 'release'].map((name) => [
        name,
        { allowed: true, reasonCode: null },
      ]),
    ),
    approvalBases: [
      {
        basis: 'cash',
        cost: { status: 'calculated', value: target.amount },
        allowed: true,
        reasonCode: null,
      },
    ],
    budgetTargets: [target],
  }
  const writes: { path: string; body: Record<string, unknown>; key: string | undefined }[] = []
  let deny = false
  const request = vi.fn(
    async (
      path: string,
      input?: {
        method?: string
        body?: Record<string, unknown>
        idempotencyKey?: string
        signal?: AbortSignal
      },
    ) => {
      if (deny) throw new PlatformApiError(403, { code: 'FORBIDDEN' })
      if (path.includes('/command-options?')) return structuredClone(options)
      if (input?.method === 'POST') {
        writes.push({ path, body: input.body!, key: input.idempotencyKey })
        if (writes.length === 1 && writeFailure)
          throw new PlatformApiError(writeFailure, {
            code: writeFailure === 409 ? 'REVISION_CONFLICT' : 'INTERNAL_ERROR',
          })
        if (path.endsWith('/decisions')) {
          const decision = {
            organizationId: portfolio.organizationId,
            dataMode: portfolio.dataMode,
            id: uid(910),
            portfolioRevisionId: portfolio.evaluation!.portfolioRevisionId,
            evaluationRunId: evaluation.id,
            fingerprint: evaluation.fingerprint,
            disposition: 'selected',
            selectedChoiceIds: [],
            reason: input.body!.reason,
            recordedAt: '2026-10-11T00:00:00Z',
            recordedBy: uid(1),
            supersedesRecordId: input.body!.expectedCurrentDecisionId,
          }
          portfolio.current = {
            ...portfolio.current,
            decision: decision as never,
            matchesSelectedEvaluation: true,
          }
          return decision
        }
        if (path.endsWith('/authorizations')) {
          const authorization = {
            organizationId: portfolio.organizationId,
            dataMode: portfolio.dataMode,
            id: uid(911),
            portfolioRevisionId: portfolio.evaluation!.portfolioRevisionId,
            evaluationRunId: evaluation.id,
            fingerprint: evaluation.fingerprint,
            limit: { amount: '9007199254740994.25', currency: 'KRW' },
            budgetBasis: input.body!.budgetBasis,
            reason: input.body!.reason,
            conditions: input.body!.conditions,
            period: portfolio.portfolio.revision.period,
            approvedAt: '2026-10-11T00:00:00Z',
            approvedBy: uid(1),
            supersedesAuthorizationId: null,
          }
          portfolio.current = {
            ...portfolio.current,
            authorization: authorization as never,
            matchesAuthorizedEvaluation: true,
          }
          return authorization
        }
        const prior = portfolio.current.budget?.links.at(-1)
        const link = {
          organizationId: portfolio.organizationId,
          dataMode: portfolio.dataMode,
          id: uid(920 + writes.length),
          allocationId: input.body!.allocationId,
          authorizationId: portfolio.current.authorization!.id,
          portfolioRevisionId: portfolio.current.authorization!.portfolioRevisionId,
          amount: input.body!.command === 'reserve' ? target.amount : prior!.amount,
          period: target.period,
          budgetBasis: target.budgetBasis,
          status:
            input.body!.command === 'reserve'
              ? 'reserved'
              : input.body!.command === 'link'
                ? 'linked'
                : 'released',
          baseline:
            input.body!.command === 'link'
              ? { ...target, id: target.baselineId, status: 'approved' }
              : null,
          supersedesLinkId: prior?.id ?? null,
          baselineMappingRevisionId:
            input.body!.command === 'link' ? target.periodMappingRevisionId : null,
          baselineMappingEvidenceTargets: [],
        }
        portfolio.current = {
          ...portfolio.current,
          budget: {
            links: [link] as never,
            summary: {
              limit: target.amount,
              remaining: { amount: '0.25', currency: 'KRW' },
              limitUsed: target.amount,
              cashPaid: { amount: '0', currency: 'KRW' },
            },
          },
        }
        return {
          link,
          summary: portfolio.current.budget!.summary,
          baselineMappingRevisionId: link.baselineMappingRevisionId,
        }
      }
      if (path.includes('baseline-mapping-revisions'))
        return {
          ...target,
          organizationId: portfolio.organizationId,
          dataMode: portfolio.dataMode,
          id: target.periodMappingRevisionId,
        }
      if (path.includes('/current-decision')) return portfolio.current.decision
      if (path.includes('/authorizations?')) return portfolio.current.authorization
      if (path.includes('/budget-links?'))
        return {
          authorization: portfolio.current.authorization,
          links: portfolio.current.budget?.links ?? [],
          summary: portfolio.current.budget?.summary ?? null,
        }
      throw new Error(path)
    },
  )
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = request as PlatformApiClient['request']
  return {
    options,
    evaluation,
    writes,
    request,
    deny: () => {
      deny = true
    },
    props: {
      api,
      scope: { organizationId: portfolio.organizationId, dataMode: portfolio.dataMode },
      identityKey: 'session',
      portfolioId: portfolio.portfolio.identity.id,
      evaluation,
      onDenied: vi.fn(),
    },
  }
}
async function confirm(user: ReturnType<typeof userEvent.setup>, button: string, label: string) {
  await user.click(screen.getByRole('button', { name: button }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: label }))
}
describe('고정 투자 평가의 선택·한도 승인·예산 배정 명령', () => {
  it('추가 승인이 막혀도 저장된 승인 기준을 복원하고 기존 예산 연결을 오류로 설명하지 않습니다', async () => {
    const f = fixture(),
      original = decisionPortfolioUiFixture()
    f.options.portfolio.current = {
      ...f.options.portfolio.current,
      authorization: {
        ...original.current.authorization!,
        budgetBasis: 'period_cost',
        evaluationRunId: f.evaluation.id,
        fingerprint: f.evaluation.fingerprint,
      },
      matchesAuthorizedEvaluation: true,
    }
    f.options.approvalBases = ['cash', 'period_cost'].map((basis) => ({
      ...f.options.approvalBases[0]!,
      basis,
      allowed: false,
    }))
    f.options.budgetTargets = f.options.budgetTargets.map(
      (target) => ({ ...target, allowed: false, reasonCode: 'BASELINE_ALREADY_LINKED' }) as never,
    )
    render(<DecisionInvestmentCommands {...f.props} />)
    expect(await screen.findByRole('combobox', { name: '승인 예산 기준' })).toHaveValue(
      'period_cost',
    )
    expect(
      screen.getByText('이미 연결된 예산입니다. 저장된 배정에서 연결 상태를 확인하세요.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('기간 매핑과 프로젝트 승인 예산을 확인한 뒤 다시 조회하세요.'),
    ).toBeNull()
  })
  it('서버 후보를 고르고 선택·승인·예약·연결·해제를 각각 저장·재조회하며 정밀 금액을 보존합니다', async () => {
    const f = fixture(),
      user = userEvent.setup(),
      onSaved = vi.fn()
    render(<DecisionInvestmentCommands {...f.props} onSaved={onSaved} />)
    await screen.findByRole('textbox', { name: '투자 선택 사유' })
    await user.type(screen.getByRole('textbox', { name: '투자 선택 사유' }), '합성 고정 평가 선택')
    await confirm(user, '투자안 선택', '선택 확정')
    await waitFor(() => expect(f.writes).toHaveLength(1))
    await user.type(screen.getByRole('textbox', { name: '승인 한도' }), '9007199254740994.2500')
    await user.type(screen.getByRole('textbox', { name: '한도 승인 사유' }), '합성 비용 한도 승인')
    await confirm(user, '한도 승인', '한도 승인 확정')
    await waitFor(() => expect(f.writes).toHaveLength(2))
    await user.selectOptions(
      screen.getByRole('combobox', { name: '연결할 승인 프로젝트 예산' }),
      f.options.budgetTargets[0]!.baselineId,
    )
    await confirm(user, '예산 배정 예약', '예약 확정')
    await waitFor(() => expect(f.writes).toHaveLength(3))
    await user.selectOptions(
      screen.getByRole('combobox', { name: '저장된 배정' }),
      String(f.writes[2]!.body.allocationId),
    )
    await confirm(user, '승인 예산에 연결', '연결 확정')
    await waitFor(() => expect(f.writes).toHaveLength(4))
    await confirm(user, '배정 해제', '해제 확정')
    await waitFor(() => expect(f.writes).toHaveLength(5))
    expect(f.writes[1]!.body.limit).toEqual({ amount: '9007199254740994.2500', currency: 'KRW' })
    expect(f.writes[2]!.body.amount).toEqual(f.options.budgetTargets[0]!.amount)
    expect(f.writes[3]!.body.periodMappingRevisionId).toBe(
      f.options.budgetTargets[0]!.periodMappingRevisionId,
    )
    expect(f.writes.map((write) => write.body.command)).toEqual([
      undefined,
      undefined,
      'reserve',
      'link',
      'release',
    ])
    expect(
      f.request.mock.calls.filter(([path]) => path.includes('/command-options?')),
    ).toHaveLength(6)
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(5))
    expect(screen.getByText(/남은 승인 한도/)).toHaveTextContent('0.25')
    expect(screen.queryByRole('textbox', { name: /UUID|프로젝트 ID/ })).not.toBeInTheDocument()
  })
  it('409는 초안을 보존하고 명시 재조회 후 새 head로 저장합니다', async () => {
    const f = fixture(409),
      user = userEvent.setup()
    render(<DecisionInvestmentCommands {...f.props} />)
    await user.type(
      await screen.findByRole('textbox', { name: '투자 선택 사유' }),
      '보존할 선택 사유',
    )
    await confirm(user, '투자안 선택', '선택 확정')
    await screen.findByText(/초안을 보존했습니다/)
    expect(screen.getByRole('textbox', { name: '투자 선택 사유' })).toHaveValue('보존할 선택 사유')
    expect(screen.getByRole('button', { name: '투자안 선택' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: '현재 승인·배정 다시 조회' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '투자안 선택' })).toBeEnabled())
    await confirm(user, '투자안 선택', '선택 확정')
    await waitFor(() => expect(f.writes).toHaveLength(2))
    expect(f.writes[0]!.key).not.toBe(f.writes[1]!.key)
  })
  it('500 뒤에는 같은 본문·키를 재전송하고 권한 실패에서 부모 자료 삭제를 요청합니다', async () => {
    const f = fixture(500),
      user = userEvent.setup()
    render(<DecisionInvestmentCommands {...f.props} />)
    await user.type(
      await screen.findByRole('textbox', { name: '투자 선택 사유' }),
      '동일 요청 확인',
    )
    await confirm(user, '투자안 선택', '선택 확정')
    await user.click(await screen.findByRole('button', { name: '같은 요청으로 결과 확인' }))
    await waitFor(() => expect(f.writes).toHaveLength(2))
    expect(f.writes[1]).toEqual(f.writes[0])
    f.deny()
    await user.click(screen.getByRole('button', { name: '현재 승인·배정 다시 조회' }))
    await waitFor(() => expect(f.props.onDenied).toHaveBeenCalledOnce())
    expect(screen.queryByRole('textbox', { name: '투자 선택 사유' })).not.toBeInTheDocument()
  })
  it('저장 뒤 GET 실패는 부모의 비공개 자료를 지웁니다', async () => {
    const f = fixture(),
      user = userEvent.setup()
    const original = f.request.getMockImplementation()!
    f.request.mockImplementation(async (...args) => {
      if (args[0].includes('/command-options?') && f.writes.length > 0)
        throw new PlatformApiError(500, { code: 'INTERNAL_ERROR' })
      return original(...args)
    })
    render(<DecisionInvestmentCommands {...f.props} />)
    await user.type(
      await screen.findByRole('textbox', { name: '투자 선택 사유' }),
      '저장 후 권리 조회',
    )
    await confirm(user, '투자안 선택', '선택 확정')
    await waitFor(() => expect(f.props.onDenied).toHaveBeenCalledOnce())
    expect(
      screen.queryByRole('button', { name: '같은 요청으로 결과 확인' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: '투자 선택 사유' })).not.toBeInTheDocument()
  })
  it('identity 전환 때 이전 요청을 취소하고 늦은 자료와 초안을 버립니다', async () => {
    const f = fixture()
    let resolve!: (value: typeof f.options) => void
    f.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    const view = render(<DecisionInvestmentCommands {...f.props} />)
    await waitFor(() => expect(f.request).toHaveBeenCalledOnce())
    const oldSignal = f.request.mock.calls[0]![1]?.signal
    view.rerender(<DecisionInvestmentCommands {...f.props} identityKey="새 세션" />)
    await screen.findByRole('textbox', { name: '투자 선택 사유' })
    expect(oldSignal?.aborted).toBe(true)
    resolve({
      ...f.options,
      portfolio: {
        ...f.options.portfolio,
        portfolio: {
          ...f.options.portfolio.portfolio,
          revision: { ...f.options.portfolio.portfolio.revision, name: '이전 비공개 투자명' },
        },
      },
    })
    await waitFor(() => expect(screen.queryByText(/이전 비공개 투자명/)).not.toBeInTheDocument())
    expect(screen.getByRole('textbox', { name: '투자 선택 사유' })).toHaveValue('')
    expect(f.props.onDenied).not.toHaveBeenCalled()
  })
  it('고정 fingerprint가 다른 조회 응답은 즉시 거절합니다', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({
      ...f.options,
      portfolio: {
        ...f.options.portfolio,
        evaluation: {
          ...f.options.portfolio.evaluation!,
          document: { ...f.options.portfolio.evaluation!.document, fingerprint: 'f'.repeat(64) },
        },
      },
    })
    render(<DecisionInvestmentCommands {...f.props} />)
    await waitFor(() => expect(f.props.onDenied).toHaveBeenCalledOnce())
    expect(screen.queryByRole('textbox', { name: '승인 한도' })).not.toBeInTheDocument()
  })
  it('선택 평가와 현재 승인이 달라도 서버가 허용한 기존 배정은 해제할 수 있습니다', async () => {
    const f = fixture(),
      user = userEvent.setup(),
      original = decisionPortfolioUiFixture()
    const authorization = { ...original.current.authorization!, portfolioRevisionId: uid(999) }
    const link = {
      organizationId: f.props.scope.organizationId,
      dataMode: f.props.scope.dataMode,
      id: uid(980),
      allocationId: uid(981),
      authorizationId: authorization.id,
      portfolioRevisionId: authorization.portfolioRevisionId,
      amount: { amount: '4000000', currency: 'KRW' },
      period: authorization.period,
      budgetBasis: 'cash',
      status: 'reserved',
      baseline: null,
      supersedesLinkId: null,
      baselineMappingRevisionId: null,
      baselineMappingEvidenceTargets: [],
    }
    f.options.portfolio.current = {
      ...f.options.portfolio.current,
      authorization,
      matchesAuthorizedEvaluation: false,
      budget: { links: [link] as never, summary: original.current.budget!.summary },
    }
    render(<DecisionInvestmentCommands {...f.props} />)
    await user.selectOptions(
      await screen.findByRole('combobox', { name: '저장된 배정' }),
      link.allocationId,
    )
    await confirm(user, '배정 해제', '해제 확정')
    await waitFor(() => expect(f.writes).toHaveLength(1))
    await screen.findByText(/해제 기록을 저장하고 같은 고정 평가를 다시 조회했습니다/)
    expect(f.writes[0]!.body).toMatchObject({
      command: 'release',
      expectedAuthorizationId: authorization.id,
      expectedCurrentLinkId: link.id,
      allocationId: link.allocationId,
    })
    expect(f.props.onDenied).not.toHaveBeenCalled()
  })
})
