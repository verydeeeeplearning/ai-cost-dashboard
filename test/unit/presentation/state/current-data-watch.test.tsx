import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CurrentDataBundleDto } from '@/application/dtos/current-data'
import type { ReferenceVersionsDto } from '@/application/dtos/reference-versions'
import { ApplicationError, failure, success } from '@/application/errors'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ContextBar, type ContextBarServices } from '@/presentation/components/context-bar'
import { CURRENT_DATA_POLL_MS, useCurrentDataWatch } from '@/presentation/state/current-data-watch'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../../support/application'

function bundle(priceReleaseId: string): CurrentDataBundleDto {
  return {
    priceReleaseId,
    benchmarkSnapshotId: 'inferencex-2026-09-29',
    gpuPriceCatalogId: 'gpu-prices-2026-09',
    modelPerformanceSnapshotId: 'epoch-2026-09-30',
    exchangeRateRevisionId: `release:${priceReleaseId}`,
    source: 'published',
    fallbackReason: null,
  }
}

function Probe({ load }: { readonly load: () => Promise<CurrentDataBundleDto> }) {
  const watch = useCurrentDataWatch(load)
  return (
    <div>
      <span data-testid="latest">{watch.latest?.priceReleaseId ?? ''}</span>
      <span data-testid="performance">{watch.latest?.modelPerformanceSnapshotId ?? '없음'}</span>
      <span data-testid="changed">{String(watch.changed)}</span>
      <button type="button" onClick={watch.acknowledge}>
        확인
      </button>
    </div>
  )
}

/** 첫 조회 뒤 ids를 차례로 반환한다. 마지막 값은 반복한다. */
function sequence(...ids: string[]) {
  let index = 0
  return vi.fn(async () => bundle(ids[Math.min(index++, ids.length - 1)]!))
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
  })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('현재 자료 감시(2D 6-2)', () => {
  it('가격이 같아도 환율 또는 발행 묶음이 바뀌면 새 평가를 안내한다', async () => {
    const load = vi
      .fn<() => Promise<CurrentDataBundleDto>>()
      .mockResolvedValueOnce({
        ...bundle('same'),
        referenceDataSnapshotId: 'snapshot-1',
        exchangeRateRevisionId: 'fx-1',
      })
      .mockResolvedValueOnce({
        ...bundle('same'),
        referenceDataSnapshotId: 'snapshot-2',
        exchangeRateRevisionId: 'fx-2',
      })
    render(<Probe load={load} />)
    await waitFor(() => expect(screen.getByTestId('latest')).toHaveTextContent('same'))
    fireEvent.focus(window)
    await waitFor(() => expect(screen.getByTestId('changed')).toHaveTextContent('true'))
  })
  it('가격 ID가 같고 성능만 바뀌어도 알리며 늦게 도착한 이전 조회로 되돌리지 않는다', async () => {
    let resolveOld!: (value: CurrentDataBundleDto) => void
    const old = new Promise<CurrentDataBundleDto>((resolve) => {
      resolveOld = resolve
    })
    const load = vi
      .fn<() => Promise<CurrentDataBundleDto>>()
      .mockResolvedValueOnce(bundle('release-1'))
      .mockReturnValueOnce(old)
      .mockResolvedValueOnce({
        ...bundle('release-1'),
        modelPerformanceSnapshotId: 'mperf-epoch-new',
      })
    render(<Probe load={load} />)
    await waitFor(() =>
      expect(screen.getByTestId('performance')).toHaveTextContent('epoch-2026-09-30'),
    )
    fireEvent.focus(window)
    fireEvent.focus(window)
    await waitFor(() =>
      expect(screen.getByTestId('performance')).toHaveTextContent('mperf-epoch-new'),
    )
    await act(async () =>
      resolveOld({ ...bundle('release-1'), modelPerformanceSnapshotId: 'mperf-epoch-old' }),
    )
    expect(screen.getByTestId('performance')).toHaveTextContent('mperf-epoch-new')
    expect(screen.getByTestId('changed')).toHaveTextContent('true')
  })
  it('처음 조회한 현재 자료를 기준으로 삼고, 표지를 표시하지 않는다', async () => {
    // Arrange
    const load = sequence('release-1')

    // Act
    render(<Probe load={load} />)

    // Assert
    await waitFor(() => expect(screen.getByTestId('latest')).toHaveTextContent('release-1'))
    expect(screen.getByTestId('changed')).toHaveTextContent('false')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('창 포커스가 돌아오면 다시 조회하고, ID가 바뀌면 표지를 표시한다', async () => {
    // Arrange
    const load = sequence('release-1', 'release-2')
    render(<Probe load={load} />)
    await waitFor(() => expect(screen.getByTestId('latest')).toHaveTextContent('release-1'))

    // Act
    fireEvent.focus(window)

    // Assert
    await waitFor(() => expect(screen.getByTestId('changed')).toHaveTextContent('true'))
    expect(screen.getByTestId('latest')).toHaveTextContent('release-2')
  })

  it('10분 간격으로 다시 조회하고, 10분 전에는 조회하지 않는다', async () => {
    // Arrange
    vi.useFakeTimers()
    const load = sequence('release-1', 'release-2')
    render(<Probe load={load} />)
    await flush()

    // Act and Assert
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CURRENT_DATA_POLL_MS - 1)
    })
    expect(load).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(load).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('changed')).toHaveTextContent('true')
    expect(CURRENT_DATA_POLL_MS).toBe(10 * 60 * 1000)
  })

  it('사용자가 확인하면 새 자료를 기준으로 삼고, 표지를 거둔다', async () => {
    // Arrange
    const load = sequence('release-1', 'release-2')
    render(<Probe load={load} />)
    await waitFor(() => expect(screen.getByTestId('latest')).toHaveTextContent('release-1'))
    fireEvent.focus(window)
    await waitFor(() => expect(screen.getByTestId('changed')).toHaveTextContent('true'))

    // Act
    fireEvent.click(screen.getByRole('button', { name: '확인' }))

    // Assert
    expect(screen.getByTestId('changed')).toHaveTextContent('false')
  })

  it('다시 조회하지 못하면 이전 자료를 유지하고, 표지를 표시하지 않는다', async () => {
    // Arrange
    const load = vi
      .fn<() => Promise<CurrentDataBundleDto>>()
      .mockResolvedValueOnce(bundle('release-1'))
      .mockRejectedValue(new Error('Failed to fetch'))
    render(<Probe load={load} />)
    await waitFor(() => expect(screen.getByTestId('latest')).toHaveTextContent('release-1'))

    // Act
    fireEvent.focus(window)
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))

    // Assert
    expect(screen.getByTestId('latest')).toHaveTextContent('release-1')
    expect(screen.getByTestId('changed')).toHaveTextContent('false')
  })
})

const VERSIONS: ReferenceVersionsDto = {
  defaultReleaseId: 'synthetic-release',
  versions: [
    {
      releaseId: 'synthetic-release',
      title: '합성 기준정보',
      priceAsOf: '2026-06',
      withdrawn: false,
      replacementReleaseId: null,
    },
    {
      releaseId: 'release-2',
      title: '10월 가격',
      priceAsOf: '2026-10-01',
      withdrawn: false,
      replacementReleaseId: null,
    },
  ],
}

function barServices(load: () => Promise<CurrentDataBundleDto>) {
  const calculate = new CalculateScenario({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
  })
  const changeVersion = vi.fn(async (input: ReturnType<typeof syntheticScenario>, id: string) =>
    success({
      kind: 'kept' as const,
      scenario: { ...input, releaseId: id },
      contractCleared: false,
      issues: [],
    }),
  )
  const services: ContextBarServices = {
    calculateScenario: (input) => calculate.execute(input),
    exportCsv: async () => failure(new ApplicationError('RELEASE_NOT_FOUND', '사용하지 않는다.')),
    switchWorkloadSet: async (input) => success(input),
    referenceVersions: {
      listVersions: async () => success(VERSIONS),
      changeVersion,
      currentData: load,
    },
  }
  return { services, changeVersion }
}

describe('문맥 막대의 새 버전 표지(2D 6-2)', () => {
  it('새 버전이 발행되면 표지를 표시하고, 입력은 자동으로 바꾸지 않는다', async () => {
    // Arrange
    const { services, changeVersion } = barServices(sequence('synthetic-release', 'release-2'))
    const onScenarioChange = vi.fn()
    render(
      <ContextBar
        state={{ status: 'ready', scenario: syntheticScenario() }}
        services={services}
        buildShareUrl={() => 'https://example.test/?s=shared'}
        onScenarioChange={onScenarioChange}
      />,
    )
    await screen.findByRole('combobox', { name: '기준정보' })

    // Act
    fireEvent.focus(window)

    // Assert
    expect(
      await screen.findByRole('button', { name: '새 버전으로 전환: 10월 가격' }),
    ).toBeInTheDocument()
    expect(changeVersion).not.toHaveBeenCalled()
    expect(onScenarioChange).not.toHaveBeenCalled()
    expect(screen.getByRole('combobox', { name: '기준정보' })).toHaveValue('synthetic-release')
  })

  it('사용자가 전환을 선택하면 기존 버전 변경 절차로 새 버전을 적용한다', async () => {
    // Arrange
    const { services, changeVersion } = barServices(sequence('synthetic-release', 'release-2'))
    const onScenarioChange = vi.fn()
    render(
      <ContextBar
        state={{ status: 'ready', scenario: syntheticScenario() }}
        services={services}
        buildShareUrl={() => 'https://example.test/?s=shared'}
        onScenarioChange={onScenarioChange}
      />,
    )
    await screen.findByRole('combobox', { name: '기준정보' })
    fireEvent.focus(window)
    const marker = await screen.findByRole('button', { name: '새 버전으로 전환: 10월 가격' })

    // Act
    fireEvent.click(marker)

    // Assert
    await waitFor(() => expect(changeVersion).toHaveBeenCalledWith(expect.anything(), 'release-2'))
    expect(onScenarioChange).toHaveBeenCalledWith(
      expect.objectContaining({ releaseId: 'release-2' }),
    )
    expect(
      screen.queryByRole('button', { name: '새 버전으로 전환: 10월 가격' }),
    ).not.toBeInTheDocument()
  })

  it('이미 새 버전을 사용하는 입력에는 표지를 표시하지 않는다', async () => {
    // Arrange
    const { services } = barServices(sequence('synthetic-release', 'release-2'))
    render(
      <ContextBar
        state={{ status: 'ready', scenario: { ...syntheticScenario(), releaseId: 'release-2' } }}
        services={services}
        buildShareUrl={() => 'https://example.test/?s=shared'}
        onScenarioChange={vi.fn()}
      />,
    )
    await screen.findByRole('combobox', { name: '기준정보' })

    // Act
    fireEvent.focus(window)
    await flush()
    await flush()

    // Assert
    expect(screen.queryByRole('button', { name: /^새 버전으로 전환/ })).not.toBeInTheDocument()
  })
})
