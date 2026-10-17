import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { DecisionAnalysisGraphs } from '@/presentation/enterprise/decision-analysis-graphs'
import {
  costGraphsInput,
  decisionAnalysisGraphsFixture,
} from '../../../support/decision-analysis-graphs'
import { createDecisionCostGraphs } from '@/application/enterprise/decision-cost-graphs'
import { sensitivityHasher } from '../../../support/decision-sensitivity'
import { multiAxisSensitivityDocumentFixture } from '../../../support/decision-multi-axis-sensitivity'

const actions = () => ({
  job: null,
  startAvailable: { cost_graphs: true, sensitivity: true },
  onStart: vi.fn(),
  onCheckAccess: vi.fn(async () => {}),
  alternativeName: (id: string) => (id === 'baseline' ? 'API 구성 개선' : '자체 GPU'),
})
describe('D02 고정 분석 그래프와 작업 상태', () => {
  it('실제 새 임금 문서는 고정한 축과 시나리오 범위를 그래프·표에서 표시합니다', async () => {
    const document = await multiAxisSensitivityDocumentFixture('wage_multiplier')
    render(<DecisionAnalysisGraphs {...actions()} costGraphs={null} sensitivity={document} />)
    const panel = screen.getByRole('region', { name: `${document.result.axisLabel}별 전환 조건` })
    expect(within(panel).getByText(/가로축은 임금 배율/)).toHaveTextContent(
      document.result.axisUnit,
    )
    expect(within(panel).getByText(/확률이나 신뢰구간이 아닙니다/)).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: '표로 보기' }))
    expect(within(panel).getByRole('columnheader', { name: '임금 배율' })).toBeInTheDocument()
    fireEvent.click(within(panel).getAllByRole('button', { name: '근거 보기' })[0]!)
    const details = await screen.findByRole('dialog')
    expect(
      within(details).getByText(
        `임금 배율 원값: ${document.result.points[0]!.inputManifest.values.wageMultiplier}`,
      ),
    ).toBeInTheDocument()
    expect(
      within(details).getByText(
        `수요 원값: ${document.result.points[0]!.inputManifest.values.demand}`,
      ),
    ).toBeInTheDocument()
  })
  it('실제 단일 조합 receipt는 빈 연속 구간에서도 라벨과 독립점으로 표시합니다', async () => {
    const document = await multiAxisSensitivityDocumentFixture('assumption_scenarios', [
      'company-axes-base/1',
    ])
    expect(document.inputManifest.breakpointPolicy.segments).toHaveLength(0)
    render(<DecisionAnalysisGraphs {...actions()} costGraphs={null} sensitivity={document} />)
    const panel = screen.getByRole('region', { name: `${document.result.axisLabel}별 전환 조건` })
    expect(panel.querySelectorAll('polyline')).toHaveLength(0)
    expect(
      within(panel).getAllByRole('button', { name: /기준 가정 비용 근거/ }).length,
    ).toBeGreaterThan(0)
    expect(panel.innerHTML).not.toMatch(/NaN|Infinity/)
  })
  it('고정 모델의 조건부 대입을 그래프·표·현재 접근 상세에서 실제 원인과 구분합니다', async () => {
    const docs = await decisionAnalysisGraphsFixture()
    const raw = costGraphsInput()
    const costGraphs = await createDecisionCostGraphs(
      {
        ...raw,
        waterfall: {
          ...raw.waterfall,
          groups: raw.waterfall.groups.map((group) => ({
            ...group,
            key: 'fixed-model-api',
            factorSources: { ...group.factorSources, cache: [] },
          })),
        },
      },
      sensitivityHasher,
    )
    const props = actions()
    render(<DecisionAnalysisGraphs {...props} {...docs} costGraphs={costGraphs} />)
    const panel = screen.getByRole('region', { name: '비용 변화 요인' })
    expect(within(panel).getByText(/고정 모델과 공개 단가/)).toHaveTextContent(
      '시작·종료 비용은 원래 TCA를 유지',
    )
    fireEvent.click(within(panel).getByRole('button', { name: '표로 보기' }))
    expect(within(panel).getAllByText('고정 모델의 조건부 대입').length).toBeGreaterThan(0)
    fireEvent.click(within(panel).getAllByRole('button', { name: '근거 보기' })[1]!)
    const detail = await screen.findByRole('dialog')
    expect(props.onCheckAccess).toHaveBeenCalled()
    expect(within(detail).getByText(/고정 모델과 공개 단가/)).toHaveTextContent(
      '관측된 실제 원인을 뜻하지 않습니다',
    )
  })

  it('실제 문서의 관측 부분합·전망 미확인·예산 0과 변화 기여·잔차를 표에도 그대로 표시합니다', async () => {
    const docs = await decisionAnalysisGraphsFixture()
    render(<DecisionAnalysisGraphs {...actions()} {...docs} />)
    const trend = screen.getByRole('region', { name: '비용 추이' })
    expect(within(trend).getByText('9,007,199,254,740,993.125 KRW')).toBeTruthy()
    expect(within(trend).getByText('확인된 부분 · 전체 비용 미확인')).toBeTruthy()
    expect(
      within(trend).getByRole('button', { name: '관측 청구 비용 근거' }),
    ).toHaveAccessibleDescription(/9,007,199,254,740,993\.125 KRW.*확인된 부분/)
    expect(within(trend).getByText(/관측·전망·예산을 합산하지 않습니다/)).toBeTruthy()
    expect(trend.querySelector('[data-point="remaining-forecast"] [data-bar]')).toBeNull()
    expect(trend.querySelector('[data-point="budget"] [data-zero="true"]')).toBeTruthy()
    const waterfall = screen.getByRole('region', { name: '비용 변화 요인' })
    expect(within(waterfall).getByText('-700,000 KRW')).toBeTruthy()
    expect(
      within(waterfall).getByRole('button', { name: '캐시 근거' }),
    ).toHaveAccessibleDescription('-700,000 KRW')
    expect(within(waterfall).getByText('미설명 차이')).toBeTruthy()
    expect(within(waterfall).getByText(/인과 효과/)).toBeTruthy()
    fireEvent.click(within(trend).getByRole('button', { name: '표로 보기' }))
    expect(within(trend).getByRole('table', { name: '비용 추이 표' })).toBeTruthy()
    expect(within(trend).getByText('9,007,199,254,740,993.125 KRW')).toBeTruthy()
  })
  it('접근 검사 후 같은 원값과 고정 근거를 열고 Escape로 원래 버튼에 초점을 돌립니다', async () => {
    const docs = await decisionAnalysisGraphsFixture(),
      props = actions()
    let allow: () => void = () => {}
    props.onCheckAccess = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          allow = resolve
        }),
    )
    render(<DecisionAnalysisGraphs {...props} {...docs} />)
    const button = screen.getByRole('button', { name: '관측 청구 비용 근거' })
    button.focus()
    fireEvent.click(button)
    expect(screen.queryByRole('dialog')).toBeNull()
    allow()
    const drawer = await screen.findByRole('dialog')
    expect(within(drawer).getByText('9,007,199,254,740,993.125 KRW')).toBeTruthy()
    expect(within(drawer).getByText(docs.costGraphs.engineArtifactHash)).toBeTruthy()
    expect(within(drawer).getByText('analysis-snapshot-v1')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(button)
  })
  it('현재 접근이 거부되면 이전 문서의 상세를 열지 않습니다', async () => {
    const docs = await decisionAnalysisGraphsFixture(),
      props = actions()
    props.onCheckAccess = vi.fn(async () => {
      throw new Error('현재 접근 거부')
    })
    render(<DecisionAnalysisGraphs {...props} {...docs} />)
    fireEvent.click(screen.getByRole('button', { name: '관측 청구 비용 근거' }))
    await screen.findByRole('alert')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('민감도 선은 증설 구간에서 끊고 미산정 대안은 0점이나 용량 밖 곡선으로 그리지 않습니다', async () => {
    const docs = await decisionAnalysisGraphsFixture(true)
    render(<DecisionAnalysisGraphs {...actions()} {...docs} />)
    const sensitivity = screen.getByRole('region', { name: '수요별 전환 조건' })
    expect(within(sensitivity).getByText(/직접비/)).toBeTruthy()
    expect(within(sensitivity).getByText(/구매 추천/)).toBeTruthy()
    expect(
      sensitivity.querySelectorAll('polyline[data-segment="original-capacity"]').length,
    ).toBeGreaterThan(0)
    expect(
      sensitivity.querySelector(
        'polyline[data-segment="expanded-capacity"][data-alternative="candidate"]',
      ),
    ).toBeNull()
    expect(within(sensitivity).getByText(/구간 경계에서 선을 연결하지 않습니다/)).toBeTruthy()
    fireEvent.click(within(sensitivity).getByRole('button', { name: '표로 보기' }))
    expect(within(sensitivity).getByRole('table', { name: '수요별 고정 비용 표' })).toBeTruthy()
    expect(within(sensitivity).getAllByText('비용 미확인').length).toBeGreaterThan(0)
    expect(within(sensitivity).getAllByText(/경계 한계값/).length).toBeGreaterThan(0)
  })
  it('총액 부분합과 비교 범위 불일치에서 완전한 변화·0원 잔차를 만들지 않습니다', async () => {
    const original = costGraphsInput()
    const input = {
      ...original,
      after: { ...original.after, scopeKey: 'different_boundary' },
      trend: [],
    }
    const costGraphs = await createDecisionCostGraphs(input, sensitivityHasher)
    render(<DecisionAnalysisGraphs {...actions()} costGraphs={costGraphs} sensitivity={null} />)
    const waterfall = screen.getByRole('region', { name: '비용 변화 요인' })
    expect(within(waterfall).getByText(/비교 범위가 달라/)).toBeTruthy()
    expect(within(waterfall).getByText(/미설명 차이를 계산할 수 없습니다/)).toBeTruthy()
    expect(waterfall.querySelector('[data-point="residual"] [data-bar]')).toBeNull()
  })
  it('대기·계산·실패·취소 상태를 실제 작업 상태로 표시하고 시작 기능을 구분합니다', async () => {
    const props = actions()
    const view = render(
      <DecisionAnalysisGraphs
        {...props}
        costGraphs={null}
        sensitivity={null}
        job={{ id: 'job-a', status: 'queued' }}
      />,
    )
    expect(screen.getByRole('status').textContent).toContain('대기')
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(
      screen.getByRole('button', { name: '비용 추이·변화 분석' }).getAttribute('disabled'),
    ).not.toBeNull()
    view.rerender(
      <DecisionAnalysisGraphs
        {...props}
        costGraphs={null}
        sensitivity={null}
        job={{ id: 'job-a', status: 'failed' }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '수요 전환 조건 분석' }))
    expect(props.onStart).toHaveBeenCalledWith('sensitivity')
    view.rerender(
      <DecisionAnalysisGraphs
        {...props}
        costGraphs={null}
        sensitivity={null}
        job={{ id: 'job-b', status: 'running' }}
      />,
    )
    expect(screen.getByRole('status').textContent).toContain('계산')
    view.rerender(
      <DecisionAnalysisGraphs
        {...props}
        costGraphs={null}
        sensitivity={null}
        job={{ id: 'job-b', status: 'cancelled' }}
      />,
    )
    expect(screen.getByRole('status').textContent).toContain('취소')
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('spinbutton')).toBeNull()
  })
  it('대상이 바뀐 뒤 늦은 접근 허용 응답으로 이전 근거를 다시 열지 않습니다', async () => {
    const docs = await decisionAnalysisGraphsFixture(),
      props = actions()
    let allow: () => void = () => {}
    props.onCheckAccess = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          allow = resolve
        }),
    )
    const view = render(
      <DecisionAnalysisGraphs
        {...props}
        {...docs}
        job={{ id: 'previous-job', status: 'completed' }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '관측 청구 비용 근거' }))
    view.rerender(
      <DecisionAnalysisGraphs
        {...props}
        costGraphs={null}
        sensitivity={null}
        job={{ id: 'next-job', status: 'queued' }}
      />,
    )
    allow()
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('9,007,199,254,740,993.125 KRW')).toBeNull()
  })
  it('관측 기준 시각이 없는 숫자는 전체 관측 비용으로 표시하지 않습니다', async () => {
    const docs = await decisionAnalysisGraphsFixture()
    const costGraphs = {
      ...docs.costGraphs,
      result: {
        ...docs.costGraphs.result,
        trend: docs.costGraphs.result.trend.map((p) =>
          p.kind === 'observed'
            ? {
                ...p,
                dataThrough: null,
                amount: p.knownPartial,
                knownPartial: null,
                complete: true,
              }
            : p,
        ),
      },
    }
    render(<DecisionAnalysisGraphs {...actions()} costGraphs={costGraphs} sensitivity={null} />)
    const trend = screen.getByRole('region', { name: '비용 추이' })
    expect(within(trend).getByText('관측 기준 시각 미확인')).toBeTruthy()
    expect(
      trend
        .querySelector('[data-point="observed-partial"] [data-bar]')
        ?.getAttribute('data-partial'),
    ).toBe('true')
    fireEvent.click(within(trend).getByRole('button', { name: '관측 청구 비용 근거' }))
    const drawer = await screen.findByRole('dialog')
    expect(
      within(drawer).getByText('관측 기준 시각이 없어 확인된 부분으로만 표시합니다.'),
    ).toBeTruthy()
  })
  it('민감도 SVG 지점에서 Enter로 근거를 열고 Escape로 같은 지점에 초점을 돌립니다', async () => {
    const docs = await decisionAnalysisGraphsFixture()
    render(<DecisionAnalysisGraphs {...actions()} {...docs} />)
    const point = screen.getByRole('button', { name: 'API 구성 개선 수요 100,000 비용 근거' })
    expect(point).toHaveAccessibleDescription('305,400,000 KRW')
    const boundary = document.querySelector('[data-point-kind="boundary_limit"][role="button"]')!
    expect(boundary).toHaveAccessibleDescription(/경계 한계값 · 실제 적용값 아님/)
    point.focus()
    fireEvent.keyDown(point, { key: 'Enter' })
    const drawer = await screen.findByRole('dialog')
    expect(within(drawer).getByText('305,400,000 KRW')).toBeTruthy()
    const rawPoint = docs.sensitivity.result.points.find(
      (p) => p.value === '100000' && p.kind === 'scenario',
    )!
    expect(within(drawer).getByText(rawPoint.inputManifestHash)).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(point)
  })
  it('고정 기간의 시간대로 날짜를 환산하고 ISO 원값은 접힌 근거에 보존합니다', async () => {
    const docs = await decisionAnalysisGraphsFixture()
    const costGraphs = {
      ...docs.costGraphs,
      result: {
        ...docs.costGraphs.result,
        trend: docs.costGraphs.result.trend.map((p) =>
          p.kind === 'observed'
            ? {
                ...p,
                coveredPeriod: {
                  start: '2026-08-31T15:00:00Z',
                  end: '2026-09-14T15:00:00Z',
                  timeZone: 'Asia/Seoul',
                },
              }
            : p,
        ),
      },
    }
    render(<DecisionAnalysisGraphs {...actions()} costGraphs={costGraphs} sensitivity={null} />)
    const trend = screen.getByRole('region', { name: '비용 추이' })
    expect(
      within(trend).getByRole('button', { name: '관측 청구 비용 근거' }).textContent,
    ).toContain('2026. 09. 01.')
    fireEvent.click(within(trend).getByRole('button', { name: '관측 청구 비용 근거' }))
    const drawer = await screen.findByRole('dialog')
    expect(within(drawer).getByText(/2026\. 09\. 01\. 00:00 ~ 2026\. 09\. 15\. 00:00/)).toBeTruthy()
    expect(within(drawer).getByText('2026-08-31T15:00:00Z').closest('details')?.open).toBe(false)
  })
})
