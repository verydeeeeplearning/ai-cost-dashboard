import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseDataReference } from '../access'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { summarizeResourceUsage } from '@/domain/enterprise/resource-pool'
import { enterpriseEvidenceDataReference } from '../evidence-access'

/** 호출자가 고정한 사용 개정만 같은 자원·기간·단위로 집계합니다. */
export class ReadResourceUsageSummary {
  constructor(private readonly uow: EnterpriseUnitOfWork) {}

  async execute(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly poolRevisionId: string
      readonly usageRevisionIds: readonly string[]
    },
  ) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.poolRevisionId, 'poolRevisionId')
    input.usageRevisionIds.forEach((id) => assertEnterpriseUuid(id, 'usageRevisionId'))
    if (
      input.usageRevisionIds.length > 1000 ||
      new Set(input.usageRevisionIds.map((id) => id.toLowerCase())).size !==
        input.usageRevisionIds.length
    )
      throw new PlatformError('VALIDATION_FAILED')
    const references: EnterpriseDataReference[] = []
    const access = () => ({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read' as const,
      references,
    })
    const result = await this.uow.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(access())
      const pool = await tx.resources.getRevision(input.scope, input.poolRevisionId)
      if (!pool) throw new PlatformError('NOT_FOUND')
      for (const line of pool.costLines)
        if (
          ['organization_invoice', 'telemetry', 'labor_record', 'commercial_contract'].includes(
            line.provenance.sourceKind,
          )
        )
          references.push(
            enterpriseEvidenceDataReference(
              { scope: 'organization', ...input.scope },
              line.provenance.sourceKind,
            ),
          )
      await tx.currentAccess.requireReadAccess(access())
      const usages = []
      for (const id of input.usageRevisionIds) {
        const usage = await tx.resources.getUsageRevision(input.scope, id)
        if (!usage) throw new PlatformError('NOT_FOUND')
        if (usage.poolRevisionId.toLowerCase() !== pool.id.toLowerCase())
          throw new PlatformError('NOT_FOUND')
        const source = await tx.resources.getUsageSource(input.scope, usage.sourceUsageId)
        if (!source) throw new PlatformError('INTEGRITY_VIOLATION')
        for (const ref of source.evidence) {
          assertEnterpriseEvidenceRef(ref, input.scope)
          references.push(
            enterpriseEvidenceDataReference(
              ref.scope === 'public'
                ? { scope: 'public' }
                : {
                    scope: 'organization',
                    organizationId: ref.organizationId,
                    dataMode: ref.dataMode,
                  },
              ref.dataType,
            ),
          )
        }
        await tx.currentAccess.requireReadAccess(access())
        usages.push(usage)
      }
      return {
        poolRevisionId: pool.id,
        usageRevisionIds: usages.map((row) => row.id),
        result: summarizeResourceUsage(pool, usages),
      }
    })
    await this.uow.readSnapshot((tx) => tx.currentAccess.requireReadAccess(access()))
    return result
  }
}
