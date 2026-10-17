import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DecisionPortfolioClient } from '@/app/enterprise/decision-portfolio-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionPortfolioUiFixture } from '../../../support/decision-portfolio-ui'

const fixture = () => {
  const dto = decisionPortfolioUiFixture()
  const request = vi.fn()
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = request
  return {
    dto,
    request,
    props: {
      api,
      scope: { organizationId: dto.organizationId, dataMode: dto.dataMode },
      identityKey: 'session-one',
      portfolioId: dto.portfolio.identity.id,
    },
  }
}
describe('저장된 투자 조합 조회 세션', () => {
  it('목록 다음 페이지에서도 고정 선택을 보존하고 명시 선택을 URL에 전달합니다', async () => {
    const f = fixture(),
      user = userEvent.setup(),
      onSelection = vi.fn()
    const evaluation = f.dto.evaluation!
    f.request
      .mockResolvedValueOnce({
        ...f.dto,
        evaluations: { ...f.dto.evaluations, nextCursor: 'page-two' },
      })
      .mockResolvedValueOnce({
        ...f.dto,
        evaluations: { items: [f.dto.evaluations.items[1]!], nextCursor: null },
      })
      .mockResolvedValueOnce({
        ...f.dto,
        evaluation: null,
        evaluations: { items: [f.dto.evaluations.items[1]!], nextCursor: null },
      })
    render(
      <DecisionPortfolioClient
        {...f.props}
        initialEvaluation={{ id: evaluation.id, fingerprint: evaluation.document.fingerprint }}
        onSelection={onSelection}
      />,
    )
    await user.click(await screen.findByRole('button', { name: '저장 평가 다음 목록' }))
    expect(await screen.findByRole('combobox', { name: '고정 조합 평가' })).toHaveValue(
      evaluation.id,
    )
    expect(f.request.mock.calls[1]![0]).toContain('cursor=page-two')
    expect(f.request.mock.calls[1]![0]).toContain(`evaluationId=${evaluation.id}`)
    await user.selectOptions(screen.getByRole('combobox', { name: '고정 조합 평가' }), '')
    await waitFor(() => expect(onSelection).toHaveBeenLastCalledWith(undefined, undefined))
  })
  it('미선택 목록을 읽고 선택 ID와 같은 지문으로 고정 평가를 조회하며 해제를 지원한다', async () => {
    const f = fixture(),
      user = userEvent.setup()
    f.request
      .mockResolvedValueOnce({ ...f.dto, evaluation: null })
      .mockResolvedValueOnce(f.dto)
      .mockResolvedValueOnce({ ...f.dto, evaluation: null })
    render(<DecisionPortfolioClient {...f.props} />)
    const select = await screen.findByRole('combobox', { name: '고정 조합 평가' })
    expect(select).toHaveValue('')
    await user.selectOptions(select, f.dto.evaluation!.id)
    expect(
      await screen.findByRole('figure', { name: 'G08 비용 기준별 계획 총액' }),
    ).toBeInTheDocument()
    expect(f.request.mock.calls[1]![0]).toContain(
      `fingerprint=${f.dto.evaluation!.document.fingerprint}`,
    )
    await user.selectOptions(screen.getByRole('combobox', { name: '고정 조합 평가' }), '')
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: '고정 조합 평가' })).toHaveValue(''),
    )
    expect(f.request.mock.calls[2]![0]).not.toContain('evaluationId=')
  })
  it('근거를 열기 전에 현재 권리를 조회하고 실패하면 이전 금액과 drawer를 제거한다', async () => {
    const f = fixture(),
      user = userEvent.setup()
    f.request
      .mockResolvedValueOnce(f.dto)
      .mockResolvedValueOnce(f.dto)
      .mockRejectedValueOnce(new Error('접근 권한 없음'))
    render(
      <DecisionPortfolioClient
        {...f.props}
        initialEvaluation={{
          id: f.dto.evaluation!.id,
          fingerprint: f.dto.evaluation!.document.fingerprint,
        }}
      />,
    )
    const figure = await screen.findByRole('figure', { name: 'G08 비용 기준별 계획 총액' })
    await user.click(within(figure).getByRole('button', { name: '고정 원천·제약 근거 보기' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '현재 권한으로 다시 조회' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('접근 권한 없음')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('11,000,000 KRW')).not.toBeInTheDocument()
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
  })
  it('같은 평가 ID라도 다른 원천 지문이면 금액을 표시하지 않는다', async () => {
    const f = fixture()
    f.request.mockResolvedValue(f.dto)
    render(
      <DecisionPortfolioClient
        {...f.props}
        initialEvaluation={{ id: f.dto.evaluation!.id, fingerprint: 'f'.repeat(64) }}
      />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('고정 원천')
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
  })
  it('session 전환 후 이전 조회의 늦은 응답을 버린다', async () => {
    const f = fixture()
    let finish!: (value: typeof f.dto) => void
    f.request
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )
      .mockResolvedValueOnce({ ...f.dto, evaluation: null })
    const mounted = render(
      <DecisionPortfolioClient
        {...f.props}
        initialEvaluation={{
          id: f.dto.evaluation!.id,
          fingerprint: f.dto.evaluation!.document.fingerprint,
        }}
      />,
    )
    await waitFor(() => expect(f.request).toHaveBeenCalledOnce())
    mounted.rerender(<DecisionPortfolioClient {...f.props} identityKey="session-two" />)
    expect(await screen.findByRole('combobox', { name: '고정 조합 평가' })).toHaveValue('')
    finish(f.dto)
    await waitFor(() => expect(screen.queryByRole('figure')).not.toBeInTheDocument())
  })
})
