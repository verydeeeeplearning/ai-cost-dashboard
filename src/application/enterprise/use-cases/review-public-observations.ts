import type { Clock } from '@/application/ports/clock'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  selectEnterprisePublicBenchmarkObservations,
  enterpriseBenchmarkReliability,
  enterprisePublicReferenceFreshness,
} from '@/domain/enterprise/public-evidence-observation'
import type { EnterprisePublicObservationReader } from '../ports/public-evidence-observation-reader'
import { evaluateTailLatency, type TailLatencyLimits } from '@/domain/goodput/tail-latency'
export class ReviewEnterprisePublicObservations {
  constructor(
    private readonly reader: EnterprisePublicObservationReader,
    private readonly clock: Clock,
  ) {}
  async execute(
    revisionId: string,
    target: { readonly model: string; readonly inputTokens: number; readonly outputTokens: number },
    limits?: TailLatencyLimits,
  ) {
    const fixed = await this.reader.readFixed(revisionId)
    if (fixed === null) throw new PlatformError('NOT_FOUND')
    const selection = selectEnterprisePublicBenchmarkObservations(fixed.rows, target)
    const metadata = {
      revisionId: fixed.revisionId,
      sourceKind: fixed.sourceKind,
      syntheticDependency: fixed.syntheticDependency,
      rights: fixed.rights,
      normalizedHash: fixed.normalizedHash,
      rawBytesHash: fixed.rawBytesHash,
      retrievedAt: fixed.retrievedAt,
      sourceLocation: fixed.sourceLocation,
      reliabilitySample: fixed.reliabilitySample,
      auditReference: fixed.auditReference,
    }
    const tailLatency =
      limits === undefined
        ? undefined
        : {
            engineVersion: 'goodput-tail-latency-v1' as const,
            scope: 'public_benchmark_configuration' as const,
            jointSuccessRate: null,
            customerQualityConfirmed: false as const,
            rows: selection.selected.map((row) => {
              if (!row.tailLatency) throw new PlatformError('VALIDATION_REQUIRED')
              if (row.tailLatency.rowId !== row.id) throw new PlatformError('INTEGRITY_VIOLATION')
              return {
                id: row.id,
                conditions: {
                  model: row.model,
                  hardware: row.hardware,
                  benchmarkType: row.benchmark_type,
                  inputTokens: row.isl,
                  outputTokens: row.osl,
                },
                fixed: metadata,
                rawRowHashVersion: row.tailLatency.rawRowHashVersion,
                rawRowCanonicalJson: row.tailLatency.rawRowCanonicalJson,
                evaluation: evaluateTailLatency(row.tailLatency, limits),
              }
            }),
          }
    return {
      fixed: metadata,
      selection: {
        ...selection,
        selected: selection.selected.map((row) => {
          const publicRow = { ...row }
          delete publicRow.tailLatency
          return publicRow
        }),
      },
      ...(tailLatency === undefined ? {} : { tailLatency }),
      coverage: 'partial' as const,
      missingScope: '선택 표본 밖의 전체 구성·공급 지역·고객 업무 품질은 확인하지 않았습니다.',
      reliability: enterpriseBenchmarkReliability(
        fixed.reliabilitySample.n_success,
        fixed.reliabilitySample.total,
      ),
      auditFreshness: enterprisePublicReferenceFreshness(
        fixed.auditReference.generatedAt,
        fixed.auditReference.maxAgeDays,
        this.clock.now(),
        'historical_reference',
      ),
      publicationAllowed: false as const,
      customerQualityConfirmed: false as const,
    }
  }
}
