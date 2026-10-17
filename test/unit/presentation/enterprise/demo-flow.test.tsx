import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }))
import {
  DemoOverviewClient,
  DemoServiceClient,
  DemoComparisonClient,
  DemoEconomicsClient,
  DemoOperationsClient,
  DemoResourceClient,
  DemoContractClient,
  DemoReviewClient,
  DemoActualsClient,
  DemoProductClient,
} from '@/app/enterprise/demo-screen-clients'
import { EnterpriseDemoStateProvider } from '@/app/enterprise/demo-state'
import { PortfolioClient } from '@/app/enterprise/[organizationId]/portfolios/[portfolioId]/portfolio-client'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { ServiceScreen } from '@/presentation/enterprise/service-screen'
import type { ServiceScreenDto } from '@/application/enterprise/dtos/demo-screens'

describe('승인한 전사 11개 화면의 데모 흐름', () => {
  it.each([
    ['전사 현황', DemoOverviewClient],
    ['사내 문서 검색', DemoServiceClient],
    ['사내 문서 검색 실증 대안 비교', DemoComparisonClient],
    ['B 실증 비용 명세', DemoEconomicsClient],
    ['문의 초안 업무 운영', DemoOperationsClient],
    ['공통 평가 기반 S', DemoResourceClient],
    ['B 실증 계약·현금 계획', DemoContractClient],
    ['고정 투자안 검토', DemoReviewClient],
    ['실적 자료와 후속 검토', DemoActualsClient],
    ['AI 상품 제공 조건', DemoProductClient],
  ])('%s 화면은 고유 제목·자료 근거·전사 탐색과 본문을 제공한다', (title, Client) => {
    render(<Client />)
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(screen.queryByText('합성 시연 데이터')).not.toBeInTheDocument()
    const origin = screen.getByText('자료 근거').closest('details')
    expect(origin).not.toHaveAttribute('open')
    expect(origin).toHaveTextContent(
      '예시 입력이며 실제 고객 계약·승인·지급·실현 성과를 뜻하지 않습니다.',
    )
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '결정 현황' })).toHaveAttribute(
      'href',
      '/enterprise/demo',
    )
  })
  it('운영 입력 변경은 실제 공수 재계산이며 불리한 조건도 남긴다', async () => {
    const user = userEvent.setup()
    render(<DemoOperationsClient />)
    const input = screen.getByRole('textbox', { name: '초안 채택률 (%)' })
    await user.clear(input)
    await user.type(input, '60')
    await user.click(screen.getByRole('button', { name: '변경안 미리보기' }))
    const summary = screen.getByRole('region', { name: '예상 결과 (월간)' })
    expect(summary).toHaveTextContent('2,746.7시간')
    expect(summary).toHaveTextContent('시간 증가80시간')
    expect(summary).toHaveTextContent('현금 절감이 아닙니다')
  })
  it('비용 기준 전환은 현금을 기간 원가로 승격하지 않는다', async () => {
    const user = userEvent.setup()
    render(<DemoEconomicsClient />)
    await user.click(screen.getByRole('tab', { name: '기간 원가' }))
    expect(screen.getByRole('region', { name: '기간 원가 · 미산정' })).toHaveTextContent(
      '기간 원가 미산정',
    )
    expect(screen.getByRole('region', { name: '아직 계산할 수 없는 항목' })).toHaveTextContent(
      '부분합 5,000,000원',
    )
  })
  it('계약 전환 조건 미확인을 0원 절감으로 바꾸지 않는다', async () => {
    const user = userEvent.setup()
    render(<DemoContractClient />)
    await user.selectOptions(screen.getByRole('combobox', { name: '전환 시점' }), '2026년 11월')
    await user.click(screen.getByRole('button', { name: '전환 시점 비교' }))
    expect(screen.getByText('전환 현금 차이 미확인')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '전환 시점' })).not.toHaveTextContent('0원 절감')
  })
  it('고정 검토 이유 초안은 승인·저장 성공이 아니며 출력도 같은 조합을 사용한다', async () => {
    const user = userEvent.setup()
    render(<DemoReviewClient />)
    await user.type(
      screen.getByRole('textbox', { name: 'A+C+S의 선택 이유 초안' }),
      '품질 자료를 추가 확인합니다.',
    )
    await user.click(screen.getByRole('button', { name: '조합 선택 이유 기록' }))
    expect(screen.getByText('선택 이유 초안 확인')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '투자 한도 승인 · 조건 확인 필요' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: '출력 미리보기' }))
    const report = screen.getByRole('region', { name: 'AI 투자 검토서' })
    expect(report).toHaveTextContent('10,000,000원')
    expect(report).toHaveTextContent('130시간')
    expect(report).toHaveTextContent('서버 보고서 저장과 내보내기는 연결되지 않았습니다')
  })
  it('상품 분모0과 잘못된 입력은 미산정·오류로 구분하고 이전 평가를 보존한다', async () => {
    const user = userEvent.setup()
    render(<DemoProductClient />)
    const quantity = screen.getByRole('textbox', { name: '예상 유효 완료 (건)' })
    await user.clear(quantity)
    await user.type(quantity, '0')
    await user.click(screen.getByRole('button', { name: '제공 조건 비교' }))
    const summary = screen.getByRole('region', { name: '예상 비용 및 수익' })
    expect(summary).toHaveTextContent('미산정')
    expect(summary).toHaveTextContent('-9,000,000원')
    await user.clear(quantity)
    await user.type(quantity, '-1')
    await user.click(screen.getByRole('button', { name: '제공 조건 비교' }))
    expect(screen.getByRole('alert')).toHaveTextContent('이전 미리보기를 유지')
    expect(summary).toHaveTextContent('-9,000,000원')
  })
  it('하위 화면 왕복은 현재 선택·검색을 유지하고 고정 예시를 자동 채택하지 않는다', async () => {
    const user = userEvent.setup()
    function Route({ other }: { readonly other: boolean }) {
      return (
        <EnterpriseDemoStateProvider>
          {other ? <DemoReviewClient /> : <PortfolioClient />}
        </EnterpriseDemoStateProvider>
      )
    }
    const view = render(<Route other={false} />)
    await user.click(screen.getByTestId('enterprise-load-reference'))
    await user.type(screen.getByTestId('enterprise-candidate-search'), '문서')
    view.rerender(<Route other />)
    view.rerender(<Route other={false} />)
    expect(screen.getByTestId('enterprise-candidate-search')).toHaveValue('문서')
    expect(screen.getByRole('region', { name: '현재 선택안 (A + C + S)' })).toHaveTextContent(
      '10,000,000원',
    )
  })
  it('고객 업무는 합성 설명·숫자·데모 탐색을 자동으로 받지 않는다', () => {
    const dto: ServiceScreenDto = {
      context: {
        title: '고객 업무',
        periodLabel: '기간 미입수',
        dataMode: 'customer',
        actions: { freeze: { reason: '원가 자료 미입수' } },
      },
      id: 'actual-service',
      name: '고객 업무',
      purpose: '업무 목적',
      ownerRole: '업무 책임자',
      definitionStatus: '정의 미입수',
      mappingStatus: '연결 미확인',
      observedStatus: '측정 미입수',
      directCash: null,
      humanHours: null,
      sharedCash: null,
      sharedHumanHours: null,
      linkedCases: [],
    }
    const { container } = render(
      <EnterpriseShell dto={dto.context} activeArea="case">
        <ServiceScreen dto={dto} />
      </EnterpriseShell>,
    )
    expect(container).not.toHaveTextContent('사내 문서 검색')
    expect(container).not.toHaveTextContent('5,000,000')
    expect(container).not.toHaveTextContent('공통 평가 기반 S')
    expect(screen.queryByText('합성 시연 데이터')).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('navigation', { name: '전사 의사결정 메뉴' })).queryAllByRole('link'),
    ).toHaveLength(0)
  })
})
