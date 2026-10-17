import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { PublishedPublicEconomicBindingReader } from '@/application/enterprise/ports/public-economic-references'
import type { ReviseEnterpriseEvidenceInput } from '@/application/enterprise/use-cases/revise-evidence'
import type { EvidenceRightsReviewInput } from '@/application/enterprise/use-cases/review-source-rights'
import raw from '../reference-data/public-economic/aws-ec2-price-list-tokyo-20261009203134.json'
import { awsPriceListGpuSchema } from '../persistence/aws-price-list-gpu-schema'
import { AwsPublicGpuEconomicRegistry } from './aws-public-gpu-economic-registry'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'

const document = awsPriceListGpuSchema.parse(raw)
export function awsPriceListGpuDocument() {
  return structuredClone({
    ...document,
    normalizedHash: createHash('sha256').update(canonicalJson(document)).digest('hex'),
  })
}
export class AwsPriceListGpuRegistry extends AwsPublicGpuEconomicRegistry {
  constructor(bindings: PublishedPublicEconomicBindingReader) {
    super(bindings, document)
  }
}
export function prepareAwsPriceListGpuSource(): {
  revisionId: string
  normalizedHash: string
  source: ReviseEnterpriseEvidenceInput
  rights: EvidenceRightsReviewInput
} {
  const normalizedHash = createHash('sha256').update(canonicalJson(document)).digest('hex')
  return {
    revisionId: document.revisionId,
    normalizedHash,
    source: {
      sourceId: null,
      expected: { revisionId: null, generation: 0 },
      correction: null,
      fields: {
        sourceKind: 'official_price',
        publisher: document.publisher,
        sourceLocation: document.sourceLocation,
        accessMethod: 'link',
        sourceUnit: document.unit,
        sourceSchemaVersion: publishedPublicEconomicSourceMarker(
          document.revisionId,
          normalizedHash,
        ),
        catalogSourceId: null,
      },
    },
    rights: {
      evidenceLocation: document.reuseAssessment.evidenceLocation,
      permissions: { ...document.reuseAssessment.permissions },
      validFrom: null,
      validUntil: null,
      attribution: document.reuseAssessment.attribution,
      restrictions: [...document.reuseAssessment.restrictions],
    },
  }
}
