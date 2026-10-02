import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ResultCostDto } from '@/application/dtos/result-document'
import type {
  ComparisonAmountDto,
  ComparisonDetailDto,
  ComparisonSummaryDto,
  PriceRefreshResultDto,
  PriceUpdatesDto,
} from '@/application/platform/dtos/comparisons'
import {
  ComparisonDetailView,
  ComparisonList,
  PriceUpdatesPanel,
} from '@/presentation/components/platform/comparisons'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'

const PROJECT_ID = '00000000-0000-4000-8000-000000000401'
const BASE_RUN = '00000000-0000-4000-8000-000000000701'
const TARGET_RUN = '00000000-0000-4000-8000-000000000702'

function cost(
  amount: string | null,
  status: ResultCostDto['status'] = 'calculated',
): ResultCostDto {
  return {
    status,
    amount,
    currency: amount === null ? null : 'USD',
    original: null,
    reasonCode:
      status === 'calculated' ? null : status === 'unknown' ? 'MISSING_PRICE' : 'NOT_APPLICABLE',
    missingFields: [],
    knownPartial: null,
  }
}
function amounts(baseline: string, target: string, difference: string): ComparisonAmountDto {
  return {
    baseline: cost(baseline),
    target: cost(target),
    difference: cost(difference),
    changeRate: { status: 'calculated', value: '0.1' },
  }
}
const updates: PriceUpdatesDto = {
  currentReleaseId: 'catalog-2026-10',
  items: [
    {
      scenarioId: 's-1',
      scenarioName: '전사 기본안',
      revisionId: 'r-1',
      revisionNumber: 3,
      releaseId: 'catalog-2026-09',
      changedOptionIds: ['api-a'],
      discontinuedOptionIds: [],
      otherChanges: [],
      canRefresh: true,
    },
    {
      scenarioId: 's-2',
      scenarioName: '중단 대안 시나리오',
      revisionId: 'r-2',
      revisionNumber: 1,
      releaseId: 'catalog-2026-09',
      changedOptionIds: [],
      discontinuedOptionIds: ['api-old'],
      otherChanges: ['exchange_rate'],
      canRefresh: false,
    },
  ],
}
function refreshResult(overrides: Partial<PriceRefreshResultDto['comparison']> = {}) {
  return {
    scenario: { id: 's-3', projectId: PROJECT_ID, name: '전사 기본안 (새 가격)' },
    revision: { id: 'r-3' },
    run: { id: TARGET_RUN },
    unchanged: false,
    matchesClient: null,
    comparison: {
      kind: 'price_refresh',
      dimensions: ['price'],
      sourceRunId: BASE_RUN,
      engineBaselineRunId: null,
      baselineRunId: BASE_RUN,
      targetRunId: TARGET_RUN,
      issues: [],
      ...overrides,
    },
  } as unknown as PriceRefreshResultDto
}
const summaries: ComparisonSummaryDto[] = [
  {
    id: 'c-1',
    projectId: PROJECT_ID,
    kind: 'deployment_options',
    title: '배포 방식 비교',
    baselineRunId: BASE_RUN,
    runCount: 2,
    createdAt: '2026-09-30T01:00:00.000Z',
  },
]
const runs = [
  { id: BASE_RUN, label: '전사 기본안 · 개정 1' },
  { id: TARGET_RUN, label: '자체 호스팅안 · 개정 1' },
]
function detail(overrides: Partial<ComparisonDetailDto> = {}): ComparisonDetailDto {
  return {
    id: 'c-1',
    projectId: PROJECT_ID,
    kind: 'price_refresh',
    title: null,
    baselineRunId: BASE_RUN,
    createdAt: '2026-09-30T01:00:00.000Z',
    runs: [
      {
        runId: BASE_RUN,
        position: 0,
        isBaseline: true,
        scenarioId: 's-1',
        scenarioName: '전사 기본안',
        revisionId: 'r-1',
        revisionNumber: 1,
      },
      {
        runId: TARGET_RUN,
        position: 1,
        isBaseline: false,
        scenarioId: 's-3',
        scenarioName: '전사 기본안 (새 가격)',
        revisionId: 'r-3',
        revisionNumber: 1,
      },
    ],
    referenceFingerprints: [BASE_RUN, TARGET_RUN].map((runId, index) => ({
      runId,
      calculationKey: `run-${index}`,
      engineVersion: '1.3.0',
      catalogReleaseId: `catalog-${index}`,
      publicReleaseId: `catalog-${index}`,
      contractReleaseId: null,
      assumptionHash: 'a'.repeat(64),
      demandHash: 'd'.repeat(64),
      resultHash: 'e'.repeat(64),
    })),
    result: {
      currency: 'USD',
      targets: [
        {
          runId: TARGET_RUN,
          dimensions: ['price'],
          periods: [{ periodId: 'y1', label: '1년 차', ...amounts('1000', '1100', '100') }],
          cumulative: {
            baseline: cost('0'),
            target: cost(null, 'unknown'),
            difference: cost(null, 'unknown'),
            changeRate: { status: 'not_applicable', reasonCode: 'ZERO_BASELINE' },
          },
          workloads: [
            {
              workloadId: 'chat',
              baselineOptionId: 'api-a',
              targetOptionId: 'api-a',
              status: 'compared',
              difference: cost('50'),
            },
            {
              workloadId: 'agent',
              baselineOptionId: 'api-b',
              targetOptionId: null,
              status: 'option_missing',
              difference: null,
            },
            {
              workloadId: 'analysis',
              baselineOptionId: 'api-c',
              targetOptionId: 'api-c',
              status: 'not_estimated',
              difference: cost(null, 'unknown'),
            },
          ],
        },
      ],
    },
    resultHash: 'f'.repeat(64),
    ...overrides,
  }
}

describe('가격 변경 알림(3-6)', () => {
  it('바뀐 대안과 중단 대안, 가격 외 변경을 구분하고, 중단 대안이 있으면 복제를 막는다', () => {
    // Arrange and Act
    render(
      <PriceUpdatesPanel
        updates={updates}
        canWrite
        onRefresh={vi.fn()}
        onSaveComparison={vi.fn()}
      />,
    )

    // Assert
    const table = screen.getByRole('table', { name: '가격 변경 알림' })
    const rows = within(table).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('전사 기본안')
    expect(rows[1]).toHaveTextContent('api-a')
    expect(within(rows[1]!).getByRole('button', { name: '새 가격으로 복제' })).toBeEnabled()
    expect(rows[2]).toHaveTextContent('api-old')
    expect(rows[2]).toHaveTextContent('환율')
    expect(within(rows[2]!).getByRole('button', { name: '새 가격으로 복제' })).toBeDisabled()
    expect(rows[2]).toHaveTextContent('중단한 대안이 있어 복제할 수 없다.')
  })

  it('알림이 없으면 현재 공개 가격 버전을 표시한다', () => {
    // Act
    render(
      <PriceUpdatesPanel
        updates={{ currentReleaseId: 'catalog-2026-10', items: [] }}
        canWrite
        onRefresh={vi.fn()}
        onSaveComparison={vi.fn()}
      />,
    )

    // Assert
    expect(screen.getByText(/가격이 바뀐 시나리오가 없다/)).toHaveTextContent('catalog-2026-10')
    expect(screen.queryByRole('table', { name: '가격 변경 알림' })).not.toBeInTheDocument()
  })

  it('조회 권한만 있으면 복제 버튼을 표시하지 않는다', () => {
    // Act
    render(
      <PriceUpdatesPanel
        updates={updates}
        canWrite={false}
        onRefresh={vi.fn()}
        onSaveComparison={vi.fn()}
      />,
    )

    // Assert
    expect(screen.queryByRole('button', { name: '새 가격으로 복제' })).not.toBeInTheDocument()
    expect(screen.getByText('가격 갱신 복제는 편집자 역할이 필요하다.')).toBeInTheDocument()
  })

  it('복제 뒤 가격 효과를 표시하고, 비교를 저장한다', async () => {
    // Arrange
    const result = refreshResult()
    const onRefresh = vi.fn(async () => result)
    const onSaveComparison = vi.fn(async () => undefined)
    render(
      <PriceUpdatesPanel
        updates={updates}
        canWrite
        onRefresh={onRefresh}
        onSaveComparison={onSaveComparison}
      />,
    )

    // Act
    fireEvent.click(screen.getAllByRole('button', { name: '새 가격으로 복제' })[0]!)
    await screen.findByText('가격 효과')
    fireEvent.click(screen.getByRole('button', { name: '비교 저장' }))

    // Assert
    expect(onRefresh).toHaveBeenCalledWith(updates.items[0])
    await waitFor(() => expect(onSaveComparison).toHaveBeenCalledWith(result))
    expect(screen.getByRole('link', { name: '전사 기본안 (새 가격)' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}/scenarios/s-3`,
    )
  })

  it('가격 외 조건도 바뀌면 여러 조건 변경으로 표시하고, 가격 효과로 표시하지 않는다', async () => {
    // Arrange
    const onRefresh = vi.fn(async () =>
      refreshResult({
        kind: 'mixed_change',
        dimensions: ['price', 'assumption'],
        issues: [{ code: 'NON_PRICE_CHANGE', details: { dimensions: ['assumption'] } }],
      }),
    )
    render(
      <PriceUpdatesPanel
        updates={updates}
        canWrite
        onRefresh={onRefresh}
        onSaveComparison={vi.fn()}
      />,
    )

    // Act
    fireEvent.click(screen.getAllByRole('button', { name: '새 가격으로 복제' })[0]!)

    // Assert
    expect(await screen.findByText('전체 전망 차이')).toBeInTheDocument()
    expect(screen.getByText(/차이를 가격 효과로만 해석할 수 없다/)).toBeInTheDocument()
    expect(screen.queryByText('가격 효과')).not.toBeInTheDocument()
  })

  it('비교할 수 없는 결과는 사유를 표시하고 비교 저장을 막는다', async () => {
    // Arrange
    const onRefresh = vi.fn(async () =>
      refreshResult({ issues: [{ code: 'INCOMPLETE_RESULT', details: {} }] }),
    )
    render(
      <PriceUpdatesPanel
        updates={updates}
        canWrite
        onRefresh={onRefresh}
        onSaveComparison={vi.fn()}
      />,
    )

    // Act
    fireEvent.click(screen.getAllByRole('button', { name: '새 가격으로 복제' })[0]!)

    // Assert
    expect(
      await screen.findByText('미산정 비용이나 완료하지 못한 실행이 있어 비교할 수 없다.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '비교 저장' })).toBeDisabled()
  })

  it('복제에 실패해도 이전 결과를 유지하고 오류를 표시한다', async () => {
    // Arrange
    const onRefresh = vi
      .fn<() => Promise<PriceRefreshResultDto>>()
      .mockResolvedValueOnce(refreshResult())
      .mockRejectedValueOnce(
        new PlatformApiError(409, { code: 'CONFLICT', message: '다른 저장과 충돌했다.' }),
      )
    render(
      <PriceUpdatesPanel
        updates={updates}
        canWrite
        onRefresh={onRefresh}
        onSaveComparison={vi.fn()}
      />,
    )
    const button = screen.getAllByRole('button', { name: '새 가격으로 복제' })[0]!
    fireEvent.click(button)
    await screen.findByText('가격 효과')

    // Act
    fireEvent.click(button)

    // Assert
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('가격 효과')).toBeInTheDocument()
  })
})

describe('저장 비교 목록(3-6)', () => {
  it('저장한 비교를 종류·이름·실행 수와 함께 표시한다', () => {
    // Act
    render(
      <ComparisonList
        projectId={PROJECT_ID}
        projectName="도입 검토"
        comparisons={summaries}
        runs={runs}
        canWrite
        onCreate={vi.fn()}
      />,
    )

    // Assert
    const table = screen.getByRole('table', { name: '저장 비교' })
    expect(within(table).getByRole('link', { name: '배포 방식 비교' })).toHaveAttribute(
      'href',
      '/comparisons/c-1',
    )
    expect(table).toHaveTextContent('배포 방식 비교')
    expect(table).toHaveTextContent('실행 2개')
  })

  it('기준 실행과 비교 실행을 골라 비교를 만든다', async () => {
    // Arrange
    const onCreate = vi.fn(async () => undefined)
    render(
      <ComparisonList
        projectId={PROJECT_ID}
        projectName="도입 검토"
        comparisons={[]}
        runs={runs}
        canWrite
        onCreate={onCreate}
      />,
    )
    const create = screen.getByRole('button', { name: '비교 만들기' })
    expect(create).toBeDisabled()

    // Act
    fireEvent.change(screen.getByLabelText('비교 이름'), { target: { value: '방식 비교' } })
    fireEvent.change(screen.getByLabelText('기준 실행'), { target: { value: BASE_RUN } })
    fireEvent.click(screen.getByRole('checkbox', { name: '자체 호스팅안 · 개정 1' }))
    fireEvent.click(create)

    // Assert
    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledWith({
        kind: 'deployment_options',
        title: '방식 비교',
        baselineRunId: BASE_RUN,
        runIds: [BASE_RUN, TARGET_RUN],
      }),
    )
  })

  it('비교 조건 위반은 실행별 사유를 표시한다', async () => {
    // Arrange
    const onCreate = vi.fn(async () => {
      throw new PlatformApiError(422, {
        code: 'VALIDATION_FAILED',
        message: '입력을 확인한다.',
        details: { issues: [{ code: 'KIND_MISMATCH', details: { runId: TARGET_RUN } }] },
      })
    })
    render(
      <ComparisonList
        projectId={PROJECT_ID}
        projectName="도입 검토"
        comparisons={[]}
        runs={runs}
        canWrite
        onCreate={onCreate}
      />,
    )
    fireEvent.change(screen.getByLabelText('기준 실행'), { target: { value: BASE_RUN } })
    fireEvent.click(screen.getByRole('checkbox', { name: '자체 호스팅안 · 개정 1' }))

    // Act
    fireEvent.click(screen.getByRole('button', { name: '비교 만들기' }))

    // Assert
    expect(
      await screen.findByText(/자체 호스팅안 · 개정 1: 선택한 비교 종류와 실제 변경이 다르다/),
    ).toBeInTheDocument()
  })

  it('조회 권한만 있으면 비교 만들기 양식을 표시하지 않는다', () => {
    // Act
    render(
      <ComparisonList
        projectId={PROJECT_ID}
        projectName="도입 검토"
        comparisons={summaries}
        runs={runs}
        canWrite={false}
        onCreate={vi.fn()}
      />,
    )

    // Assert
    expect(screen.queryByRole('button', { name: '비교 만들기' })).not.toBeInTheDocument()
    expect(screen.getByText('비교를 만들려면, 편집자 역할이 필요하다.')).toBeInTheDocument()
  })
})

describe('저장 비교 상세(3-6)', () => {
  it('비교 행은 최신 시나리오 대신 저장한 실행의 보고서를 연다', () => {
    render(<ComparisonDetailView comparison={detail()} />)
    const table = screen.getByRole('table', { name: '비교 실행' })
    expect(within(table).getByRole('link', { name: '전사 기본안 개정 1' })).toHaveAttribute(
      'href',
      `/calculations/${BASE_RUN}/report`,
    )
    expect(
      within(table).getByRole('link', { name: '전사 기본안 (새 가격) 개정 1' }),
    ).toHaveAttribute('href', `/calculations/${TARGET_RUN}/report`)
  })
  it('기준·대상 실행과 같은 조건·다른 조건, 가격 효과를 표시한다', () => {
    // Act
    render(<ComparisonDetailView comparison={detail()} />)

    // Assert
    const runTable = screen.getByRole('table', { name: '비교 실행' })
    expect(within(runTable).getAllByRole('row')[1]).toHaveTextContent('기준')
    expect(within(runTable).getAllByRole('row')[2]).toHaveTextContent('대상')
    expect(screen.getByText('이름 없음')).toBeInTheDocument()
    expect(screen.getByText('다른 조건: 가격 버전')).toBeInTheDocument()
    expect(
      screen.getByText(/같은 조건: 선택 조합, 사용량 가정, 비용 포함 범위, 계산 엔진/),
    ).toBeInTheDocument()
    expect(screen.getByText('가격 효과')).toBeInTheDocument()
  })

  it('기간·누적 차이에서 미산정과 적용 불가를 금액 0으로 채우지 않는다', () => {
    // Act
    render(<ComparisonDetailView comparison={detail()} />)

    // Assert
    const table = screen.getByRole('table', { name: '전사 기본안 (새 가격) 개정 1의 기간별 차이' })
    const rows = within(table).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('1년 차')
    expect(rows[2]).toHaveTextContent('누적')
    expect(rows[2]).toHaveTextContent('미산정')
    expect(rows[2]).toHaveTextContent('적용 불가')
  })

  it('업무별 차이에서 대안 없음과 미산정을 구분한다', () => {
    // Act
    render(<ComparisonDetailView comparison={detail()} />)

    // Assert
    const table = screen.getByRole('table', { name: '전사 기본안 (새 가격) 개정 1의 업무별 차이' })
    expect(table).toHaveTextContent('비교한 대안이 없다')
    expect(table).toHaveTextContent('금액 미산정')
  })

  it('엔진만 바뀐 비교는 엔진 효과로 표시한다', () => {
    // Arrange
    const base = detail()
    const comparison = detail({
      kind: 'engine_change',
      result: {
        ...base.result,
        targets: [{ ...base.result.targets[0]!, dimensions: ['engine'] }],
      },
    })

    // Act
    render(<ComparisonDetailView comparison={comparison} />)

    // Assert
    expect(screen.getByText('엔진 효과')).toBeInTheDocument()
    expect(screen.queryByText('가격 효과')).not.toBeInTheDocument()
  })
})
