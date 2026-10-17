import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { enterpriseEvidenceRevisionSchema } from '@/infrastructure/persistence/enterprise-evidence-schema'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineMutationRoute, type MutationContext } from '../route'
import type { EnterpriseEvidenceApiDependencies } from './enterprise-evidence-api'
import type { TransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { EnterpriseEvidenceWriteContext } from '@/application/enterprise/ports/evidence-unit-of-work'

const bodySchema = z.strictObject({
  context: z.strictObject({
    scope: z.literal('organization'),
    organizationId: enterpriseUuidSchema,
    dataMode: z.literal('demo'),
  }),
  sourceRevisionId: enterpriseUuidSchema,
  rightsRevisionId: enterpriseUuidSchema,
  document: z
    .string()
    .min(1)
    .max(262144)
    .refine((value) => new TextEncoder().encode(value).byteLength <= 262144),
  fields: z.strictObject({
    obtainedBy: z.literal('estimated'),
    method: enterpriseEvidenceRevisionSchema.shape.method,
    population: enterpriseEvidenceRevisionSchema.shape.population,
    measurementBoundary: enterpriseEvidenceRevisionSchema.shape.measurementBoundary,
    originalUnit: enterpriseEvidenceRevisionSchema.shape.originalUnit,
    completeness: enterpriseEvidenceRevisionSchema.shape.completeness,
    missingScope: enterpriseEvidenceRevisionSchema.shape.missingScope,
    referenceRevisionId: z.null(),
    syntheticDependency: z.literal(true),
  }),
})

/** 자체 계획 입력만 원문으로 보존합니다. 고객 자료 수입 경로를 활성화하지 않습니다. */
export function createEnterpriseAssumptionDocumentRoute(deps: EnterpriseEvidenceApiDependencies) {
  const record = new RecordEnterpriseEvidence({
    uow: deps.evidenceUow,
    clock: deps.clock,
    hasher: deps.hasher,
    ids: deps.ids,
  })
  type Context = MutationContext<
    z.infer<typeof bodySchema>,
    TransactionalPorts & EnterpriseEvidenceWriteContext
  >
  const authorize = async (context: Context) => {
    if (!deps.evidenceWriterEnabled) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const tx = context.transaction
    if (!tx) throw new PlatformError('INTEGRITY_VIOLATION')
    const scope = context.body.context
    await tx.evidenceAccess.requireEvidenceWrite(context.actor, scope)
    const source = await tx.evidence.getSourceRevision(scope, context.body.sourceRevisionId)
    const control = await tx.evidence.getSourceControl(scope, context.body.sourceRevisionId)
    if (!source || !control) throw new PlatformError('NOT_FOUND')
    if (source.sourceKind !== 'user_assumption') throw new PlatformError('VALIDATION_FAILED')
    if (control.currentRightsRevisionId !== context.body.rightsRevisionId)
      throw new PlatformError('REVISION_CONFLICT')
    const rights = await tx.evidence.getRightsRevision(scope, context.body.rightsRevisionId)
    if (
      !rights ||
      control.state !== 'available' ||
      (['read', 'store', 'process'] as const).some(
        (use) => !decideEnterpriseSourceUse(rights, use, deps.clock.now()).allowed,
      )
    )
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    return source
  }
  return defineMutationRoute(
    {
      method: 'POST',
      route: '/api/enterprise/evidence/assumption-documents',
      schema: bodySchema,
      authorizeReplay: authorize,
      handle: async (context) => {
        const source = await authorize(context)
        const bytes = new TextEncoder().encode(context.body.document)
        const hash = await deps.hasher.sha256Hex(context.body.document)
        const result = await record.execute(
          context.actor,
          context.body.context,
          {
            sourceRevisionId: source.id,
            rightsRevisionId: context.body.rightsRevisionId,
            capture: {
              mode: 'stored',
              sourceLocation: source.sourceLocation,
              storageLocation: `native:${hash}`,
              bodyStored: true,
              rawBytesHash: hash,
              capturedAt: deps.clock.now(),
              mimeType: 'text/plain',
              encoding: 'UTF-8',
              byteLength: bytes.byteLength,
            },
            storage: { kind: 'native' },
            fields: context.body.fields,
          },
          bytes,
          context.transaction!,
        )
        if (context.actor.kind !== 'user') throw new PlatformError('INTEGRITY_VIOLATION')
        await deps.recordEvidenceAudit(
          { ...context, actor: { ...context.actor, userId: result.evidence.createdBy } },
          {
            action: 'enterprise.evidence.recorded',
            organizationId: context.body.context.organizationId,
            targetId: result.evidence.entityId,
            beforeRevisionId: null,
            afterRevisionId: result.evidence.id,
            details: {
              revisionId: result.evidence.id,
              generation: result.evidence.revisionNo,
              dataMode: 'demo',
              reasonCode: 'OWNED_DOCUMENT_RECORDED',
            },
          },
          context.transaction!.audit,
        )
        return { status: 201, body: result, headers: { 'Cache-Control': 'private, no-store' } }
      },
    },
    deps,
  )
}
