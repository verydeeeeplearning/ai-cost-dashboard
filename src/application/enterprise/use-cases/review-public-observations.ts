import type { Clock } from '@/application/ports/clock'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  selectEnterprisePublicBenchmarkObservations,
  enterpriseBenchmarkReliability,
  enterprisePublicReferenceFreshness,
} from '@/domain/enterprise/public-evidence-observation'
import type { EnterprisePublicObservationReader } from '../ports/public-evidence-observation-reader'
export class ReviewEnterprisePublicObservations {
  constructor(
    private readonly reader: EnterprisePublicObservationReader,
    private readonly clock: Clock,
  ) {}
  async execute(
    revisionId: string,
    target: { readonly model: string; readonly inputTokens: number; readonly outputTokens: number },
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
    return {
      fixed: metadata,
      selection,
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
