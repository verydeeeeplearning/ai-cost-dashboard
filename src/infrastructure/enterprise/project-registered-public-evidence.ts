import type { Hasher } from '@/application/ports/hasher'
import type {
  ModelPerformanceSnapshot,
  ModelPerformanceRecord,
} from '@/application/reference-data/model-performance-snapshot'
import type {
  BenchmarkSnapshot,
  SnapshotCurve,
} from '@/application/reference-data/benchmark-snapshot'
import type { SupplyChainPublicEvidenceValue } from '@/application/enterprise/dtos/supply-chain-comparison'
import type { SupplyChainEvidenceSelection } from '@/domain/enterprise/public-evidence-selection'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { GpuPriceEntry } from '@/domain/services/gpu-price-selection'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'

type Row = SupplyChainPublicEvidenceValue
type Source = Pick<
  Row,
  'sourceKey' | 'snapshotId' | 'snapshotHash' | 'sourceRecordKey' | 'attribution' | 'permittedUses'
>
function writer(hasher: Hasher) {
  const rows: Row[] = []
  return {
    rows,
    async add(
      source: Source,
      metric: string,
      value: string | null,
      unit: string,
      conditions: Readonly<Record<string, string>> = {},
      low: string | null = null,
      high: string | null = null,
    ) {
      if (rows.length >= 256) throw new PlatformError('QUOTA_EXCEEDED')
      const id =
        source.sourceKey +
        ':' +
        (await hasher.sha256Hex(canonicalJson({ source, metric, conditions })))
      if (rows.some((row) => row.id === id)) throw new PlatformError('INTEGRITY_VIOLATION')
      rows.push({ ...source, id, metric, value, low, high, unit, conditions })
    },
  }
}

/** 출처의 지수·CI·가격 참조·median을 업무 합격률이나 체결 가격으로 바꾸지 않습니다. */
export async function projectModelPublicEvidence(input: {
  readonly snapshot: ModelPerformanceSnapshot
  readonly record: ModelPerformanceRecord
  readonly selection: Extract<SupplyChainEvidenceSelection, { kind: 'model_endpoint' }>
  readonly price: PriceRevision
  readonly release: { readonly hash: string; readonly asOf: string }
  readonly attribution: string
  readonly hasher: Hasher
}) {
  const { snapshot, record, selection, price } = input
  const out = writer(input.hasher)
  const source: Source = {
    sourceKey: selection.performance.sourceKey,
    snapshotId: snapshot.snapshotId,
    snapshotHash: selection.performance.snapshotHash,
    sourceRecordKey: 'catalog:' + selection.catalog.modelId,
    attribution: snapshot.source.citation,
    permittedUses: ['public_reference_comparison'],
  }
  const hashConditions: Readonly<Record<string, string>> = snapshot.source.referenceProjection
    ? {
        hashBasis: snapshot.source.referenceProjection.hashBasis,
        originalRequestHash: snapshot.source.referenceProjection.originalRequestHash,
      }
    : {}
  for (const [index, score] of record.scores.entries()) {
    const metric = snapshot.metrics.find((row) => row.id === score.metric)
    await out.add(
      { ...source, sourceRecordKey: source.sourceRecordKey + ':score:' + index },
      score.metric,
      score.value.toString(),
      metric?.kind === 'accuracy' ? 'ratio' : 'index',
      { ...score.conditions, ...hashConditions },
      score.low?.toString() ?? null,
      score.high?.toString() ?? null,
    )
  }
  if (record.referenceValues) {
    const pricing = record.referenceValues.pricing
    for (const [metric, value] of [
      ['reference_price_input', pricing?.inputTokens],
      ['reference_price_output', pricing?.outputTokens],
      ['reference_price_cache_read', pricing?.cacheReadTokens],
      ['reference_price_cache_write', pricing?.cacheWriteTokens],
    ] as const)
      await out.add(source, metric, value?.toString() ?? null, 'USD/1M tokens', {
        priceBasis: 'public_model_reference',
      })
    const performance = record.referenceValues.performance
    for (const [metric, value, unit] of [
      [
        'output_tokens_per_second_median',
        performance?.outputTokensPerSecond,
        'output_tokens/second',
      ],
      ['ttft_seconds_median', performance?.timeToFirstTokenSeconds, 'seconds'],
      ['ttfat_seconds_median', performance?.timeToFirstAnswerTokenSeconds, 'seconds'],
      ['end_to_end_seconds_median', performance?.endToEndSeconds, 'seconds'],
    ] as const)
      await out.add(source, metric, value?.toString() ?? null, unit, { statistic: 'median' })
  }
  const tokenDimension = ['input_token', 'output_token', 'cache_read', 'cache_write'].includes(
    price.dimension,
  )
  await out.add(
    {
      sourceKey: 'model_catalog',
      snapshotId: selection.catalog.releaseId,
      snapshotHash: input.release.hash,
      sourceRecordKey: price.id,
      attribution: input.attribution,
      permittedUses: ['public_reference_comparison'],
    },
    price.dimension,
    price.rate,
    price.currency + '/' + price.unitQuantity + (tokenDimension ? ' tokens' : ' units'),
    {
      priceBasis: 'endpoint_catalog_price',
      modelId: selection.catalog.modelId,
      optionId: selection.catalog.sourceOptionId,
      dimension: price.dimension,
      currency: price.currency,
      unitQuantity: price.unitQuantity,
      priceConditions: canonicalJson(price.conditions),
      asOf: input.release.asOf,
    },
  )
  return out.rows
}

/** 곡선 평균·물리칩 분모와 원행 부재를 보존합니다. 선택 운영점이나 공급 확보를 만들지 않습니다. */
export async function projectGpuPublicEvidence(input: {
  readonly snapshot: BenchmarkSnapshot
  readonly curve: SnapshotCurve
  readonly price: {
    readonly catalogId: string
    readonly hash: string
    readonly entry: GpuPriceEntry
  } | null
  readonly hasher: Hasher
}) {
  const { snapshot, curve } = input
  const out = writer(input.hasher)
  const curveKey = 'curve:' + (await input.hasher.sha256Hex(curve.id)).slice(0, 24)
  const source: Source = {
    sourceKey: 'inferencex',
    snapshotId: snapshot.snapshotId,
    snapshotHash: snapshot.contentHash,
    sourceRecordKey: curveKey,
    attribution: curve.runUrl ?? snapshot.source.apiBaseUrl,
    permittedUses: ['public_reference_comparison'],
  }
  const conditions = {
    curveId: curve.id,
    model: curve.key.model,
    hardwareId: curve.key.hardwareId,
    framework: curve.key.framework,
    precision: curve.key.precision,
    specDecoding: curve.key.specDecoding,
    disaggregated: String(curve.key.disaggregated),
    benchmarkType: curve.key.benchmarkType,
    inputTokens: curve.key.isl === null ? 'unknown' : String(curve.key.isl),
    outputTokens: curve.key.osl === null ? 'unknown' : String(curve.key.osl),
    measuredAt: curve.key.date,
  }
  for (const [index, point] of curve.points.entries()) {
    const rowSource = { ...source, sourceRecordKey: curveKey + ':point:' + index }
    const rowConditions = {
      ...conditions,
      pointIndex: String(index),
      concurrency: String(point.concurrency),
      runUrl: point.runUrl ?? curve.runUrl ?? snapshot.source.apiBaseUrl,
    }
    await out.add(
      rowSource,
      'throughput',
      point.throughput.toString(),
      'input_plus_output_tokens/second/physical_chip',
      rowConditions,
    )
    await out.add(
      rowSource,
      'interactivity_mean',
      point.interactivity.toString(),
      'tokens/second/user',
      { ...rowConditions, statistic: 'mean' },
    )
    await out.add(rowSource, 'concurrency', String(point.concurrency), 'request', rowConditions)
  }
  await out.add(source, 'tail_p99_ms', null, 'milliseconds', {
    ...conditions,
    missingReason: 'source_row_unavailable',
  })
  if (input.price) {
    const { catalogId, hash, entry } = input.price
    const priceSource: Source = {
      sourceKey: 'gpu_price_catalog',
      snapshotId: catalogId,
      snapshotHash: hash,
      sourceRecordKey: entry.id,
      attribution: entry.sourceRef,
      permittedUses: ['public_reference_comparison'],
    }
    const priceConditions = {
      priceBasis: entry.source === 'public_list' ? 'public_list_price' : 'reference_estimate',
      hashBasis: 'normalized_gpu_catalog/1',
      hardwareId: entry.hardwareId,
      asOf: entry.asOf,
      pricingCondition: entry.pricingCondition ?? 'reference_estimate',
    }
    await out.add(
      priceSource,
      'hourly_per_gpu',
      entry.hourlyPerGpu.toString(),
      'USD/gpu_hour',
      priceConditions,
    )
    await out.add(
      priceSource,
      'gpus_per_unit',
      entry.gpusPerUnit.toString(),
      'physical_chip',
      priceConditions,
    )
  }
  return out.rows
}
