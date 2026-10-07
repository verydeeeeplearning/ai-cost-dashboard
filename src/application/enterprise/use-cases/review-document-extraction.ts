import type { Clock } from '@/application/ports/clock'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import type { EnterpriseCurrentRightsReader } from '../ports/evidence-repository'
import type {
  EnterpriseDocumentExtractor,
  EnterpriseDocumentExtractionRequest,
} from '../ports/document-extraction'
export class ReviewEnterpriseDocumentExtraction {
  constructor(
    private readonly deps: {
      readonly currentRights: EnterpriseCurrentRightsReader
      readonly extractor: EnterpriseDocumentExtractor
      readonly clock: Clock
    },
  ) {}
  async execute(
    context: EnterpriseEvidenceContext,
    sourceRevisionId: string,
    input: EnterpriseDocumentExtractionRequest,
  ) {
    const rights = await this.deps.currentRights.requireCurrentRights(
      context,
      sourceRevisionId,
      ['read', 'process'],
      this.deps.clock.now(),
    )
    const extraction = await this.deps.extractor.extract(input)
    return {
      rightsRevisionId: rights.id,
      extraction,
      automaticAdoptionAllowed: false as const,
      requiredAction:
        extraction.status === 'manual_review_required'
          ? ('review_layout' as const)
          : ('review_scope_and_mapping' as const),
    }
  }
}
