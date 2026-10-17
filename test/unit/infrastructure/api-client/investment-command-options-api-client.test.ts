import { describe, expect, it, vi } from 'vitest'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { InvestmentCommandOptionsApiClient } from '@/infrastructure/api-client/investment-command-options-api-client'
import { decisionPortfolioUiFixture, uid } from '../../../support/decision-portfolio-ui'
const fixture = () => {
  const seed = decisionPortfolioUiFixture(),
    portfolio = { ...seed, current: { ...seed.current, matchesAuthorizedEvaluation: false } },
    scope = { organizationId: portfolio.organizationId, dataMode: portfolio.dataMode }
  const value = {
    ...scope,
    portfolio,
    actions: Object.fromEntries(
      ['select', 'approve', 'reserve', 'link', 'release'].map((key) => [
        key,
        { allowed: false, reasonCode: 'READ_ONLY' },
      ]),
    ),
    approvalBases: [],
    budgetTargets: [],
  }
  const request = vi.fn().mockResolvedValue(value),
    api = new PlatformApiClient({ getToken: async () => null })
  api.request = request
  return {
    value,
    scope,
    portfolioId: portfolio.portfolio.identity.id,
    evaluation: {
      id: portfolio.evaluation!.id,
      fingerprint: portfolio.evaluation!.document.fingerprint,
    },
    request,
    client: new InvestmentCommandOptionsApiClient(api),
  }
}
describe('고정 투자 평가의 명령 후보 API client', () => {
  it('정확한 평가·fingerprint·mode query와 취소 신호로 현재 후보만 조회합니다', async () => {
    const f = fixture(),
      signal = new AbortController().signal
    expect(await f.client.read(f.scope, f.portfolioId, f.evaluation, signal)).toEqual(f.value)
    const [path, options] = f.request.mock.calls[0]!
    expect(path).toBe(
      `/api/organizations/${f.scope.organizationId}/enterprise/views/portfolios/${f.portfolioId}/command-options?dataMode=${f.scope.dataMode}&evaluationId=${f.evaluation.id}&fingerprint=${f.evaluation.fingerprint}`,
    )
    expect(options).toEqual({ signal })
  })
  it('다른 조직·평가 문맥과 잘못된 pin은 반환하지 않습니다', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({ ...f.value, organizationId: uid(999) })
    await expect(f.client.read(f.scope, f.portfolioId, f.evaluation)).rejects.toThrow(
      'INVESTMENT_COMMAND_CONTEXT',
    )
    await expect(
      f.client.read(f.scope, f.portfolioId, { ...f.evaluation, fingerprint: 'invalid' }),
    ).rejects.toThrow('INVESTMENT_COMMAND_CONTEXT')
    expect(f.request).toHaveBeenCalledTimes(1)
  })
  it('서버 금액이 number로 변환되면 안전하게 거절합니다', async () => {
    const f = fixture()
    f.request.mockResolvedValueOnce({
      ...f.value,
      budgetTargets: [
        {
          projectId: uid(901),
          baselineId: uid(902),
          projectName: '합성 예산',
          periodMappingRevisionId: uid(903),
          allowed: true,
          amount: { amount: 9007199254740993, currency: 'KRW' },
        },
      ],
    })
    await expect(f.client.read(f.scope, f.portfolioId, f.evaluation)).rejects.toThrow(
      'INVESTMENT_COMMAND_CONTEXT',
    )
  })
})
