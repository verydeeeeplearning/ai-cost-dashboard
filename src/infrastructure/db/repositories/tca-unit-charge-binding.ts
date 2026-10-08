import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { FixedChargeConversion } from '@/application/tca/ports/fixed-charge-conversion'
import type { TcaFixedEvidence } from '@/application/tca/fixed-evidence'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import { chargeConversionDocumentSchema } from '@/infrastructure/persistence/tca-unit-charge-schema'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
/** 읽기는 보존한 canonical 변환 사실과 capture hash만 대사한다. 현재 process 권리는 신규 저장에만 검사한다. */
export function validateFixedUnitCharge(
  line: CostLineRevision,
  bindings: readonly TcaFixedEvidence[],
  writing: boolean,
): void {
  if (!line.unitCharge) return
  const fail = () => new PlatformError(writing ? 'VALIDATION_FAILED' : 'INTEGRITY_VIOLATION')
  for (const fact of line.unitCharge.conversionFacts) {
    const fixed = bindings.find((b) => canonicalJson(b.ref) === canonicalJson(fact.evidence))
    const conversion =
      fact.document.kind === 'unit'
        ? line.unitCharge.input.unitConversion
        : line.unitCharge.input.fxConversion
    if (
      !fixed ||
      !conversion ||
      conversion.evidence.adopted !== true ||
      conversion.evidence.payloadHash !== fixed.binding.evidence.payloadHash ||
      fixed.binding.capture.id !== fact.captureRevisionId ||
      fixed.binding.capture.storage.kind !== 'native' ||
      fixed.binding.capture.capture.mode !== 'stored' ||
      fixed.binding.capture.capture.mimeType !== 'application/json' ||
      fixed.binding.capture.capture.encoding !== 'UTF-8' ||
      fixed.binding.capture.capture.rawBytesHash !== fact.rawBytesHash ||
      hash(canonicalJson(fact.document)) !== fact.rawBytesHash ||
      fixed.binding.capture.capture.byteLength !==
        Buffer.byteLength(canonicalJson(fact.document), 'utf8') ||
      !['exact', 'compatible'].includes(fixed.binding.applicability.status) ||
      Date.parse(fixed.binding.capture.createdAt) > Date.parse(line.createdAt) ||
      Date.parse(fixed.binding.applicability.createdAt) > Date.parse(line.createdAt)
    )
      throw fail()
  }
}
export async function readFixedChargeConversion(
  evidence: Pick<
    EnterpriseEvidenceRepository,
    'readFixedEvidenceBinding' | 'readCaptureBytes' | 'requireCurrentRights'
  >,
  boundary: CostBoundaryRevision,
  ref: EnterpriseEvidenceRef,
  at: string,
): Promise<FixedChargeConversion> {
  if (boundary.target.type !== 'service') throw new PlatformError('VALIDATION_FAILED')
  if (
    ref.scope === 'organization' &&
    (ref.organizationId !== boundary.organizationId || ref.dataMode !== boundary.dataMode)
  )
    throw new PlatformError('NOT_FOUND')
  const context =
    ref.scope === 'public'
      ? { scope: 'public' as const }
      : {
          scope: 'organization' as const,
          organizationId: boundary.organizationId,
          dataMode: boundary.dataMode,
        }
  const binding =
    (await evidence.readFixedEvidenceBinding(
      context,
      ref.revisionId,
      ref.applicabilityRevisionId,
      boundary.target.serviceRevisionId,
    )) ??
    (ref.scope === 'public'
      ? await evidence.readFixedEvidenceBinding(
          {
            scope: 'organization',
            organizationId: boundary.organizationId,
            dataMode: boundary.dataMode,
          },
          ref.revisionId,
          ref.applicabilityRevisionId,
          boundary.target.serviceRevisionId,
        )
      : null)
  if (
    !binding ||
    binding.source.context.scope !== ref.scope ||
    binding.source.sourceKind !== ref.dataType ||
    binding.applicability.target.type !== 'business_service' ||
    binding.applicability.target.entityId !== boundary.target.serviceId ||
    !['exact', 'compatible'].includes(binding.applicability.status) ||
    binding.capture.storage.kind !== 'native' ||
    binding.capture.capture.mode !== 'stored' ||
    binding.capture.capture.mimeType !== 'application/json' ||
    binding.capture.capture.encoding !== 'UTF-8'
  )
    throw new PlatformError('VALIDATION_FAILED')
  await evidence.requireCurrentRights(
    binding.source.context,
    binding.source.id,
    ['read', 'process', 'internal_report'],
    at,
  )
  const bytes = await evidence.readCaptureBytes(binding.capture.context, binding.capture.id, at)
  if (!bytes)
    throw new PlatformError('VALIDATION_REQUIRED', '변환 원문이 만료되었거나 보존되지 않았습니다.')
  let raw: unknown
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new PlatformError('VALIDATION_FAILED')
  }
  const parsed = chargeConversionDocumentSchema.safeParse(raw)
  if (
    !parsed.success ||
    Buffer.from(bytes).toString('utf8') !== canonicalJson(parsed.data) ||
    hash(canonicalJson(parsed.data)) !== binding.capture.capture.rawBytesHash
  )
    throw new PlatformError('VALIDATION_FAILED')
  return {
    fact: {
      evidence: ref,
      captureRevisionId: binding.capture.id,
      rawBytesHash: binding.capture.capture.rawBytesHash,
      document: parsed.data,
    },
    pin: {
      revisionId: binding.evidence.id,
      payloadHash: binding.evidence.payloadHash,
      adopted: true,
    },
  }
}
