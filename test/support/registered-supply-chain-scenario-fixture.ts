import type { Hasher } from '@/application/ports/hasher'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import { parseRegisteredSupplyChainScenario } from '@/application/enterprise/registered-supply-chain-scenario-capture'
import type { RegisteredSupplyChainScenario } from '@/application/enterprise/registered-supply-chain-scenarios'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type {
  EnterpriseEvidenceSourceRevision,
  EnterpriseEvidenceCaptureRevision,
  EnterpriseEvidenceRevision,
  EnterpriseApplicabilityRevision,
  EnterpriseSourceStateRevision,
} from '@/domain/enterprise/evidence-source'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'

/** root의 격리 시연 fixture에서만 호출합니다. 고객 자료나 공개 원천을 새로 수집하지 않습니다. */
export async function registerSupplyChainScenarioFixture(input: {
  readonly repository: EnterpriseEvidenceRepository
  readonly hasher: Hasher
  readonly scope: EnterpriseScope
  readonly nextId: () => string
  readonly scenarioId: string
  readonly declaration: RegisteredSupplyChainScenario
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly actorId: string
  readonly at: string
  readonly observedProbe: boolean
  readonly probePopulationId?: string
  readonly probeUnit?: 'item' | 'request'
}) {
  const { repository, hasher, scope, nextId, declaration, at, actorId } = input
  parseRegisteredSupplyChainScenario(declaration)
  if (
    input.observedProbe &&
    (!input.probePopulationId?.trim() ||
      input.probeUnit === undefined ||
      declaration.probe === null)
  )
    throw new Error('등록된 합성 probe의 실제 모집단·단위·관측 구간이 필요합니다.')
  const context = {
    organizationId: scope.organizationId,
    dataMode: scope.dataMode,
    scope: 'organization' as const,
  }
  const meta = (id: string, entityId = nextId()): EnterpriseRevision => ({
    id,
    entityId,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: at,
    createdBy: actorId,
  })
  const fixed = async <T extends EnterpriseRevision>(value: T): Promise<T> => ({
    ...value,
    payloadHash: await enterpriseRevisionHash(value, hasher),
  })
  const source = await fixed<EnterpriseEvidenceSourceRevision>({
    ...meta(nextId()),
    context,
    sourceKind: 'synthetic_fixture',
    publisher: '합성 시연 fixture',
    sourceLocation: 'upload:registered-supply-chain-scenario',
    accessMethod: 'upload',
    sourceUnit: input.probeUnit ?? 'item',
    sourceSchemaVersion: 'registered-supply-chain-scenario/1',
    catalogSourceId: null,
  })
  await repository.insertSource({
    context,
    id: source.entityId,
    currentRevisionId: null,
    generation: 0,
    createdAt: at,
    updatedAt: at,
    createdBy: actorId,
  })
  if (
    !(await repository.saveSourceRevision(context, {
      revision: source,
      expectedRevisionId: null,
      expectedGeneration: 0,
    }))
  )
    throw new Error('source CAS 실패')
  const rights = await fixed<EnterpriseSourceRightsRevision>({
    ...meta(nextId()),
    sourceRevisionId: source.id,
    sourceKind: 'synthetic_fixture',
    checkedAt: at,
    evidenceLocation: 'document:synthetic-scenario-fixture-rights',
    validFrom: null,
    validUntil: null,
    attribution: '합성 시연',
    restrictions: [],
    permissions: {
      read: 'allowed',
      store: 'allowed',
      process: 'allowed',
      internal_report: 'allowed',
      external_report: 'denied',
      redistribute: 'denied',
    },
  })
  if (
    !(await repository.saveRightsRevision(context, {
      revision: rights,
      expectedRevisionId: null,
      expectedGeneration: 0,
    }))
  )
    throw new Error('rights CAS 실패')
  const state = await fixed<EnterpriseSourceStateRevision>({
    ...meta(nextId()),
    context,
    sourceRevisionId: source.id,
    state: 'available',
    replacementRevisionId: null,
    reasonCode: 'SYNTHETIC_SCENARIO_FIXTURE',
  })
  if (
    !(await repository.saveSourceState(context, {
      revision: state,
      expectedRevisionId: null,
      expectedGeneration: 0,
    }))
  )
    throw new Error('state CAS 실패')
  const text = JSON.stringify(declaration),
    bytes = new TextEncoder().encode(text),
    sourceHash = await hasher.sha256Hex(text)
  const capture = await fixed<EnterpriseEvidenceCaptureRevision>({
    ...meta(nextId()),
    context,
    sourceRevisionId: source.id,
    rightsRevisionId: rights.id,
    capture: {
      mode: 'stored',
      sourceLocation: source.sourceLocation,
      storageLocation: 'native:' + sourceHash,
      bodyStored: true,
      rawBytesHash: sourceHash,
      capturedAt: at,
      mimeType: 'application/json',
      encoding: 'utf-8',
      byteLength: bytes.byteLength,
    },
    storage: { kind: 'native' },
  })
  await repository.insertCapture(capture, bytes)
  const evidence = await fixed<EnterpriseEvidenceRevision>({
    ...meta(input.scenarioId),
    context,
    sourceRevisionId: source.id,
    captureRevisionId: capture.id,
    rightsRevisionId: rights.id,
    provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
    obtainedBy: input.observedProbe ? 'measured' : 'estimated',
    method: 'registered-supply-chain-scenario/1',
    population: input.observedProbe ? input.probePopulationId! : null,
    measurementBoundary: input.observedProbe
      ? 'one_replica_complete_lifecycle'
      : 'declared_supply_assumptions',
    originalUnit: input.probeUnit ?? 'item',
    completeness: 'complete',
    missingScope: null,
    referenceRevisionId: null,
  })
  await repository.insertEvidence(evidence)
  const applicability = await fixed<EnterpriseApplicabilityRevision>({
    ...meta(declaration.applicabilityRevisionId),
    context,
    evidenceContext: context,
    evidenceRevisionId: evidence.id,
    target: {
      type: 'business_service',
      entityId: input.serviceId,
      revisionId: input.serviceRevisionId,
    },
    status: 'exact',
    reviewedAs: 'general_reference',
    differences: [],
    reason: '같은 저장 안건의 합성 선언안입니다. 실제 고객 실행·관측·승인을 뜻하지 않습니다.',
    reviewerId: actorId,
    reviewedAt: at,
  })
  await repository.insertApplicability(applicability)
  return {
    scenarioId: evidence.id,
    sourceHash,
    source,
    capture,
    evidence,
    rights,
    state,
    applicability,
    bytes,
  }
}
