import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertBusinessServiceRevision,
  type BusinessService,
  type BusinessServiceRevision,
} from '@/domain/enterprise/business-service'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import { enterpriseRevisionHash } from '../revision-hash'
import type { BusinessServiceFieldsDto, BusinessServiceViewDto } from '../dtos/services'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'

export type BusinessServiceFields = BusinessServiceFieldsDto
export type BusinessServiceView = BusinessServiceViewDto
export interface CreateBusinessServiceInput {
  readonly scope: EnterpriseScope
  readonly fields: BusinessServiceFields
}
export interface ReviseBusinessServiceInput extends CreateBusinessServiceInput {
  readonly serviceId: string
  readonly expectedRevisionId: string
  readonly expectedGeneration: number
}

export class BusinessServices {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly ids: IdGenerator
      readonly capabilities: EnterpriseCapabilities
    },
  ) {}

  async create(
    context: RequestContext,
    input: CreateBusinessServiceInput,
    transaction?: EnterpriseTransactionalPorts | null,
  ): Promise<BusinessServiceView> {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'services')
    assertEnterpriseScope(input.scope)
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const service: BusinessService = {
        ...input.scope,
        id: this.dependencies.ids.next(),
        currentRevisionId: null,
        generation: 0,
        createdAt: context.now.toISOString(),
        updatedAt: context.now.toISOString(),
        createdBy: actor.userId,
        archivedAt: null,
      }
      const revision = await this.revision(input, service.id, actor.userId, context.now, null)
      await tx.services.insert(service)
      if (
        !(await tx.services.saveRevision(input.scope, {
          serviceId: service.id,
          revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.service.created',
          targetId: service.id,
          afterRevisionId: revision.id,
          details: { revisionId: revision.id, generation: 1, dataMode: input.scope.dataMode },
        },
        tx.audit,
      )
      return { service: { ...service, currentRevisionId: revision.id, generation: 1 }, revision }
    })
  }

  async revise(
    context: RequestContext,
    input: ReviseBusinessServiceInput,
    transaction?: EnterpriseTransactionalPorts | null,
  ): Promise<BusinessServiceView> {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'services')
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.serviceId)
    assertEnterpriseUuid(input.expectedRevisionId)
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const service = await tx.services.getById(input.scope, input.serviceId)
      if (service === null || service.archivedAt !== null) throw new PlatformError('NOT_FOUND')
      if (
        service.currentRevisionId !== input.expectedRevisionId ||
        service.generation !== input.expectedGeneration
      )
        throw new PlatformError('STALE_REVISION')
      const previous = await tx.services.getRevision(input.scope, input.expectedRevisionId)
      if (previous === null || previous.entityId !== service.id)
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (Date.parse(service.updatedAt) > context.now.getTime())
        throw new PlatformError('VALIDATION_FAILED')
      const revision = await this.revision(input, service.id, actor.userId, context.now, previous)
      if (
        !(await tx.services.saveRevision(input.scope, {
          serviceId: service.id,
          revision,
          expectedRevisionId: input.expectedRevisionId,
          expectedGeneration: input.expectedGeneration,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.service.revised',
          targetId: service.id,
          beforeRevisionId: previous.id,
          afterRevisionId: revision.id,
          details: {
            fields: (Object.keys(input.fields) as (keyof BusinessServiceFields)[]).filter(
              (key) => canonicalJson(previous[key]) !== canonicalJson(revision[key]),
            ),
            generation: revision.revisionNo,
          },
        },
        tx.audit,
      )
      return {
        service: {
          ...service,
          currentRevisionId: revision.id,
          generation: revision.revisionNo,
          updatedAt: context.now.toISOString(),
        },
        revision,
      }
    })
  }

  async read(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly serviceId: string
      readonly revisionId?: string
    },
  ): Promise<BusinessServiceView> {
    assertEnterpriseUuid(input.serviceId)
    if (input.revisionId !== undefined) assertEnterpriseUuid(input.revisionId)
    return this.readCurrent(context, input.scope, async (tx) => {
      const service = await tx.services.getById(input.scope, input.serviceId)
      if (service === null) throw new PlatformError('NOT_FOUND')
      const revisionId = input.revisionId ?? service.currentRevisionId
      if (revisionId === null) throw new PlatformError('NOT_FOUND')
      const revision = await tx.services.getRevision(input.scope, revisionId)
      if (revision === null || revision.entityId !== service.id)
        throw new PlatformError('NOT_FOUND')
      return { service, revision }
    })
  }

  async list(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly limit: number
      readonly after?: { readonly updatedAt: string; readonly id: string }
    },
  ): Promise<readonly BusinessServiceView[]> {
    if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100)
      throw new PlatformError('VALIDATION_FAILED')
    return this.readCurrent(context, input.scope, async (tx) => {
      const services = await tx.services.list(input.scope, {
        limit: input.limit,
        ...(input.after === undefined ? {} : { after: input.after }),
      })
      const views: BusinessServiceView[] = []
      for (const service of services) {
        if (service.currentRevisionId === null) continue
        const revision = await tx.services.getRevision(input.scope, service.currentRevisionId)
        if (revision === null || revision.entityId !== service.id)
          throw new PlatformError('INTEGRITY_VIOLATION')
        views.push({ service, revision })
      }
      return views
    })
  }

  private write<T>(
    transaction: EnterpriseTransactionalPorts | null | undefined,
    work: (tx: EnterpriseTransactionalPorts) => Promise<T>,
  ): Promise<T> {
    return transaction ? work(transaction) : this.dependencies.unitOfWork.writeSnapshot(work)
  }

  private async readCurrent<T>(
    context: RequestContext,
    scope: EnterpriseScope,
    work: (tx: EnterpriseReadPorts) => Promise<T>,
  ): Promise<T> {
    assertEnterpriseScope(scope)
    const request = {
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
    }
    const result = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(request)
      return work(tx)
    })
    await this.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess(request),
    )
    return result
  }

  private async revision(
    input: CreateBusinessServiceInput,
    entityId: string,
    createdBy: string,
    now: Date,
    previous: BusinessServiceRevision | null,
  ): Promise<BusinessServiceRevision> {
    const revision: BusinessServiceRevision = {
      ...input.scope,
      ...input.fields,
      id: this.dependencies.ids.next(),
      entityId,
      revisionNo: (previous?.revisionNo ?? 0) + 1,
      parentRevisionId: previous?.id ?? null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: now.toISOString(),
      createdBy,
      lifecycleState: input.fields.lifecycleState ?? previous?.lifecycleState ?? 'proposed',
      outcomeDefinitionRevisionIds:
        input.fields.outcomeDefinitionRevisionIds ?? previous?.outcomeDefinitionRevisionIds ?? [],
      operatingModelRevisionId: previous?.operatingModelRevisionId ?? null,
      requirementRevisionId:
        input.fields.requirementRevisionId === undefined
          ? (previous?.requirementRevisionId ?? null)
          : input.fields.requirementRevisionId,
    }
    assertBusinessServiceRevision(revision)
    return {
      ...revision,
      payloadHash: await enterpriseRevisionHash(revision, this.dependencies.hasher),
    }
  }
}
