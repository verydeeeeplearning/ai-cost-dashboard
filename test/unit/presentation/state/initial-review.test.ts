import { describe, expect, it, vi, afterEach } from 'vitest'
import { container, loadInitialScenario, encodeShareState } from '@/app/app-services'
import { syntheticScenario } from '../../../support/application'
import { currentDataBundleDto } from '@/application/dtos/current-data'

afterEach(() => vi.restoreAllMocks())

describe('기본 진입의 빈 검토와 명시 예시', () => {
  it('주소 입력과 예시 선택이 없으면 기본 계산을 호출하지 않고 현재 자료의 빈 초안을 만든다', async () => {
    const current = vi.spyOn(container.resolveCurrentDataBundle, 'execute').mockResolvedValue(
      currentDataBundleDto({
        priceReleaseId: 'current-release',
        benchmarkSnapshotId: 'benchmark',
        gpuPriceCatalogId: 'prices',
        modelPerformanceSnapshotId: 'performance',
      }),
    )
    const example = vi.spyOn(container.createDefaultScenario, 'execute')
    expect(await loadInitialScenario('')).toMatchObject({
      status: 'draft',
      draft: {
        releaseId: 'current-release',
        workloadSetId: null,
        selection: {},
        baselineSelection: null,
        periods: [],
        workloads: [],
      },
    })
    expect(current).toHaveBeenCalledOnce()
    expect(example).not.toHaveBeenCalled()
  })
  it('예시 선택은 표시하고 기존 공유 입력은 실제 입력으로 복원한다', async () => {
    const input = syntheticScenario()
    vi.spyOn(container.createDefaultScenario, 'execute').mockResolvedValue({
      ok: true,
      value: input,
    })
    expect(await loadInitialScenario('?example=1')).toEqual({
      status: 'ready',
      scenario: input,
      example: true,
    })
    expect(await loadInitialScenario(`?s=${encodeShareState(input)}`)).toEqual({
      status: 'ready',
      scenario: input,
    })
    expect(await loadInitialScenario('?s=broken$$')).toMatchObject({ status: 'error' })
  })
})
