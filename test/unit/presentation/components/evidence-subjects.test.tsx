import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { EvidenceDrawer } from '@/presentation/components/evidence-drawer'
import { evidenceSubjectNames } from '@/presentation/view-models/evidence-subject-names'
import { mixFixture } from '../../../support/presentation'

describe('근거 입력 이름', () => {
  it('기간·업무 ID와 모델 구성의 파생 ID를 기간·업무 이름으로 표시한다', async () => {
    const { overview, view } = await mixFixture()
    render(
      <EvidenceDrawer
        title="합계 근거"
        names={evidenceSubjectNames(overview)}
        record={view.record}
        onClose={vi.fn()}
        sections={[
          {
            heading: '누적',
            cost: view.selected.cumulative,
            evidence: [
              {
                formulaId: 'tco.cumulative',
                inputs: [
                  { name: 'annual:Y1', value: '10' },
                  { name: 'tokens:analysis', value: '100' },
                  { name: 'tokens:analysis-routed-2', value: '50' },
                ],
                assumptions: [],
              },
            ],
          },
        ]}
      />,
    )
    expect(screen.getByRole('rowheader', { name: '기간 비용 (1년차)' })).toBeInTheDocument()
    const workloadName = overview.workloads.find((w) => w.workloadId === 'analysis')!.name
    expect(screen.getByRole('rowheader', { name: `토큰 (${workloadName})` })).toBeInTheDocument()
    expect(
      screen.getByRole('rowheader', { name: `토큰 (${workloadName} · 분담 요청)` }),
    ).toBeInTheDocument()
    for (const id of ['(Y1)', '(analysis)', '(analysis-routed-2)'])
      expect(screen.getByRole('dialog')).not.toHaveTextContent(id)
  })
})
