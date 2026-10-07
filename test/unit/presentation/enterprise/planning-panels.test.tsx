import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import { ContractTransitionPanel } from '@/presentation/enterprise/contract-transition-panel'
import { DemandPolicyEditor } from '@/presentation/enterprise/demand-policy-editor'
import { RedeploymentPlanEditor } from '@/presentation/enterprise/redeployment-plan-editor'
import { TcDetailPanel } from '@/presentation/enterprise/tc-detail-panel'
import {
  DEFAULT_TRANSITION,
  DEFAULT_DEMAND,
  previewDemoTransition,
  previewDemoDemand,
  previewDemoRedeployment,
} from '@/application/enterprise/demo-planning'
import { DEFAULT_TC_FIELDS, previewDemoTcCost } from '@/application/enterprise/demo-tc-detail'
import type {
  DemoWorkspaceFeedback,
  DemoWorkspaceScope,
} from '@/application/enterprise/dtos/demo-workspace'
function store(scope: DemoWorkspaceScope): DemoWorkspaceFeedback {
  return {
    state: {
      format: 'ai-cost-dashboard/browser-demo-workspace',
      version: 1,
      scope,
      generation: 0,
      documents: [],
    },
    loading: false,
    saving: false,
    error: '',
    message: '',
    save: vi.fn(async () => true),
    reload: vi.fn(async () => {}),
  }
}
describe('독립 계획 패널의 실제 조작 의미', () => {
  it('계약 조건 편집은 고정을 막고 미확인·취소는 저장하지 않는다', async () => {
    const u = userEvent.setup(),
      s = store('CONTRACT-TRANSITION')
    render(
      <ContractTransitionPanel
        store={s}
        initial={DEFAULT_TRANSITION}
        onPreview={previewDemoTransition}
      />,
    )
    await u.click(screen.getByRole('button', { name: '합성 전환 미리보기' }))
    expect(screen.getAllByText('6,100,000원')).toHaveLength(2)
    await u.click(screen.getByRole('button', { name: '전환 조건 고정 · 브라우저' }))
    await u.click(screen.getByRole('button', { name: '취소' }))
    expect(s.save).not.toHaveBeenCalled()
    await u.selectOptions(screen.getByLabelText('합성 해지 조건'), 'unknown')
    expect(screen.getByRole('button', { name: '전환 조건 고정 · 브라우저' })).toBeDisabled()
    await u.click(screen.getByRole('button', { name: '합성 전환 미리보기' }))
    expect(screen.getByText('전환 결과 미산정 · 조건 확인 필요')).toBeInTheDocument()
  })
  it('대체 경로와 품질 미확인을 표시하고 거부·대기량을 임의로 지우지 않는다', async () => {
    const u = userEvent.setup()
    render(
      <DemandPolicyEditor
        store={store('OPS-MONTH')}
        initial={DEFAULT_DEMAND}
        onPreview={previewDemoDemand}
      />,
    )
    await u.selectOptions(screen.getByLabelText('초과 처리 경로'), 'alternative')
    await u.click(screen.getByRole('button', { name: '수요 미리보기' }))
    expect(screen.getByRole('table', { name: '수요 보존 결과' })).toHaveTextContent('5,000건')
    expect(screen.getByText('대체 품질 영향 · 미확인')).toBeInTheDocument()
    await u.clear(screen.getByLabelText('정책 처리 한도'))
    await u.type(screen.getByLabelText('정책 처리 한도'), '-1')
    await u.click(screen.getByRole('button', { name: '수요 미리보기' }))
    expect(screen.getByRole('alert')).toHaveTextContent('0 이상의 정수')
    expect(screen.getByRole('button', { name: '수요 정책 고정 · 브라우저' })).toBeDisabled()
  })
  it('잘못된 역할의 계획은 고정하지 않고 실행·관측을 자동 생성하지 않는다', async () => {
    const u = userEvent.setup(),
      s = store('OPS-MONTH')
    render(<RedeploymentPlanEditor store={s} onPreview={previewDemoRedeployment} />)
    await u.selectOptions(screen.getByLabelText('재투입 역할'), 'engineer')
    await u.click(screen.getByRole('button', { name: '재투입 계획 미리보기' }))
    expect(screen.getByRole('alert')).toHaveTextContent('역할')
    expect(s.save).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '재투입 계획 저장 · 브라우저' })).toBeDisabled()
  })
  it('TC 미확인·0분모·유효값 경계를 유지하고 입력 취소는 저장 기록을 삭제하지 않는다', async () => {
    const u = userEvent.setup(),
      s = store('TC-DETAIL')
    render(
      <TcDetailPanel
        store={s}
        initial={DEFAULT_TC_FIELDS}
        onPreview={previewDemoTcCost}
        technical={null}
        loadError=""
        onReload={() => {}}
      />,
    )
    expect(screen.getByText(/부분합 45,000,000원/)).toBeInTheDocument()
    await u.type(screen.getByLabelText('TC 월 인력비 가정 (원)'), '9000000')
    await u.type(screen.getByLabelText('TC 교육·전환 월 원가 가정 (원)'), '500000')
    await u.click(screen.getByRole('button', { name: 'TC 원장 미리보기' }))
    expect(screen.getByText(/54,500,000원/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Goodput·업무 결과' }))
    await u.clear(screen.getByLabelText('품질·SLO 동시 통과율 (%)'))
    await u.type(screen.getByLabelText('품질·SLO 동시 통과율 (%)'), '0')
    await u.click(screen.getByRole('button', { name: '업무 결과 미리보기' }))
    expect(screen.getByText('미산정 / 고유 동시 통과 건')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'TC 가정 초기값 복원 · 저장 기록 유지' }))
    expect(s.save).not.toHaveBeenCalled()
  })
})
