import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ProviderInputRef } from '@/domain/providers/provider-input-consumption'
import { assertProviderInputRef } from '@/domain/providers/provider-input-consumption'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { readProviderBinding } from './provider-offerings'
import type { ProviderEvidenceBindingManifest } from '@/domain/providers/provider-offering'
export async function readProviderInput(
  tx: Pick<EnterpriseReadPorts, 'providerOfferings' | 'evidence'>,
  scope: EnterpriseScope,
  ref: ProviderInputRef,
  purpose: 'integrity' | 'read' | 'process' | 'internal_report',
  at: string,
) {
  assertProviderInputRef(ref)
  if (!tx.providerOfferings) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  const input = await tx.providerOfferings.getFrozenInput(scope, ref.inputId)
  if (!input) throw new PlatformError('NOT_FOUND')
  if (input.payloadHash !== ref.inputHash)
    throw new PlatformError(purpose === 'integrity' ? 'INTEGRITY_VIOLATION' : 'STALE_REVISION')
  const price = await tx.providerOfferings.getPrice(scope, input.inputManifest.price.id)
  const offering = await tx.providerOfferings.getRevision(scope, input.offeringRevisionId)
  if (!price || !offering) throw new PlatformError('INTEGRITY_VIOLATION')
  if (price.priceBasis !== ref.priceBasis)
    throw new PlatformError(
      purpose === 'integrity' ? 'INTEGRITY_VIOLATION' : 'COMPARISON_SCOPE_MISMATCH',
    )
  const references: EnterpriseDataReference[] = []
  if (purpose !== 'integrity') {
    for (const pin of input.inputManifest.evidenceBindings) {
      const proof = await readProviderBinding(
        tx,
        { actor: { kind: 'anonymous' }, requestId: 'provider-input-access', now: new Date(at) },
        scope,
        input.offeringId,
        input.offeringRevisionId,
        pin,
        pin.role,
        purpose === 'process' ? 'process' : 'read',
      ).catch((error: unknown) => {
        if (
          purpose !== 'process' &&
          error instanceof PlatformError &&
          ['VALIDATION_BLOCKED', 'VALIDATION_REQUIRED'].includes(error.code)
        )
          throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
        throw error
      })
      const core = (b: ProviderEvidenceBindingManifest) => {
        const { processingRights: _rights, ...rest } = b
        void _rights
        return rest
      }
      if (canonicalJson(core(proof.manifest)) !== canonicalJson(core(pin)))
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (
        purpose === 'process' &&
        canonicalJson(proof.manifest.processingRights) !== canonicalJson(pin.processingRights)
      )
        throw new PlatformError(
          'VALIDATION_REQUIRED',
          '현재 처리 권리로 공급 입력을 다시 고정해야 합니다.',
        )
      if (purpose === 'internal_report')
        await tx.evidence
          .requireCurrentRights(pin.context, pin.source.id, ['read', 'internal_report'], at)
          .catch((error: unknown) => {
            if (
              error instanceof PlatformError &&
              ['VALIDATION_BLOCKED', 'VALIDATION_REQUIRED', 'EVIDENCE_ACCESS_REVOKED'].includes(
                error.code,
              )
            )
              throw new PlatformError('FORBIDDEN')
            throw error
          })
      references.push(proof.dataReference)
    }
  }
  return { input, price, offering, references }
}
