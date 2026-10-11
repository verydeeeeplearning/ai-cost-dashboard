import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DecisionAnalysisGraphs } from '@/presentation/enterprise/decision-analysis-graphs'
import { decisionAnalysisGraphsFixture } from '../../../support/decision-analysis-graphs'
describe('홈에서 고정 비용 추이 재사용', () => {
  it('실제 G01만 표시하고 분석 시작·G02·G05 패널을 만들지 않습니다', async () => {
    const docs = await decisionAnalysisGraphsFixture()
    render(
      <DecisionAnalysisGraphs
        costGraphs={docs.costGraphs}
        sensitivity={null}
        job={null}
        startAvailable={{ cost_graphs: false, sensitivity: false }}
        onStart={vi.fn()}
        onCheckAccess={vi.fn(async () => {})}
        alternativeName={() => '대안'}
        display="trend_only"
      />,
    )
    expect(screen.getByRole('region', { name: '비용 추이' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '비용 추이·변화 분석' })).toBeNull()
    expect(screen.queryByRole('region', { name: '비용 변화 요인' })).toBeNull()
    expect(screen.queryByRole('region', { name: '전환 조건 자료 대기' })).toBeNull()
  })
  it('홈에서도 현재 권한 검사가 거부되면 고정 근거 drawer를 열지 않습니다', async () => {
    const docs = await decisionAnalysisGraphsFixture(),
      check = vi.fn(async () => {
        throw new Error('접근 거부')
      })
    render(
      <DecisionAnalysisGraphs
        costGraphs={docs.costGraphs}
        sensitivity={null}
        job={null}
        startAvailable={{ cost_graphs: false, sensitivity: false }}
        onStart={vi.fn()}
        onCheckAccess={check}
        alternativeName={() => '대안'}
        display="trend_only"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '관측 청구 비용 근거' }))
    await screen.findByRole('alert')
    expect(check).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
