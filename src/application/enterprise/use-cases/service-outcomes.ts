import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import {
  assertOutcomeDefinitionRevision,
  type OutcomeDefinitionRevision,
} from '@/domain/enterprise/outcome-definition'
import {
  assertWorkloadRequirementRevision,
  type WorkloadRequirementRevision,
} from '@/domain/enterprise/workload-requirement'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { enterpriseRevisionHash } from '../revision-hash'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'

type Metadata =
  | 'organizationId'
  | 'dataMode'
  | 'id'
  | 'entityId'
  | 'revisionNo'
  | 'parentRevisionId'
  | 'schemaVersion'
  | 'payloadHash'
  | 'createdAt'
  | 'createdBy'
  | 'serviceId'
export type OutcomeDefinitionFields = Omit<OutcomeDefinitionRevision, Metadata>
export type RequirementFields = Omit<WorkloadRequirementRevision, Metadata>
export type ServiceOutcomeKind = 'outcome_definition' | 'requirement'
export type ServiceOutcomeEdit = {
  readonly scope: EnterpriseScope
  readonly serviceId: string
  readonly parentRevisionId: string | null
} & (
  | { readonly kind: 'outcome_definition'; readonly fields: OutcomeDefinitionFields }
  | {
      readonly kind: 'requirement'
      readonly fields: RequirementFields
      readonly contractVersion?: 'token-supply-chain/1'
    }
)
export class ServiceOutcomes {
  constructor(
    private readonly d: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly ids: IdGenerator
      readonly capabilities: EnterpriseCapabilities
    },
  ) {}
  async authorizeReplay(
    c: RequestContext,
    input: ServiceOutcomeEdit,
    tx: EnterpriseTransactionalPorts,
  ) {
    if (
      input.kind === 'requirement' &&
      (input.fields.supplyChain !== undefined) !==
        (input.contractVersion === 'token-supply-chain/1')
    )
      throw new PlatformError('MALFORMED_REQUEST')
    assertEnterpriseWriterEnabled(this.d.capabilities, 'services')
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'measurement.manage',
      references: [
        {
          kind: 'organization',
          organizationId: input.scope.organizationId,
          dataKind: 'measurement',
        },
      ],
    })
    const service = await tx.services.getById(input.scope, input.serviceId)
    if (!service || service.archivedAt !== null) throw new PlatformError('NOT_FOUND')
    if (input.kind === 'requirement') {
      const definition = await tx.measurements.getOutcomeDefinition(
        input.scope,
        input.fields.definitionRevisionId,
      )
      if (!definition || definition.serviceId !== input.serviceId)
        throw new PlatformError('NOT_FOUND')
    }
    return actor
  }
  async save(
    c: RequestContext,
    input: ServiceOutcomeEdit,
    transaction?: EnterpriseTransactionalPorts | null,
  ): Promise<OutcomeDefinitionRevision | WorkloadRequirementRevision> {
    const work = async (tx: EnterpriseTransactionalPorts) => {
      const actor = await this.authorizeReplay(c, input, tx)
      const previous =
        input.parentRevisionId === null
          ? null
          : input.kind === 'outcome_definition'
            ? await tx.measurements.getOutcomeDefinition(input.scope, input.parentRevisionId)
            : await tx.measurements.getRequirement(input.scope, input.parentRevisionId)
      if (input.parentRevisionId !== null && (!previous || previous.serviceId !== input.serviceId))
        throw new PlatformError('NOT_FOUND')
      if (previous) assertSameEnterpriseScope(input.scope, previous)
      const metadata = {
        ...input.scope,
        serviceId: input.serviceId,
        id: this.d.ids.next(),
        entityId: previous?.entityId ?? this.d.ids.next(),
        revisionNo: (previous?.revisionNo ?? 0) + 1,
        parentRevisionId: previous?.id ?? null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: c.now.toISOString(),
        createdBy: actor.userId,
      }
      let revision: OutcomeDefinitionRevision | WorkloadRequirementRevision
      if (input.kind === 'outcome_definition') {
        const candidate = { ...input.fields, ...metadata }
        assertOutcomeDefinitionRevision(candidate)
        revision = {
          ...candidate,
          payloadHash: await enterpriseRevisionHash(candidate, this.d.hasher),
        }
        await tx.measurements.insertOutcomeDefinition(revision)
      } else {
        const definition = await tx.measurements.getOutcomeDefinition(
          input.scope,
          input.fields.definitionRevisionId,
        )
        if (!definition) throw new PlatformError('NOT_FOUND')
        const candidate = { ...input.fields, ...metadata }
        assertWorkloadRequirementRevision(candidate, definition)
        revision = {
          ...candidate,
          payloadHash: await enterpriseRevisionHash(candidate, this.d.hasher),
        }
        await tx.measurements.insertRequirement(revision)
      }
      try {
        await recordAuditEvent(
          { ...c, actor },
          {
            organizationId: input.scope.organizationId,
            action:
              input.kind === 'outcome_definition'
                ? 'enterprise.outcome_definition_revised'
                : 'enterprise.requirement_revised',
            targetId: revision.entityId,
            beforeRevisionId: previous?.id ?? null,
            afterRevisionId: revision.id,
            details: {
              serviceId: input.serviceId,
              revisionId: revision.id,
              generation: revision.revisionNo,
              dataMode: input.scope.dataMode,
            },
          },
          tx.audit,
        )
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      return revision
    }
    return transaction ? work(transaction) : this.d.unitOfWork.writeSnapshot(work)
  }
  async read(
    c: RequestContext,
    scope: EnterpriseScope,
    serviceId: string,
    kind: ServiceOutcomeKind,
    revisionId: string,
  ) {
    const request = {
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
      references: [
        {
          kind: 'organization' as const,
          organizationId: scope.organizationId,
          dataKind: 'measurement' as const,
        },
      ],
    }
    const result = await this.d.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(request)
      const revision =
        kind === 'outcome_definition'
          ? await tx.measurements.getOutcomeDefinition(scope, revisionId)
          : await tx.measurements.getRequirement(scope, revisionId)
      if (!revision || revision.serviceId !== serviceId) throw new PlatformError('NOT_FOUND')
      return revision
    })
    await this.d.unitOfWork.readSnapshot((tx) => tx.currentAccess.requireReadAccess(request))
    return result
  }
}
