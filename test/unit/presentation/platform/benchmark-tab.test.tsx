import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { BenchmarkGroupPageDto } from '@/application/platform/dtos/benchmarks'
import {
  CatalogManagement,
  type CatalogManagementProps,
} from '@/presentation/components/platform/catalog-management'

const RUN = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1/attempts/1'
const page: BenchmarkGroupPageDto = {
  releaseId: 'pub-20260930-abc',
  nextCursor: null,
  items: [
    {
      revisionId: '00000000-0000-4000-8000-000000000901',
      logicalKey: 'benchmark:["minimaxm3","b200"]',
      curveId: '["minimaxm3","b200"]',
      model: 'minimaxm3',
      hardwareId: 'b200',
      framework: 'vllm',
      precision: 'fp8',
      specDecoding: 'mtp',
      disaggregated: true,
      isl: 8192,
      osl: 1024,
      measuredAt: '2026-09-01',
      metrics: {
        interactivity: 'mean_intvty',
        throughput: 'tput_per_gpu',
        unit: 'tokens_per_second_per_gpu',
      },
      selectionRule: 'pareto-frontier/max-64',
      points: [
        { interactivity: '40', throughput: '1500', concurrency: 64 },
        { interactivity: '200', throughput: '100', concurrency: 1 },
      ],
      sourceRowCount: 12,
      dominatedCount: 10,
      reducedCount: 0,
      runUrl: RUN,
      image: null,
      evidenceIds: ['00000000-0000-4000-8000-000000000701'],
    },
  ],
}

function props(overrides: Partial<CatalogManagementProps> = {}): CatalogManagementProps {
  return {
    scopes: [{ id: 'public', label: '공개 가격' }],
    scopeId: 'public',
    onScopeChange: vi.fn(),
    canPublish: true,
    current: null,
    releases: [],
    changeSets: [],
    sources: [],
    benchmarks: page,
    evidenceHref: (id: string) => `/api/catalog/evidence/${id}/file`,
    changeSetHref: (id: string) => `/settings/data/change-sets/${id}`,
    onImport: vi.fn(),
    onLoadRun: vi.fn(),
    onStartRun: vi.fn(),
    onResumeRun: vi.fn(),
    onCreateChangeSet: vi.fn(),
    onWithdraw: vi.fn(),
    ...overrides,
  }
}

describe('가격 관리의 성능 탭(2C 5-6)', () => {
  it('발행한 성능 곡선의 조건, 측정일, 측정점, 최대 응답 속도, 실행과 원문 근거를 표시한다', () => {
    // Arrange
    render(<CatalogManagement {...props()} />)

    // Act
    fireEvent.click(screen.getByRole('tab', { name: '성능' }))

    // Assert
    const table = screen.getByRole('table', { name: '발행한 성능 곡선' })
    const row = within(table).getByRole('row', { name: /minimaxm3/ })
    expect(row).toHaveTextContent('B200')
    expect(row).toHaveTextContent('vllm, fp8, mtp, 분리 구성')
    expect(row).toHaveTextContent('8,192 / 1,024')
    expect(row).toHaveTextContent('2026-09-01')
    expect(row).toHaveTextContent('측정점 2개(원문 12행)')
    expect(row).toHaveTextContent('200')
    expect(within(row).getByRole('link', { name: '실행 기록' })).toHaveAttribute('href', RUN)
    expect(within(row).getByRole('link', { name: '원문 1' })).toHaveAttribute(
      'href',
      '/api/catalog/evidence/00000000-0000-4000-8000-000000000701/file',
    )
    expect(screen.getByText(/pub-20260930-abc/)).toBeVisible()
  })

  it('발행한 곡선이 없으면 발행 방법을 안내하고, 조직 계약 범위는 성능 탭을 표시하지 않는다', () => {
    // Arrange
    const { unmount } = render(
      <CatalogManagement {...props({ benchmarks: { ...page, items: [] } })} />,
    )

    // Act
    fireEvent.click(screen.getByRole('tab', { name: '성능' }))

    // Assert
    expect(screen.getByText(/발행한 성능 곡선이 없다/)).toBeVisible()
    unmount()
    render(<CatalogManagement {...props({ benchmarks: null })} />)
    expect(screen.queryByRole('tab', { name: '성능' })).toBeNull()
  })

  it('모델과 GPU로 곡선을 걸러 표시하고, 전체 곡선 수 중 표시한 수를 알린다', () => {
    // Arrange
    const [first] = page.items
    const curve = (model: string, hardwareId: string, revisionId: string) => ({
      ...first!,
      model,
      hardwareId,
      revisionId,
      logicalKey: `benchmark:${model}:${hardwareId}`,
    })
    render(
      <CatalogManagement
        {...props({
          benchmarks: {
            ...page,
            items: [
              curve('minimaxm3', 'b200', 'r1'),
              curve('minimaxm3', 'mi355x', 'r2'),
              curve('qwen3.5', 'h100', 'r3'),
            ],
          },
        })}
      />,
    )
    fireEvent.click(screen.getByRole('tab', { name: '성능' }))
    const rows = () =>
      within(screen.getByRole('table', { name: '발행한 성능 곡선' })).getAllByRole('row').length - 1

    // Act & Assert
    expect(screen.getByRole('combobox', { name: '모델' })).toHaveValue('minimaxm3')
    expect(rows()).toBe(2)
    expect(screen.getByText('곡선 3개 중 2개를 표시한다.')).toBeVisible()
    fireEvent.change(screen.getByRole('combobox', { name: 'GPU' }), { target: { value: 'mi355x' } })
    expect(rows()).toBe(1)
    fireEvent.change(screen.getByRole('combobox', { name: '모델' }), {
      target: { value: 'qwen3.5' },
    })
    expect(screen.getByRole('combobox', { name: 'GPU' })).toHaveValue('')
    expect(rows()).toBe(1)
    expect(screen.getByText('곡선 3개 중 1개를 표시한다.')).toBeVisible()
  })
})
