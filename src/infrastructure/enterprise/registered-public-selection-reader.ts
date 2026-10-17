import 'server-only'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { Hasher } from '@/application/ports/hasher'
import type {
  RegisteredPublicSelectionReader,
  RegisteredPublicSelection,
} from '@/application/enterprise/ports/registered-public-selection-reader'
import type { SupplyChainEvidenceSelection } from '@/domain/enterprise/public-evidence-selection'
import { findCurves } from '@/application/reference-data/benchmark-snapshot'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import {
  projectModelPublicEvidence,
  projectGpuPublicEvidence,
} from './project-registered-public-evidence'
import { gpuPriceCatalogDocumentOf } from '@/infrastructure/reference-data/release-gpu-price-catalogs'

export interface RegisteredPublicSelectionDependencies {
  readonly modelPerformance: ModelPerformanceRepository
  readonly modelCatalogs: ModelCatalogRepository
  readonly benchmarks: BenchmarkRepository
  readonly gpuCatalog: (catalogId: string) => Promise<GpuPriceCatalog>
  readonly publicRelease: (releaseId: string) => Promise<{
    readonly hash: string
    readonly asOf: string
    readonly prices: readonly PriceRevision[]
  }>
  readonly hasher: Hasher
}
export class RegisteredPublicSelectionAdapter implements RegisteredPublicSelectionReader {
  constructor(private readonly deps: RegisteredPublicSelectionDependencies) {}
  async read(
    selection: SupplyChainEvidenceSelection,
    _purpose: 'read' | 'process',
  ): Promise<RegisteredPublicSelection> {
    const manifest: RegisteredPublicSelection['referenceManifest'][number][] = []
    const conditions: RegisteredPublicSelection['conditions'][number][] = []
    const missingFields = ['customer_quality', 'tail_slo', 'workload_capability', 'workload_policy']
    let name: string
    let publicEvidence: RegisteredPublicSelection['publicEvidence']
    if (selection.kind === 'model_endpoint') {
      const ref = selection.performance
      const snapshot = await this.deps.modelPerformance.getSnapshot(ref.snapshotId)
      if (snapshot.source.scope?.kind !== 'public' || snapshot.source.withdrawal)
        throw new PlatformError('NOT_FOUND')
      if (
        snapshot.snapshotId !== ref.snapshotId ||
        snapshot.contentHash !== ref.snapshotHash ||
        snapshot.source.key !== ref.sourceKey
      )
        throw new PlatformError('REVISION_CONFLICT')
      const record = snapshot.models.find(
        (row) =>
          row.subject.kind === 'catalog' &&
          row.subject.catalogModelId === selection.catalog.modelId,
      )
      const release = await this.deps.publicRelease(selection.catalog.releaseId)
      const catalog = await this.deps.modelCatalogs.getCatalog(selection.catalog.releaseId)
      const price = release.prices.find(
        (row) =>
          row.id === selection.catalog.priceRevisionId &&
          row.modelId === selection.catalog.modelId &&
          row.optionId === selection.catalog.sourceOptionId &&
          row.scope.kind === 'public',
      )
      const catalogPrice = catalog.priceRecords.find(
        (row) =>
          row.modelId === selection.catalog.modelId &&
          row.optionId === selection.catalog.sourceOptionId &&
          row.priceRevisionId === selection.catalog.priceRevisionId &&
          row.recordPurpose === 'calculation',
      )
      const model = catalog.models.find((row) => row.id === selection.catalog.modelId)
      if (
        !record ||
        !model ||
        !price ||
        !catalogPrice ||
        catalog.releaseId !== selection.catalog.releaseId
      )
        throw new PlatformError('NOT_FOUND')
      name = model.name
      const rights =
        snapshot.source.license === 'CC BY 4.0'
          ? ('public_reference' as const)
          : ('unconfirmed' as const)
      manifest.push(
        {
          id: snapshot.snapshotId,
          hash: ref.snapshotHash,
          scope: 'public',
          source: snapshot.source.citation,
          asOf: snapshot.source.retrievedAt,
          license: snapshot.source.license,
          rights,
        },
        {
          id: catalog.releaseId,
          hash: release.hash,
          scope: 'public',
          source: catalog.sourceNote,
          asOf: release.asOf,
          license: null,
          rights: 'unconfirmed',
        },
        {
          id: price.id,
          hash: price.contentHash,
          scope: 'public',
          source: catalogPrice.sourceRef,
          asOf: release.asOf,
          license: null,
          rights: 'unconfirmed',
        },
      )
      conditions.push({
        field: 'price.' + price.dimension,
        value: price.rate,
        unit:
          price.currency +
          '/' +
          price.unitQuantity +
          (price.dimension.includes('token') ? ' tokens' : ' units'),
      })
      if (rights === 'public_reference')
        for (const score of record.scores)
          conditions.push({
            field: 'public_index.' + score.metric,
            value: score.value.toString(),
            unit: snapshot.metrics.find((row) => row.id === score.metric)?.kind ?? null,
          })
      conditions.push({
        field: 'price.conditions',
        value: canonicalJson(price.conditions),
        unit: null,
      })
      if (record.referenceValues?.performance)
        conditions.push({ field: 'performance.statistic', value: 'median', unit: null })
      missingFields.push('effective_contract_price', 'full_tca', 'reference_processing_rights')
      publicEvidence = await projectModelPublicEvidence({
        snapshot,
        record,
        selection,
        price,
        release,
        attribution: catalogPrice.sourceRef,
        hasher: this.deps.hasher,
      })
    } else {
      const ref = selection.benchmark
      const snapshot = await this.deps.benchmarks.getSnapshot(ref.snapshotId)
      if (snapshot.snapshotId !== ref.snapshotId || snapshot.contentHash !== ref.contentHash)
        throw new PlatformError('REVISION_CONFLICT')
      const curve = findCurves(snapshot, {
        model: ref.modelKey,
        scenarioId: ref.scenarioId,
        precision: ref.precision,
        hardwareId: ref.hardwareId,
      }).find((row) => row.id === ref.curveId)
      if (!curve) throw new PlatformError('REVISION_CONFLICT')
      name = snapshot.models.find((row) => row.key === ref.modelKey)?.displayName ?? ref.modelKey
      manifest.push({
        id: snapshot.snapshotId,
        hash: snapshot.contentHash,
        scope: 'public',
        source: curve.runUrl ?? snapshot.source.apiBaseUrl,
        asOf: curve.key.date,
        license: null,
        rights: 'unconfirmed',
      })
      conditions.push(
        { field: 'benchmark.framework', value: curve.key.framework, unit: null },
        { field: 'benchmark.precision', value: curve.key.precision, unit: null },
        { field: 'benchmark.specDecoding', value: curve.key.specDecoding, unit: null },
        { field: 'benchmark.disaggregated', value: String(curve.key.disaggregated), unit: null },
        {
          field: 'benchmark.inputLength',
          value: curve.key.isl === null ? 'unknown' : String(curve.key.isl),
          unit: 'tokens',
        },
        {
          field: 'benchmark.outputLength',
          value: curve.key.osl === null ? 'unknown' : String(curve.key.osl),
          unit: 'tokens',
        },
      )
      missingFields.push(
        'purchasable_offer',
        'allocated_capacity',
        'operating_point',
        'reference_processing_rights',
      )
      let fixedPrice: Parameters<typeof projectGpuPublicEvidence>[0]['price'] = null
      if (selection.price === null) missingFields.push('gpu_price')
      else {
        const catalog = await this.deps.gpuCatalog(selection.price.catalogId)
        const price = catalog.entries.find(
          (row) => row.id === selection.price!.entryId && row.hardwareId === ref.hardwareId,
        )
        if (!price || catalog.catalogId !== selection.price.catalogId)
          throw new PlatformError('NOT_FOUND')
        const hash = await this.deps.hasher.sha256Hex(
          canonicalJson(gpuPriceCatalogDocumentOf(catalog)),
        )
        fixedPrice = { catalogId: catalog.catalogId, hash, entry: price }
        manifest.push({
          id: catalog.catalogId + ':' + price.id,
          hash,
          scope: 'public',
          source: price.sourceRef,
          asOf: price.asOf,
          license: null,
          rights: 'unconfirmed',
        })
        conditions.push(
          {
            field: 'gpu_price.hourlyPerGpu',
            value: price.hourlyPerGpu.toString(),
            unit: 'USD/gpu_hour',
          },
          {
            field: 'gpu_price.gpusPerUnit',
            value: price.gpusPerUnit.toString(),
            unit: 'physical_chip',
          },
          {
            field: 'gpu_price.condition',
            value: price.pricingCondition ?? 'reference_estimate',
            unit: null,
          },
        )
      }
      publicEvidence = await projectGpuPublicEvidence({
        snapshot,
        curve,
        price: fixedPrice,
        hasher: this.deps.hasher,
      })
    }
    return deepFreeze({
      selection,
      name,
      referenceManifest: manifest,
      referenceManifestHash: await this.deps.hasher.sha256Hex(canonicalJson(manifest)),
      conditions,
      missingFields: [...new Set(missingFields)],
      publicEvidence,
      allowedConclusions: [
        'PUBLIC_REFERENCE_ONLY',
        'DRAFT_ONLY',
        'NOT_WORKLOAD_ELIGIBLE',
        'NOT_ALLOCATED_CAPACITY',
      ],
    })
  }
}
