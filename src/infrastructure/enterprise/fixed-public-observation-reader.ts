import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  EnterpriseFixedPublicObservations,
  EnterprisePublicObservationReader,
} from '@/application/enterprise/ports/public-evidence-observation-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { benchmarkRowsSchema } from '@/infrastructure/ingestion/inferencex/inferencex-schema'
import { inferenceXTailLatencyRowOf } from '@/infrastructure/ingestion/inferencex/benchmark-rows'
const rowsSchema = z.array(
  z.object({
    id: z.string(),
    model: z.string(),
    hardware: z.string(),
    benchmark_type: z.string(),
    isl: z.number().nullable(),
    osl: z.number().nullable(),
    date: z.string(),
    run_started_at: z.string().nullable().optional(),
    run_url: z.string().nullable().optional(),
    metrics: z.record(z.string(), z.unknown()),
  }),
)
/** 이미 확인하고 고정한 P04/P05 원시 표본을 읽습니다. 네트워크 재수집은 수행하지 않습니다. */
export class FixedEnterprisePublicObservationReader implements EnterprisePublicObservationReader {
  async readFixed(revisionId: string): Promise<EnterpriseFixedPublicObservations | null> {
    if (revisionId !== 'inferencex-observed-2026-10-05') return null
    const raw = (
      await import('../../../docs/design/tca-clustermax/evidence/benchmark-sample-observed.json')
    ).default
    const probes = (await import('../../../docs/design/tca-clustermax/evidence/public-probes.json'))
      .default
    const benchmark =
      probes.find((value) => value.id === 'inferencex-benchmark-sample') ??
      probes.find((value) => value.id.includes('benchmark') && value.rows === 154)
    const reliability = probes.find((value) => value.id === 'inferencex-reliability')
    const audit = probes.find((value) => value.id === 'clustermax-minimum-versions')
    if (
      benchmark === undefined ||
      reliability?.firstRow === undefined ||
      audit?.metadata === undefined
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const sourceMetadata = z.object({ url: z.string(), retrievedAt: z.string() }).parse(benchmark)
    const auditSource = z.object({ url: z.string(), retrievedAt: z.string() }).parse(audit)
    const sample = z
      .strictObject({
        hardware: z.string(),
        date: z.string(),
        n_success: z.number().int(),
        total: z.number().int(),
      })
      .parse(reliability.firstRow)
    const metadata = z
      .object({ generated: z.string(), maxAgeDays: z.number().int().nonnegative() })
      .parse(audit.metadata)
    const parsedTailRows = benchmarkRowsSchema.parse(raw)
    const rows = rowsSchema.parse(raw).map((row, index) => ({
      ...row,
      tailLatency: inferenceXTailLatencyRowOf(parsedTailRows[index]!),
    }))
    return {
      revisionId,
      sourceKind: 'public_benchmark',
      syntheticDependency: false,
      rights: 'unconfirmed',
      rawBytesHash: null,
      normalizedHash: createHash('sha256').update(canonicalJson(raw)).digest('hex'),
      retrievedAt: sourceMetadata.retrievedAt,
      sourceLocation: sourceMetadata.url,
      rows,
      reliabilitySample: sample,
      auditReference: {
        sourceLocation: auditSource.url,
        generatedAt: metadata.generated,
        maxAgeDays: metadata.maxAgeDays,
        retrievedAt: auditSource.retrievedAt,
      },
    }
  }
}
