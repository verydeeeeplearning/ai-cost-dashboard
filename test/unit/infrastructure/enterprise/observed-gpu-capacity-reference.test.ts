import { expect, it } from 'vitest'
import { BundledPublicEconomicRegistry } from '@/infrastructure/enterprise/bundled-public-economic-registry'
import { planObservedGpuCapacity } from '@/application/enterprise/mappers/observed-gpu-capacity'

it('기존 고정 공개 곡선의 정확한 운영점으로 월·피크 용량을 각각 산정합니다', async () => {
  const reader = new BundledPublicEconomicRegistry()
  const reference = {
    kind: 'benchmark' as const,
    revisionId: 'inferencex-2026-09-29',
    itemId: '["minimaxm3","h100","vllm","fp8","none",false,"fixed",8192,1024,"2026-06-15"]',
  }
  const metadata = await reader.readFixed(reference)
  const benchmark = await reader.readInput(reference)
  if (!metadata || benchmark?.kind !== 'benchmark') throw new Error('고정 공개 곡선이 필요합니다.')
  const result = planObservedGpuCapacity({
    benchmark,
    metadata,
    workload: {
      model: 'minimaxm3',
      hardwareId: 'h100',
      framework: 'vllm',
      precision: 'fp8',
      inputTokens: '8192',
      outputTokens: '1024',
    },
    operatingPoint: { userTokensPerSecond: '50.23541', concurrency: 16 },
    requests: '200000',
    hours: '744',
    utilization: '0.65',
    headroomFactor: '1.2',
    gpusPerUnit: 8,
    peakWindow: { requests: '1800', seconds: '60' },
  })
  expect(result.monthly).toMatchObject({ requiredGpus: '2', provisionedGpus: '8' })
  expect(result.peak).toMatchObject({ requiredGpus: '605', provisionedGpus: '608' })
  expect(result.provisionedGpus).toBe('608')
  expect(result.throughputTokenBasis).toBe('input_plus_output')
  expect(result.basis.metadata.conditions.inputTokens).toBe('8192')
  expect(result.customerQualityConfirmed).toBe(false)
  expect(result.deploymentTopologyConfirmed).toBe(false)
  expect(result.selectionRecommended).toBe(false)
})
