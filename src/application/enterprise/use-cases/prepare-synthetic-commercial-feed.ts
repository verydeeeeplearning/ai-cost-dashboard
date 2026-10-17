import { ReviseEnterpriseEvidence } from './revise-evidence'
import { ReviewEnterpriseSourceRights } from './review-source-rights'
import { ChangeEnterpriseEvidenceState } from './change-evidence-state'
import { RecordEnterpriseEvidence } from './record-evidence'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseUuid,
  type EnterpriseScope,
  type EnterprisePeriod,
} from '@/domain/enterprise/context'
import type { CommercialPlanFields } from '@/domain/enterprise/service-commercial-plan'
import type { PreparedSyntheticCommercialFeed } from '../prepared-commercial-feed'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'

/** 명시 prepare POST 전용입니다. source와 JSON identity mapping을 정상 E02 명령으로 저장합니다. */
export async function prepareSyntheticCommercialFeed(
  deps: EnterpriseEvidenceCommandDependencies,
  context: RequestContext,
  input: {
    scope: EnterpriseScope
    serviceId: string
    definitionRevisionId: string
    period: EnterprisePeriod
    unit: CommercialPlanFields['unit']
  },
  tx: ObservationTransactionalPorts,
  identity?: {
    readonly sourceEntityId: string
    readonly sourceRevisionId: string
    readonly mappingRevisionId: string
  },
): Promise<PreparedSyntheticCommercialFeed> {
  if (identity) {
    for (const value of Object.values(identity)) assertEnterpriseUuid(value)
    if (new Set(Object.values(identity)).size !== 3) throw new PlatformError('MALFORMED_REQUEST')
  }
  if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  await tx.currentAccess.requireWriteAccess({
    actor: context.actor,
    organizationId: input.scope.organizationId,
    action: 'enterprise.write',
    references: [
      { kind: 'organization', organizationId: input.scope.organizationId, dataKind: 'measurement' },
      { kind: 'organization', organizationId: input.scope.organizationId, dataKind: 'billing' },
    ],
  })
  const service = await tx.services.getById(input.scope, input.serviceId)
  const definition = await tx.measurements.getOutcomeDefinition(
    input.scope,
    input.definitionRevisionId,
  )
  if (
    !service ||
    service.archivedAt ||
    !definition ||
    definition.serviceId !== input.serviceId ||
    canonicalJson(definition.period) !== canonicalJson(input.period)
  )
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  const evidenceContext = { scope: 'organization' as const, ...input.scope }
  const mapping = {
    ...input.scope,
    serviceId: input.serviceId,
    definitionRevisionId: input.definitionRevisionId,
    period: input.period,
    unit: input.unit,
    mappingPurpose: 'commercial-revenue-json-identity/1' as const,
  }
  const text = canonicalJson(mapping),
    bytes = new TextEncoder().encode(text)
  const rawBytesHash = await deps.hasher.sha256Hex(text),
    location = `document:synthetic-commercial-mapping:${deps.ids.next()}`
  let sourceIds = 0
  const sourceDeps = identity
    ? {
        ...deps,
        ids: {
          next: () =>
            [identity.sourceEntityId, identity.sourceRevisionId][sourceIds++] ?? deps.ids.next(),
        },
      }
    : deps
  const { source } = await new ReviseEnterpriseEvidence(sourceDeps).execute(
    context.actor,
    evidenceContext,
    {
      sourceId: null,
      expected: { revisionId: null, generation: 0 },
      correction: null,
      fields: {
        sourceKind: 'synthetic_fixture',
        publisher: '합성 상품 매출 feed',
        sourceLocation: location,
        accessMethod: 'upload',
        sourceUnit: input.unit,
        sourceSchemaVersion: mapping.mappingPurpose,
        catalogSourceId: null,
      },
    },
    tx,
  )
  if (
    identity &&
    (source.entityId !== identity.sourceEntityId || source.id !== identity.sourceRevisionId)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const rights = await new ReviewEnterpriseSourceRights(deps).execute(
    context.actor,
    evidenceContext,
    source.id,
    {
      evidenceLocation: 'document:synthetic-commercial-internal-policy',
      permissions: {
        read: 'allowed',
        store: 'allowed',
        process: 'allowed',
        internal_report: 'allowed',
        external_report: 'denied',
        redistribute: 'denied',
      },
      validFrom: null,
      validUntil: null,
      attribution:
        '작성한 합성 거래와 identity mapping입니다. 실제 고객 매출·공개 원문 license를 확인하지 않았습니다.',
      restrictions: ['SYNTHETIC_ONLY'],
    },
    { revisionId: null, generation: 0 },
    tx,
  )
  await new ChangeEnterpriseEvidenceState(deps).execute(
    context.actor,
    evidenceContext,
    source.id,
    { state: 'available', reasonCode: 'SYNTHETIC_COMMERCIAL_FEED' },
    { revisionId: null, generation: 0 },
    tx,
  )
  let evidenceIds = 0
  // capture의 두 ID는 새로 만들고 mapping 개정 ID만 명시한 고정 binding을 사용합니다.
  const evidenceDeps = identity
    ? {
        ...deps,
        ids: { next: () => (evidenceIds++ === 2 ? identity.mappingRevisionId : deps.ids.next()) },
      }
    : deps
  const { evidence } = await new RecordEnterpriseEvidence(evidenceDeps).execute(
    context.actor,
    evidenceContext,
    {
      sourceRevisionId: source.id,
      rightsRevisionId: rights.id,
      capture: {
        mode: 'stored',
        sourceLocation: location,
        storageLocation: `native:${rawBytesHash}`,
        bodyStored: true,
        rawBytesHash,
        capturedAt: context.now.toISOString(),
        mimeType: 'application/json',
        encoding: 'utf-8',
        byteLength: bytes.byteLength,
      },
      storage: { kind: 'native' },
      fields: {
        obtainedBy: 'estimated',
        method: mapping.mappingPurpose,
        population: input.serviceId,
        measurementBoundary: canonicalJson({
          definitionRevisionId: input.definitionRevisionId,
          period: input.period,
        }),
        originalUnit: input.unit,
        completeness: 'complete',
        missingScope: null,
        referenceRevisionId: null,
        syntheticDependency: true,
      },
    },
    bytes,
    tx,
  )
  if (identity && evidence.id !== identity.mappingRevisionId)
    throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    ...mapping,
    dataMode: 'demo',
    sourceRevisionId: source.id,
    mappingRevisionId: evidence.id,
    mappingHash: evidence.payloadHash,
  }
}
