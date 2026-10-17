import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { HistoricalElectricityTariff } from '@/domain/enterprise/historical-electricity-reference'
import { calculateHistoricalElectricityReference } from '@/domain/enterprise/historical-electricity-reference'
import type {
  FixedElectricityEvidence,
  SyntheticElectricityProfile,
} from './dtos/public-electricity-profile'
import { requireEvidenceReferenceAccess } from './evidence-reference-access'

export const ELECTRICITY_PROFILE_METHOD = 'synthetic-company-electricity/1'
export const ELECTRICITY_TARIFF_METHOD = 'historical-kepco-tariff/1'
export interface PublicElectricityReferencePolicy {
  readonly fixed: {
    readonly revisionId: string
    readonly itemId: string
    readonly normalizedHash: string
  }
  readonly sourceMarker: string
  readonly rawBytesHash: string
  readonly reference: HistoricalElectricityTariff
}
export async function readPublicElectricityFixedInputs(
  c: RequestContext,
  scope: EnterpriseScope,
  input: { readonly profile: FixedElectricityEvidence; readonly tariff: FixedElectricityEvidence },
  tx: EnterpriseReadPorts,
  deps: {
    readonly policy: PublicElectricityReferencePolicy
    readonly codec: { parse(raw: unknown): SyntheticElectricityProfile }
  },
  purpose: 'read' | 'process' | 'internal_report',
) {
  const profileContext = { ...scope, scope: 'organization' as const },
    publicContext = { scope: 'public' as const }
  const profileEvidence = await tx.evidence.getEvidence(
    profileContext,
    input.profile.ref.revisionId,
  )
  const tariffEvidence = await tx.evidence.getEvidence(publicContext, input.tariff.ref.revisionId)
  if (
    !profileEvidence ||
    !tariffEvidence ||
    profileEvidence.payloadHash !== input.profile.evidenceHash ||
    tariffEvidence.payloadHash !== input.tariff.evidenceHash ||
    profileEvidence.method !== ELECTRICITY_PROFILE_METHOD ||
    tariffEvidence.method !== ELECTRICITY_TARIFF_METHOD
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const profileCapture = await tx.evidence.getCapture(
    profileContext,
    profileEvidence.captureRevisionId,
  )
  const tariffCapture = await tx.evidence.getCapture(
    publicContext,
    tariffEvidence.captureRevisionId,
  )
  const publicSource = await tx.evidence.getSourceRevision(
    publicContext,
    tariffEvidence.sourceRevisionId,
  )
  if (
    !profileCapture ||
    !tariffCapture ||
    profileCapture.storage.kind !== 'native' ||
    tariffCapture.storage.kind !== 'native' ||
    tariffCapture.capture.rawBytesHash !== deps.policy.rawBytesHash ||
    publicSource?.sourceSchemaVersion !== deps.policy.sourceMarker ||
    publicSource.sourceKind !== 'official_price' ||
    tariffEvidence.measurementBoundary !== canonicalJson(deps.policy.fixed)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const profileBytes = await tx.evidence.readCaptureBytes(
    profileContext,
    profileCapture.id,
    c.now.toISOString(),
  )
  const tariffBytes = await tx.evidence.readCaptureBytes(
    publicContext,
    tariffCapture.id,
    c.now.toISOString(),
  )
  if (!profileBytes || !tariffBytes)
    throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
  let raw: unknown
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(profileBytes))
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
  const profile = deps.codec.parse(raw)
  if (
    profile.organizationId !== scope.organizationId ||
    profile.dataMode !== scope.dataMode ||
    profileEvidence.population !== profile.serviceId ||
    canonicalJson(profile.period) !== canonicalJson(profile.input.period) ||
    canonicalJson(profile.tariffReference) !== canonicalJson(deps.policy.fixed) ||
    !profileEvidence.provenance.syntheticDependency
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  await tx.currentAccess.requireReadAccess({
    actor: c.actor,
    organizationId: scope.organizationId,
    action: 'enterprise.read',
    references: profile.dataReferences,
  })
  await requireEvidenceReferenceAccess(
    tx,
    c,
    scope,
    [input.profile.ref, input.tariff.ref],
    [
      {
        type: 'business_service',
        entityId: profile.serviceId,
        revisionId: profile.serviceRevisionId,
      },
    ],
    purpose,
  )
  const frame = calculateHistoricalElectricityReference({
    profile: profile.input,
    reference: deps.policy.reference,
    adoption: profile.adoption,
  })
  return { profile, frame }
}
