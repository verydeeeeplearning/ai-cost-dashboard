import { describe, expect, it } from 'vitest'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { ReviewEnterprisePublicReference } from '@/application/enterprise/use-cases/review-public-reference'
import benchmark from '@/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json'
describe('실제 배포한 공개 고정자료 연결', () => {
  const reader = new BundledEnterprisePublicEvidenceReader()
  it('실제 AWS 고정 가격의 지역·통화·단위·기준일을 보존한다', async () => {
    const result = await reader.readFixed({
      kind: 'gpu_price',
      revisionId: 'gpu-prices-2026-10',
      entryId: 'aws-h100-on-demand',
    })
    expect(result).toMatchObject({
      syntheticDependency: false,
      rawBytesHash: null,
      asOf: '2026-09-29',
      timestamps: {
        retrievedAt: '2026-09-29',
        measuredAt: null,
        effectiveAt: null,
        publishedAt: null,
      },
      conditions: { currency: 'USD', unit: 'gpu_hour', region: 'us-east-1', gpusPerUnit: '8' },
      values: { hourlyPerGpu: '6.88' },
    })
    expect(result?.normalizedHash).toMatch(/^[a-f0-9]{64}$/)
    expect(result?.sourceLocation).toContain('awsstatic.com')
    expect(result?.rights).toBe('unconfirmed')
  })
  it('실제 InferenceX 곡선과 Frankfurter 기준일 환율을 참고로만 반환한다', async () => {
    const curve = benchmark.curves[0]!
    const result = await reader.readFixed({
      kind: 'benchmark',
      revisionId: benchmark.snapshotId,
      curveId: curve.id,
    })
    expect(result).toMatchObject({
      sourceKind: 'public_benchmark',
      coverage: 'partial',
      timestamps: {
        retrievedAt: benchmark.source.retrievedAt,
        measuredAt: curve.date,
        effectiveAt: null,
        publishedAt: null,
      },
      conditions: { model: curve.model, inputTokens: curve.isl, outputTokens: curve.osl },
      values: { points: curve.points },
    })
    expect(
      await reader.readFixed({
        kind: 'exchange_rate',
        revisionId: '2026-06-workbook',
        currency: 'KRW',
      }),
    ).toMatchObject({
      asOf: '2026-09-25',
      timestamps: {
        retrievedAt: null,
        measuredAt: null,
        effectiveAt: '2026-09-25',
        publishedAt: null,
      },
      conditions: { baseCurrency: 'USD', quoteCurrency: 'KRW' },
      values: { rate: '1355.05' },
    })
  })
  it('없는 개정을 최신 자료로 바꾸거나 벤치마크를 고객 품질·공급 가용성으로 채택하지 않는다', async () => {
    expect(
      await reader.readFixed({
        kind: 'gpu_price',
        revisionId: 'gpu-prices-2099',
        entryId: 'aws-h100-on-demand',
      }),
    ).toBeNull()
    const useCase = new ReviewEnterprisePublicReference(reader)
    const request = {
      kind: 'benchmark' as const,
      revisionId: benchmark.snapshotId,
      curveId: benchmark.curves[0]!.id,
    }
    await expect(useCase.execute(request, 'customer_quality')).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
    await expect(useCase.execute(request, 'provider_availability')).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
    expect(await useCase.execute(request, 'throughput_reference')).toMatchObject({
      adoption: 'manual_reference_only',
      publicationAllowed: false,
    })
  })
})
