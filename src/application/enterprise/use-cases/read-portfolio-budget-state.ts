import type { PortfolioBudgetLinkReadRow } from '../ports/portfolio-budget-link-repository'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import { summarizeBudgetCommitments } from '@/domain/enterprise/budget-commitment-link'
import type { AllocationCashPayment } from '@/domain/enterprise/budget-commitment-link'
import type { EnterpriseDataReference } from '../access'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import { evidenceTargets, requireEvidenceReferenceAccess } from '../evidence-reference-access'
import { investmentToJson } from '../dtos/investment-json'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { PortfolioAuthorizationRecord } from '@/domain/enterprise/portfolio-authorization'
import type { BudgetCommitmentLink } from '@/domain/enterprise/budget-commitment-link'
import type { ProjectBaselineMappingRevision } from '@/domain/enterprise/project-baseline-mapping'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { EnterpriseInvestments } from './investments'

export interface PortfolioBudgetReadLink extends BudgetCommitmentLink {
  readonly baselineMappingRevisionId: string | null
  readonly mappingRevision: ProjectBaselineMappingRevision | null
}
export interface PortfolioBudgetReadState {
  readonly authorization: PortfolioAuthorizationRecord | null
  readonly links: readonly PortfolioBudgetReadLink[]
  readonly summary: ReturnType<typeof summarizeBudgetCommitments> | null
}
export interface PortfolioStateTarget {
  readonly scope: EnterpriseScope
  readonly portfolioId: string
}
export interface PortfolioStateReadDependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly investments: Pick<EnterpriseInvestments, 'readEvaluation' | 'readBaselineMapping'>
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const present = <T>(value: T | null): T => {
  if (value === null) throw new PlatformError('NOT_FOUND')
  return value
}
function scoped(scope: EnterpriseScope, value: EnterpriseScope): void {
  if (!same(scope.organizationId, value.organizationId) || scope.dataMode !== value.dataMode)
    throw new PlatformError('NOT_FOUND')
}
function evidenceReferences(revision: ProjectBaselineMappingRevision): EnterpriseDataReference[] {
  return revision.evidence.flatMap((ref) =>
    ref.scope === 'public'
      ? []
      : [
          {
            kind: 'organization' as const,
            organizationId: ref.organizationId,
            dataKind:
              ref.dataType === 'commercial_contract'
                ? ('commercial_contract' as const)
                : ref.dataType === 'organization_invoice'
                  ? ('billing' as const)
                  : ['telemetry', 'labor_record'].includes(ref.dataType)
                    ? ('measurement' as const)
                    : ref.dataType === 'editorial_assessment'
                      ? ('value' as const)
                      : ('organization_reference' as const),
          },
        ],
  )
}
/** 승인·예약은 읽기 snapshot에서만 조회하고 고정 원본·현재 권한을 반환 전에 다시 검사한다. */
export class ReadPortfolioBudgetState {
  constructor(private readonly dependencies: PortfolioStateReadDependencies) {}
  private request(
    context: RequestContext,
    input: PortfolioStateTarget,
    references: readonly EnterpriseDataReference[] = [],
  ) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.portfolioId, 'portfolioId')
    return {
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read' as const,
      references,
    }
  }
  private async authorization(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    input: PortfolioStateTarget,
  ) {
    await tx.currentAccess.requireReadAccess(this.request(context, input))
    const identity = present(await tx.portfolios.getById(input.scope, input.portfolioId))
    scoped(input.scope, identity)
    if (!same(identity.id, input.portfolioId)) throw new PlatformError('NOT_FOUND')
    const authorization = await tx.portfolios.getCurrentAuthorization(input.scope, identity.id)
    if (authorization !== null) scoped(input.scope, authorization)
    return authorization
  }
  private async fixed(
    context: RequestContext,
    input: PortfolioStateTarget,
    authorization: PortfolioAuthorizationRecord | null,
  ) {
    if (authorization === null) return
    const evaluation = await this.dependencies.investments.readEvaluation(context, {
      ...input,
      evaluationRunId: authorization.evaluationRunId,
      fingerprint: authorization.fingerprint,
    })
    if (!same(evaluation.portfolioRevisionId, authorization.portfolioRevisionId))
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async currentAuthorization(
    context: RequestContext,
    input: PortfolioStateTarget,
  ): Promise<PortfolioAuthorizationRecord | null> {
    const authorization = await this.dependencies.unitOfWork.readSnapshot((tx) =>
      this.authorization(tx, context, input),
    )
    await this.fixed(context, input, authorization)
    await this.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess(this.request(context, input)),
    )
    return authorization
  }
  async budgetLinks(
    context: RequestContext,
    input: PortfolioStateTarget,
  ): Promise<PortfolioBudgetReadState> {
    const snapshot = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      const authorization = await this.authorization(tx, context, input)
      if (authorization === null)
        return { authorization: null, links: [], summary: null, payments: [], mappingTargets: [] }
      const rows = await tx.budgetLinks.listAuthorizationLinks(input.scope, authorization.id)
      const payments = await tx.budgetLinks.listAllocationPayments(input.scope, authorization.id)
      const links: PortfolioBudgetReadLink[] = []
      const mappingTargets: PortfolioBudgetLinkReadRow['baselineMappingEvidenceTargets'][number][] =
        []
      for (const row of rows) {
        scoped(input.scope, row)
        if (
          !same(row.authorizationId, authorization.id) ||
          !same(row.portfolioRevisionId, authorization.portfolioRevisionId)
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const mappingId = row.baselineMappingRevisionId
        let mappingRevision: ProjectBaselineMappingRevision | null = null
        if (row.baseline === null) {
          if (mappingId !== null) throw new PlatformError('INTEGRITY_VIOLATION')
        } else {
          if (typeof mappingId !== 'string') throw new PlatformError('INTEGRITY_VIOLATION')
          assertEnterpriseUuid(mappingId, 'baselineMappingRevisionId')
          mappingRevision = present(
            await tx.baselineMappings.getMappingRevision(input.scope, mappingId),
          )
          scoped(input.scope, mappingRevision)
          if (
            !same(mappingRevision.id, mappingId) ||
            !same(mappingRevision.baselineId, row.baseline.id) ||
            !same(mappingRevision.projectId, row.baseline.projectId) ||
            mappingRevision.budgetBasis !== row.budgetBasis ||
            canonicalJson(mappingRevision.period) !== canonicalJson(row.period)
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
        }
        const { baselineMappingEvidenceTargets, ...link } = row
        mappingTargets.push(...baselineMappingEvidenceTargets)
        links.push({ ...link, baselineMappingRevisionId: mappingId, mappingRevision })
      }
      return {
        authorization,
        links,
        summary: summarizeBudgetCommitments(authorization, links, payments),
        payments,
        mappingTargets,
      }
    })
    await this.fixed(context, input, snapshot.authorization)
    for (const link of snapshot.links)
      if (link.mappingRevision !== null) {
        const revision = await this.dependencies.investments.readBaselineMapping(context, {
          scope: input.scope,
          revisionId: link.mappingRevision.id,
        })
        if (revision.payloadHash !== link.mappingRevision.payloadHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(this.request(context, input))
      for (const link of snapshot.links)
        if (link.mappingRevision !== null) {
          const revision = link.mappingRevision
          await tx.currentAccess.requireReadAccess({
            ...this.request(context, input, evidenceReferences(revision)),
            action: 'project.read',
          })
          for (const ref of revision.evidence) {
            const binding = snapshot.mappingTargets.find(
              (target) =>
                same(target.evidenceRevisionId, ref.revisionId) &&
                same(target.applicabilityRevisionId, ref.applicabilityRevisionId),
            )
            if (!binding) throw new PlatformError('VALIDATION_REQUIRED')
            await requireEvidenceReferenceAccess(
              tx,
              context,
              input.scope,
              [ref],
              [binding.target],
              'read',
            )
          }
        }
      await this.paymentAccess(tx, context, input, snapshot.payments)
    })
    return {
      authorization: snapshot.authorization,
      links: snapshot.links,
      summary: snapshot.summary,
    }
  }
  private async paymentAccess(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    input: PortfolioStateTarget,
    payments: readonly AllocationCashPayment[],
  ) {
    if (payments.length === 0) return
    await tx.currentAccess.requireReadAccess(
      this.request(context, input, [
        {
          kind: 'organization',
          organizationId: input.scope.organizationId,
          dataKind: 'commercial_contract',
        },
        { kind: 'organization', organizationId: input.scope.organizationId, dataKind: 'billing' },
      ]),
    )
    for (const payment of payments) {
      const contract = present(
        await tx.commercialContracts.getRevision(
          input.scope,
          payment.event.originRevision.revisionId,
        ),
      )
      scoped(input.scope, contract)
      if (!same(contract.entityId, payment.event.originRevision.entityId))
        throw new PlatformError('INTEGRITY_VIOLATION')
      const event = contract.paymentEvents.find((row) => row.id === payment.event.id)
      if (
        !event ||
        canonicalJson(investmentToJson(event)) !== canonicalJson(investmentToJson(payment.event))
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const targets = evidenceTargets([
        {
          ...input.scope,
          type: 'contract',
          contractId: contract.entityId,
          contractRevisionId: contract.id,
        },
      ])
      await requireEvidenceReferenceAccess(
        tx,
        context,
        input.scope,
        [...contract.evidence, ...event.evidence],
        targets,
        'read',
      )
    }
  }
}
