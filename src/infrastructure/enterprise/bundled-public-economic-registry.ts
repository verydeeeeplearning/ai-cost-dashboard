import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  PublicEconomicInputReader,
  PublicEconomicCalculationInput,
  PublicEconomicReferenceRequest,
  PublicEconomicSourceInventory,
} from '@/application/enterprise/ports/public-economic-references'
import type { EnterprisePublicEvidenceReader } from '@/application/enterprise/ports/public-evidence-reader'
import {
  PUBLIC_ECONOMIC_KINDS,
  assertPublicEconomicReferenceMetadata,
  type PublicEconomicReferenceMetadata,
} from '@/domain/enterprise/public-economic-reference'
import { gpuPriceCatalogSchema } from '@/infrastructure/reference-data/gpu-price-catalog-schema'
import { benchmarkSnapshotSchema } from '@/infrastructure/reference-data/benchmark-snapshot-schema'
import { releaseDocumentSchema } from '@/infrastructure/reference-data/schema'
import { BundledEnterprisePublicEvidenceReader } from './bundled-public-evidence-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { priceRevisionOf } from '@/domain/platform/catalog/price-revision'
import { decisionFxReferenceFromPublicReference } from '@/application/enterprise/mappers/decision-fx-reference'

const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
const normalizedCondition = (value: string | number): string | null =>
  /^(unknown|unspecified|n\/a)$/i.test(String(value)) ? null : String(value)

/** 기존 배포 파일을 보존하며 등록하지 않은 자료군은 미확보로 반환합니다. 조회 중 수집·발행하지 않습니다. */
export class BundledPublicEconomicRegistry implements PublicEconomicInputReader {
  constructor(
    private readonly reader: EnterprisePublicEvidenceReader = new BundledEnterprisePublicEvidenceReader(),
  ) {}
  async listFixedItems(request: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    const { kind, revisionId } = request
    const ids =
      kind === 'gpu_price' && revisionId === 'gpu-prices-2026-10'
        ? gpuPriceCatalogSchema
            .parse((await import('../reference-data/gpu-prices/2026-10.json')).default)
            .entries.map((v) => v.id)
        : kind === 'benchmark' && revisionId === 'inferencex-2026-09-29'
          ? benchmarkSnapshotSchema
              .parse(
                (await import('../reference-data/benchmarks/2026-09-29-inferencex.json')).default,
              )
              .curves.map((v) => v.id)
          : kind === 'exchange_rate' && revisionId === '2026-06-workbook'
            ? releaseDocumentSchema
                .parse((await import('../reference-data/releases/2026-06-workbook.json')).default)
                .exchangeRates.map((v) => v.currency)
            : []
    const result: PublicEconomicReferenceRequest[] = []
    for (const itemId of ids.toSorted()) {
      const metadata = await this.readFixed({ kind, revisionId, itemId })
      if (
        !metadata ||
        Object.entries(request.conditions).some(
          ([key, value]) =>
            metadata.conditions[key] !== null &&
            metadata.conditions[key] !== undefined &&
            metadata.conditions[key] !== value,
        )
      )
        continue
      result.push({ kind, revisionId, itemId, expectedNormalizedHash: metadata.normalizedHash })
      if (result.length === request.limit) break
    }
    return result
  }
  async readInput(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicCalculationInput | null> {
    const legacy =
      request.kind === 'gpu_price'
        ? { kind: 'gpu_price' as const, revisionId: request.revisionId, entryId: request.itemId }
        : request.kind === 'exchange_rate'
          ? {
              kind: 'exchange_rate' as const,
              revisionId: request.revisionId,
              currency: request.itemId,
            }
          : request.kind === 'benchmark'
            ? {
                kind: 'benchmark' as const,
                revisionId: request.revisionId,
                curveId: request.itemId,
              }
            : null
    if (!legacy) return null
    const source = await this.reader.readFixed(legacy)
    if (!source) return null
    if (
      source.kind !== request.kind ||
      source.revisionId !== request.revisionId ||
      source.itemId !== request.itemId ||
      (request.expectedNormalizedHash !== undefined &&
        source.normalizedHash !== request.expectedNormalizedHash)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const fixed = {
      revisionId: source.revisionId,
      itemId: source.itemId,
      normalizedHash: source.normalizedHash,
    }
    if (source.kind === 'exchange_rate')
      return { kind: source.kind, fixed, reference: decisionFxReferenceFromPublicReference(source) }
    if (source.kind === 'benchmark') {
      if (!Array.isArray(source.values.points)) throw new PlatformError('INTEGRITY_VIOLATION')
      return { kind: source.kind, fixed, points: structuredClone(source.values.points) }
    }
    if (source.sourceKind !== 'official_price') return null
    const { provider, region, gpusPerUnit, pricingCondition } = source.conditions
    const gpuCount = Number(gpusPerUnit)
    if (
      typeof provider !== 'string' ||
      typeof pricingCondition !== 'string' ||
      typeof source.values.hourlyPerGpu !== 'string' ||
      !Number.isSafeInteger(gpuCount) ||
      gpuCount <= 0
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const id = `${source.revisionId}:${source.itemId}`
    const terms: Readonly<Record<string, number>> = {
      reserved_1_month: 1,
      reserved_1_year: 12,
      reserved_3_year: 36,
    }
    const commitmentMonths = terms[pricingCondition]
    const price = {
      id,
      scope: { kind: 'public' as const },
      logicalKey: id,
      modelId: null,
      optionId: source.itemId,
      provider,
      channel: 'direct',
      region: typeof region === 'string' && region !== 'unspecified' ? region : null,
      dimension: 'gpu_hour' as const,
      unitQuantity: '1',
      rate: source.values.hourlyPerGpu,
      currency: 'USD',
      // 번들 단가는 이미 GPU 한 개당 값입니다. 구성 GPU 수를 단가에 다시 적용하지 않습니다.
      conditions: {
        billingPeriod: 'hour' as const,
        ...(commitmentMonths === undefined ? {} : { commitmentMonths }),
      },
      effectiveFrom: null,
      effectiveUntil: null,
      effectiveDateStatus: 'unknown' as const,
      evidenceIds: [id],
      conversionFxRevisionId: null,
    }
    return {
      kind: 'gpu_price',
      fixed,
      price: priceRevisionOf({ ...price, contentHash: hash(price) }),
      sourceConfiguration: { gpusPerUnit: gpuCount, pricingCondition },
    }
  }
  async list(): Promise<readonly PublicEconomicSourceInventory[]> {
    const gpuRaw = (await import('../reference-data/gpu-prices/2026-10.json')).default
    const benchmarkRaw = (await import('../reference-data/benchmarks/2026-09-29-inferencex.json'))
      .default
    const fxRaw = (await import('../reference-data/releases/2026-06-workbook.json')).default
    const gpu = gpuPriceCatalogSchema.parse(gpuRaw),
      benchmark = benchmarkSnapshotSchema.parse(benchmarkRaw),
      fx = releaseDocumentSchema.parse(fxRaw)
    return PUBLIC_ECONOMIC_KINDS.map((kind) => {
      const revision =
        kind === 'gpu_price'
          ? {
              revisionId: gpu.catalogId,
              itemCount: gpu.entries.length,
              normalizedHash: hash(gpuRaw),
            }
          : kind === 'benchmark'
            ? {
                revisionId: benchmark.snapshotId,
                itemCount: benchmark.curves.length,
                normalizedHash: hash(benchmarkRaw),
              }
            : kind === 'exchange_rate'
              ? {
                  revisionId: fx.releaseId,
                  itemCount: fx.exchangeRates.length,
                  normalizedHash: hash(fxRaw),
                }
              : null
      return {
        kind,
        availability: revision ? 'fixed_reference' : 'not_captured',
        revisions: revision ? [revision] : [],
        limitations: revision
          ? [
              '고정 자료의 존재는 계산 적합성·현재 이용권·최신성의 확인이 아닙니다.',
              '원문 웹 바이트를 새로 확보했다고 표시하지 않습니다.',
            ]
          : [
              '현재 등록한 고정 자료가 없습니다. 후속 자료군 작업에서 기존 수집·검토·발행 경로와 연결합니다.',
            ],
      }
    })
  }
  async readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null> {
    const legacy =
      request.kind === 'gpu_price'
        ? { kind: 'gpu_price' as const, revisionId: request.revisionId, entryId: request.itemId }
        : request.kind === 'benchmark'
          ? { kind: 'benchmark' as const, revisionId: request.revisionId, curveId: request.itemId }
          : request.kind === 'exchange_rate'
            ? {
                kind: 'exchange_rate' as const,
                revisionId: request.revisionId,
                currency: request.itemId,
              }
            : null
    if (!legacy) return null
    const reference = await this.reader.readFixed(legacy)
    if (!reference) return null
    const conditions = Object.fromEntries(
      Object.entries(reference.conditions).map(([key, value]) => [key, normalizedCondition(value)]),
    )
    const retrievedAt = reference.timestamps.retrievedAt
    const monthOnly = retrievedAt !== null && /^\d{4}-\d{2}$/.test(retrievedAt)
    if (monthOnly) conditions.sourceAsOf = retrievedAt
    const metadata: PublicEconomicReferenceMetadata = {
      kind: request.kind,
      revisionId: reference.revisionId,
      itemId: reference.itemId,
      sourceRevisionId: null,
      sourceKind: reference.sourceKind as PublicEconomicReferenceMetadata['sourceKind'],
      publisher:
        request.kind === 'gpu_price'
          ? (conditions.provider ?? null)
          : request.kind === 'benchmark'
            ? 'InferenceX'
            : reference.sourceLocation.startsWith('https://api.frankfurter.dev/')
              ? 'Frankfurter'
              : null,
      sourceLocation: reference.sourceLocation,
      timestamps: {
        retrievedAt: monthOnly ? null : retrievedAt,
        publishedAt: reference.timestamps.publishedAt,
        observedAt:
          reference.timestamps.measuredAt ??
          (request.kind === 'exchange_rate' ? reference.asOf : null),
      },
      effectivePeriod: null,
      sourcePeriod: null,
      normalizedHash: reference.normalizedHash,
      rawBytesHash: reference.rawBytesHash,
      parserVersion: reference.parserVersion,
      unit: conditions.unit ?? null,
      currency: conditions.currency ?? null,
      syntheticDependency: reference.syntheticDependency,
      conditions,
      coverage: reference.coverage,
      missingScope: [reference.missingScope],
    }
    assertPublicEconomicReferenceMetadata(metadata)
    return metadata
  }
}
