import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  EnterprisePublicEvidenceReader,
  EnterprisePublicReference,
  EnterprisePublicReferenceRequest,
} from '@/application/enterprise/ports/public-evidence-reader'
import { gpuPriceCatalogSchema } from '@/infrastructure/reference-data/gpu-price-catalog-schema'
import { benchmarkSnapshotSchema } from '@/infrastructure/reference-data/benchmark-snapshot-schema'
import { releaseDocumentSchema } from '@/infrastructure/reference-data/schema'
const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
const base = {
  rawBytesHash: null,
  syntheticDependency: false,
  rights: 'unconfirmed',
  coverage: 'partial',
} as const
/** 배포된 고정 JSON만 읽습니다. 고객 fixture를 공개 자료로 대체하거나 최신 파일로 fallback하지 않습니다. */
export class BundledEnterprisePublicEvidenceReader implements EnterprisePublicEvidenceReader {
  async readFixed(
    request: EnterprisePublicReferenceRequest,
  ): Promise<EnterprisePublicReference | null> {
    if (request.kind === 'gpu_price' && request.revisionId === 'gpu-prices-2026-10') {
      const raw = (await import('../reference-data/gpu-prices/2026-10.json')).default
      const doc = gpuPriceCatalogSchema.parse(raw),
        entry = doc.entries.find((value) => value.id === request.entryId)
      if (entry === undefined) return null
      return {
        ...base,
        kind: request.kind,
        revisionId: doc.catalogId,
        itemId: entry.id,
        sourceKind: entry.source === 'public_list' ? 'official_price' : 'editorial_assessment',
        sourceLocation: entry.sourceRef,
        asOf: entry.asOf,
        timestamps: {
          retrievedAt: entry.asOf,
          measuredAt: null,
          effectiveAt: null,
          publishedAt: null,
        },
        normalizedHash: hash(raw),
        parserVersion: 'gpu-price-catalog/1',
        missingScope:
          '이 항목의 공개 요금만 포함하며 고객 할인·세금·지원·약정은 포함하지 않습니다.',
        conditions: {
          hardwareId: entry.hardwareId,
          provider: entry.provider,
          product: entry.product,
          region: entry.region ?? 'unspecified',
          pricingCondition:
            entry.source === 'public_list' ? entry.pricingCondition : 'reference_estimate',
          currency: 'USD',
          unit: 'gpu_hour',
          gpusPerUnit: entry.gpusPerUnit,
        },
        values: { hourlyPerGpu: entry.hourlyPerGpu },
      }
    }
    if (request.kind === 'benchmark' && request.revisionId === 'inferencex-2026-09-29') {
      const raw = (await import('../reference-data/benchmarks/2026-09-29-inferencex.json')).default
      const doc = benchmarkSnapshotSchema.parse(raw),
        curve = doc.curves.find((value) => value.id === request.curveId)
      if (curve === undefined) return null
      return {
        ...base,
        kind: request.kind,
        revisionId: doc.snapshotId,
        itemId: curve.id,
        sourceKind: 'public_benchmark',
        sourceLocation: curve.runUrl ?? doc.source.apiBaseUrl,
        asOf: doc.source.retrievedAt,
        timestamps: {
          retrievedAt: doc.source.retrievedAt,
          measuredAt: curve.date,
          effectiveAt: null,
          publishedAt: null,
        },
        normalizedHash: hash(raw),
        parserVersion: 'benchmark-snapshot/1',
        missingScope:
          '고정 곡선의 공개 벤치마크 참고 범위입니다. 고객 품질 통과율과 공급 가용성은 확인하지 않았습니다.',
        conditions: {
          model: curve.model,
          hardwareId: curve.hardwareId,
          framework: curve.framework,
          precision: curve.precision,
          inputTokens: curve.isl ?? 'unknown',
          outputTokens: curve.osl ?? 'unknown',
          benchmarkType: curve.benchmarkType,
          date: curve.date,
          unit: 'tokens_per_second_per_gpu',
        },
        values: { points: curve.points },
      }
    }
    if (request.kind === 'exchange_rate' && request.revisionId === '2026-06-workbook') {
      const raw = (await import('../reference-data/releases/2026-06-workbook.json')).default
      const doc = releaseDocumentSchema.parse(raw),
        rate = doc.exchangeRates.find((value) => value.currency === request.currency)
      if (rate === undefined) return null
      return {
        ...base,
        kind: request.kind,
        revisionId: doc.releaseId,
        itemId: rate.currency,
        sourceKind: 'public_statistics',
        sourceLocation: rate.sourceRef,
        asOf: rate.asOf,
        timestamps: {
          retrievedAt: null,
          measuredAt: null,
          effectiveAt: rate.asOf,
          publishedAt: null,
        },
        normalizedHash: hash(raw),
        parserVersion: 'reference-release/2',
        missingScope:
          '기록된 기준일의 교차 환율입니다. 고객 결제·헤지·실현 환차손익은 포함하지 않습니다.',
        conditions: {
          baseCurrency: doc.currency,
          quoteCurrency: rate.currency,
          unit: 'quote_currency_per_base_currency',
        },
        values: { rate: rate.rate },
      }
    }
    return null
  }
}
