import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DecisionBaselineNotice } from '@/presentation/enterprise/decision-baseline-notice'
describe('기준안 부족 입력 안내', () => {
  it('후보가 있어도 자동 지정하지 않고 명시 선택을 안내한다', () => {
    const revision = {
      baselineAlternativeRevisionId: null,
      alternativeRevisionIds: ['00000000-0000-4000-8000-000000000201'],
    }
    render(<DecisionBaselineNotice revision={revision} />)
    expect(screen.getByText('비교 기준안으로 사용할 대안을 선택한다.')).toBeVisible()
    expect(screen.getByText(/새 평가 고정을 차단/)).toBeVisible()
    expect(revision.baselineAlternativeRevisionId).toBeNull()
  })
  it('후보가 없으면 대안 추가를 안내하며 명시된 기준안에서는 누락으로 표시하지 않는다', () => {
    const { rerender } = render(
      <DecisionBaselineNotice
        revision={{ baselineAlternativeRevisionId: null, alternativeRevisionIds: [] }}
      />,
    )
    expect(screen.getByText('비교 기준안 대안을 먼저 추가한다.')).toBeVisible()
    rerender(
      <DecisionBaselineNotice
        revision={{
          baselineAlternativeRevisionId: '00000000-0000-4000-8000-000000000201',
          alternativeRevisionIds: ['00000000-0000-4000-8000-000000000201'],
        }}
      />,
    )
    expect(screen.queryByText(/BASELINE_MISSING/)).not.toBeInTheDocument()
  })
})
