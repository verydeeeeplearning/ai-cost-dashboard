import { evidenceTargets, requireEvidenceReferenceAccess } from '../evidence-reference-access'
import { projectPortfolioChoiceDisplays } from '../mappers/portfolio-choice-display'
import { resolveDecisionTargetReferences } from '../decision-target-access'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import type { AuditAction } from '@/domain/platform/audit/audit-action'
import { assertEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type { BusinessService } from '@/domain/enterprise/business-service'
import {
  assertResourcePoolRevision,
  summarizeResourceUsage,
  type ResourcePoolRevision,
  type ResourceUsageRevision,
} from '@/domain/enterprise/resource-pool'
import {
  evaluateResourceAllocation,
  type ResourceAllocationRevision,
} from '@/domain/enterprise/resource-allocation-revision'
import {
  assertProjectBaselineMappingRevision,
  type ProjectBaselineMappingRevision,
} from '@/domain/enterprise/project-baseline-mapping'
import type { ResourceUsageSource } from '@/domain/enterprise/resource-usage-source'
import {
  assertCommercialContractRevision,
  type CommercialContractRevision,
} from '@/domain/enterprise/commercial-contract'
import { assertPortfolioRevision, type PortfolioRevision } from '@/domain/enterprise/portfolio'
import {
  assertPortfolioDecisionRecord,
  assertPortfolioAuthorization,
  type PortfolioAuthorizationRecord,
  type PortfolioDecisionRecord,
} from '@/domain/enterprise/portfolio-authorization'
import {
  assertBudgetCommitmentLink,
  linkReservedBudget,
  splitReservedBudget,
  summarizeBudgetCommitments,
  type BudgetCommitmentLink,
} from '@/domain/enterprise/budget-commitment-link'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type { EnterpriseDataReference } from '../access'
import {
  assertEnterpriseWriterEnabled,
  type EnterpriseCapabilities,
  type EnterpriseFeature,
} from '../capabilities'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type { StoredPortfolioEvaluation } from '../ports/portfolio-repository'
import { investmentToJson } from '../dtos/investment-json'
import { evaluatePortfolioReview } from './evaluate-portfolio'
import { EnterpriseDecisions } from './decisions'
import type { SupplyChainComparisonHydrator } from '../ports/supply-chain-comparison-hydrator'
import type { EvaluatePortfolioInput } from '../dtos/portfolio-evaluation'

type Fields<T> = Omit<T, keyof EnterpriseScope | keyof EnterpriseRevision>
export type ResourceFields = Fields<ResourcePoolRevision>
export type ContractFields = Omit<Fields<CommercialContractRevision>, 'paymentEvents'> & {
  readonly paymentEvents: readonly Omit<
    import('@/domain/enterprise/contract-cash-schedule').CashEvent,
    'originRevision' | keyof EnterpriseScope
  >[]
}
export type PortfolioFields = Fields<PortfolioRevision>
export interface InvestmentEdit<T> {
  readonly scope: EnterpriseScope
  readonly entityId?: string
  readonly expectedRevisionId?: string | null
  readonly expectedGeneration?: number
  readonly fields: T
}
export interface PortfolioTarget {
  readonly scope: EnterpriseScope
  readonly portfolioId: string
  readonly revisionId: string
}
const same = (left: string | null, right: string | null) =>
  left?.toLowerCase() === right?.toLowerCase()
const present = <T>(value: T | null): T => {
  if (value === null) throw new PlatformError('NOT_FOUND')
  return value
}
function evidenceReferences(
  scope: EnterpriseScope,
  refs: readonly import('@/domain/enterprise/context').EnterpriseEvidenceRef[],
): EnterpriseDataReference[] {
  return refs.map((ref) =>
    ref.scope === 'public'
      ? { kind: 'public' }
      : {
          kind: 'organization',
          organizationId: ref.organizationId,
          dataKind:
            ref.dataType === 'commercial_contract'
              ? 'commercial_contract'
              : ref.dataType === 'organization_invoice'
                ? 'billing'
                : ['telemetry', 'labor_record'].includes(ref.dataType)
                  ? 'measurement'
                  : ref.dataType === 'editorial_assessment'
                    ? 'value'
                    : 'organization_reference',
        },
  )
}
/** 저장 명령마다 현재 권한·고정 개정·감사와 같은 transaction을 사용한다. */
export class EnterpriseInvestments {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly ids: IdGenerator
      readonly capabilities: EnterpriseCapabilities
      readonly supplyChainHydrator?: SupplyChainComparisonHydrator
    },
  ) {}
  private write<T>(
    tx: EnterpriseTransactionalPorts | null | undefined,
    work: (tx: EnterpriseTransactionalPorts) => Promise<T>,
  ) {
    return tx ? work(tx) : this.dependencies.unitOfWork.writeSnapshot(work)
  }
  private request(
    context: RequestContext,
    scope: EnterpriseScope,
    action: PlatformAction,
    references: readonly EnterpriseDataReference[] = [],
  ) {
    assertEnterpriseScope(scope)
    return { actor: context.actor, organizationId: scope.organizationId, action, references }
  }
  private async metadata(
    context: RequestContext,
    scope: EnterpriseScope,
    actorId: string,
    previous: EnterpriseRevision | null,
    entityId: string,
  ) {
    return {
      ...scope,
      id: this.dependencies.ids.next(),
      entityId,
      revisionNo: (previous?.revisionNo ?? 0) + 1,
      parentRevisionId: previous?.id ?? null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: context.now.toISOString(),
      createdBy: actorId,
    }
  }
  private async hash<T extends EnterpriseRevision>(revision: T): Promise<T> {
    const fields = Object.fromEntries(
      Object.entries(revision).filter(([key]) => key !== 'payloadHash'),
    )
    return {
      ...revision,
      payloadHash: await this.dependencies.hasher.sha256Hex(
        canonicalJson(investmentToJson(fields)),
      ),
    }
  }
  private identity(
    context: RequestContext,
    scope: EnterpriseScope,
    actorId: string,
  ): BusinessService {
    return {
      ...scope,
      id: this.dependencies.ids.next(),
      currentRevisionId: null,
      generation: 0,
      createdAt: context.now.toISOString(),
      updatedAt: context.now.toISOString(),
      createdBy: actorId,
      archivedAt: null,
    }
  }
  private async audit(
    tx: EnterpriseTransactionalPorts,
    context: RequestContext,
    actor: Awaited<ReturnType<EnterpriseTransactionalPorts['currentAccess']['requireWriteAccess']>>,
    action: AuditAction,
    targetId: string,
    details: Readonly<Record<string, string | number | boolean | null | readonly string[]>>,
    beforeRevisionId?: string | null,
    afterRevisionId?: string,
  ) {
    await recordAuditEvent(
      { ...context, actor },
      {
        organizationId: String(details.organizationId),
        action,
        targetId,
        details: Object.fromEntries(
          Object.entries(details).filter(([key]) => key !== 'organizationId'),
        ),
        ...(beforeRevisionId === undefined ? {} : { beforeRevisionId }),
        ...(afterRevisionId === undefined ? {} : { afterRevisionId }),
      },
      tx.audit,
    )
  }
  private checkHead(
    identity: BusinessService,
    input: { expectedRevisionId?: string | null; expectedGeneration?: number },
  ) {
    if (identity.archivedAt !== null) throw new PlatformError('NOT_FOUND')
    if (
      !same(identity.currentRevisionId, input.expectedRevisionId ?? null) ||
      identity.generation !== (input.expectedGeneration ?? 0)
    )
      throw new PlatformError('STALE_REVISION')
  }
  private async edit<
    T extends ResourcePoolRevision | CommercialContractRevision | PortfolioRevision,
  >(
    context: RequestContext,
    input: InvestmentEdit<Fields<T>>,
    kind: 'resource' | 'contract' | 'portfolio',
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    const feature: EnterpriseFeature =
      kind === 'resource'
        ? 'resources'
        : kind === 'contract'
          ? 'commercial_contracts'
          : 'portfolios'
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, feature)
    return this.write(transaction, async (tx) => {
      const action =
        kind === 'resource'
          ? 'resource.manage'
          : kind === 'contract'
            ? 'commercial_contract.manage'
            : 'portfolio.write'
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, action),
      )
      const repository =
        kind === 'resource'
          ? tx.resources
          : kind === 'contract'
            ? tx.commercialContracts
            : tx.portfolios
      const identity = input.entityId
        ? present(await repository.getById(input.scope, input.entityId))
        : this.identity(context, input.scope, actor.userId)
      this.checkHead(identity, input)
      const previous = identity.currentRevisionId
        ? present(await repository.getRevision(input.scope, identity.currentRevisionId))
        : null
      if (
        previous &&
        (!same(previous.entityId, identity.id) || previous.revisionNo !== identity.generation)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const meta = await this.metadata(context, input.scope, actor.userId, previous, identity.id)
      const draft = { ...input.fields, ...meta } as T
      const revision = await this.hash(
        kind === 'contract'
          ? ({
              ...draft,
              paymentEvents: (draft as CommercialContractRevision).paymentEvents.map((event) => ({
                ...event,
                ...input.scope,
                originRevision: { entityId: meta.entityId, revisionId: meta.id },
              })),
            } as T)
          : draft,
      )
      if (kind === 'resource') {
        assertResourcePoolRevision(revision as ResourcePoolRevision)
        await tx.currentAccess.requireWriteAccess(
          this.request(
            context,
            input.scope,
            action,
            this.costReferences(input.scope, (revision as ResourcePoolRevision).costLines),
          ),
        )
      } else if (kind === 'contract') {
        const contract = revision as CommercialContractRevision
        assertCommercialContractRevision(contract)
        await tx.currentAccess.requireWriteAccess(
          this.request(
            context,
            input.scope,
            action,
            evidenceReferences(input.scope, contract.evidence),
          ),
        )
      } else {
        assertPortfolioRevision(revision as PortfolioRevision)
        await this.loadPortfolioInputs(
          tx,
          context,
          revision as PortfolioRevision,
          'portfolio.write',
        )
      }
      if (!input.entityId) await repository.insert(identity)
      const edit = {
        revision,
        expectedRevisionId: input.expectedRevisionId ?? null,
        expectedGeneration: input.expectedGeneration ?? 0,
      }
      const saved =
        kind === 'resource'
          ? await tx.resources.saveRevision(input.scope, {
              ...edit,
              revision: revision as ResourcePoolRevision,
            })
          : kind === 'contract'
            ? await tx.commercialContracts.saveRevision(input.scope, {
                ...edit,
                revision: revision as CommercialContractRevision,
              })
            : await tx.portfolios.saveRevision(input.scope, {
                ...edit,
                revision: revision as PortfolioRevision,
              })
      if (!saved) throw new PlatformError('STALE_REVISION')
      await this.audit(
        tx,
        context,
        actor,
        kind === 'resource'
          ? 'enterprise.resource_pool_revised'
          : kind === 'contract'
            ? 'enterprise.commercial_contract_revised'
            : 'enterprise.portfolio_revised',
        identity.id,
        {
          organizationId: input.scope.organizationId,
          revisionId: revision.id,
          generation: revision.revisionNo,
          dataMode: input.scope.dataMode,
        },
        previous?.id ?? null,
        revision.id,
      )
      return {
        identity: {
          ...identity,
          currentRevisionId: revision.id,
          generation: revision.revisionNo,
          updatedAt: revision.createdAt,
        },
        revision,
      }
    })
  }
  reviseResource(
    context: RequestContext,
    input: InvestmentEdit<ResourceFields>,
    tx?: EnterpriseTransactionalPorts | null,
  ) {
    return this.edit<ResourcePoolRevision>(context, input, 'resource', tx)
  }
  reviseContract(
    context: RequestContext,
    input: InvestmentEdit<ContractFields>,
    tx?: EnterpriseTransactionalPorts | null,
  ) {
    return this.edit<CommercialContractRevision>(
      context,
      input as unknown as InvestmentEdit<Fields<CommercialContractRevision>>,
      'contract',
      tx,
    )
  }
  revisePortfolio(
    context: RequestContext,
    input: InvestmentEdit<PortfolioFields>,
    tx?: EnterpriseTransactionalPorts | null,
  ) {
    return this.edit<PortfolioRevision>(context, input, 'portfolio', tx)
  }
  async read(
    context: RequestContext,
    input: { scope: EnterpriseScope; entityId: string; revisionId?: string },
    kind: 'resource' | 'contract' | 'portfolio',
  ) {
    let references: EnterpriseDataReference[] = []
    const action = kind === 'contract' ? 'commercial_contract.read' : 'enterprise.read'
    const value = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(this.request(context, input.scope, action))
      const repo =
        kind === 'resource'
          ? tx.resources
          : kind === 'contract'
            ? tx.commercialContracts
            : tx.portfolios
      const identity = present(await repo.getById(input.scope, input.entityId))
      const revision = present(
        await repo.getRevision(
          input.scope,
          present(input.revisionId ?? identity.currentRevisionId),
        ),
      )
      if (!same(revision.entityId, identity.id)) throw new PlatformError('NOT_FOUND')
      if (kind === 'resource')
        references = this.costReferences(input.scope, (revision as ResourcePoolRevision).costLines)
      if (kind === 'contract')
        references = evidenceReferences(
          input.scope,
          (revision as CommercialContractRevision).evidence,
        )
      if (kind === 'portfolio')
        references = (
          await this.loadPortfolioInputs(tx, context, revision as PortfolioRevision, action)
        ).references
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, action, references),
      )
      const choiceDisplays =
        kind === 'portfolio'
          ? await projectPortfolioChoiceDisplays(
              input.scope,
              (revision as PortfolioRevision).choices,
              tx,
            )
          : undefined
      return { identity, revision, ...(choiceDisplays === undefined ? {} : { choiceDisplays }) }
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, action, references),
      )
      if (kind === 'portfolio') {
        const fresh = await this.target(tx, {
          scope: input.scope,
          portfolioId: value.identity.id,
          revisionId: value.revision.id,
        })
        if (fresh.revision.payloadHash !== value.revision.payloadHash)
          throw new PlatformError('FINGERPRINT_CHANGED')
        await this.loadPortfolioInputs(tx, context, fresh.revision, 'enterprise.read')
        const displays = await projectPortfolioChoiceDisplays(
          input.scope,
          fresh.revision.choices,
          tx,
        )
        if (canonicalJson(displays) !== canonicalJson(value.choiceDisplays))
          throw new PlatformError('STALE_REVISION')
      }
    })
    return value
  }
  private async loadPortfolioInputs(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    portfolio: PortfolioRevision,
    action: PlatformAction,
    purpose: 'read' | 'process' = action === 'enterprise.read' ||
    action === 'commercial_contract.read'
      ? 'read'
      : 'process',
  ) {
    const alternatives = [],
      resources = [],
      usages = [],
      decisionDocuments = [],
      workflowTcaSources: NonNullable<EvaluatePortfolioInput['workflowTcaSources']>[number][] = [],
      references: EnterpriseDataReference[] = []
    for (const choice of portfolio.choices) {
      const alternative = present(
        await tx.cases.getAlternativeRevision(portfolio, choice.alternativeRevisionId),
      )
      const evaluation = present(
        (await tx.evaluations.getById(portfolio, choice.evaluationRunId)) ??
          (await tx.evaluations.getWorkflowById(portfolio, choice.evaluationRunId)) ??
          (await tx.evaluations.getSupplyChainById?.(portfolio, choice.evaluationRunId)) ??
          null,
      )
      if (
        !same(alternative.caseRevisionId, choice.caseRevisionId) ||
        !same(evaluation.caseRevisionId, choice.caseRevisionId) ||
        evaluation.document.fingerprint !== choice.evaluationFingerprint
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      const owner = present(await tx.cases.getRevision(portfolio, choice.caseRevisionId))
      if (evaluation.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation') {
        const checked = await new EnterpriseDecisions(
          this.dependencies,
        ).readSupplyChainEvaluationInSnapshot(
          context,
          {
            scope: { organizationId: portfolio.organizationId, dataMode: portfolio.dataMode },
            caseId: owner.entityId,
            evaluationRunId: evaluation.id,
          },
          tx,
          purpose,
        )
        if (
          checked.id !== evaluation.id ||
          checked.caseRevisionId !== evaluation.caseRevisionId ||
          canonicalJson(checked.document) !== canonicalJson(evaluation.document)
        )
          throw new PlatformError('FINGERPRINT_CHANGED')
      }
      if (evaluation.document.format === 'ai-cost-dashboard/decision-workflow-evaluation') {
        await new EnterpriseDecisions(this.dependencies).readWorkflowEvaluationInSnapshot(
          context,
          { scope: portfolio, caseId: owner.entityId, evaluationRunId: evaluation.id },
          { now: () => context.now.toISOString() },
          tx,
          purpose,
        )
        for (const pin of evaluation.document.result.inputManifest.tcaInputs) {
          if (workflowTcaSources.some((source) => source.runId === pin.runId)) continue
          const tca = present(await tx.tcaEvaluations.getById(portfolio, pin.runId))
          workflowTcaSources.push({
            runId: tca.id,
            document: tca.document,
            boundary: present(
              await tx.costLedgers.getBoundaryRevision(
                portfolio,
                tca.document.inputManifest.boundaryRevisionId,
              ),
            ),
            ledger: present(
              await tx.costLedgers.getLedgerRevision(
                portfolio,
                tca.document.inputManifest.ledgerRevisionId,
              ),
            ),
          })
        }
      }
      // 비교 문서는 선택하지 않은 대안도 포함하므로 고정 안건의 전체 근거를 검사한다.
      const candidates = await tx.cases.listAlternativeRevisions(portfolio, choice.caseRevisionId)
      references.push(
        ...(await resolveDecisionTargetReferences(tx, portfolio, owner.targets, {
          context,
          purpose,
        })),
      )
      for (const candidate of candidates) {
        await requireEvidenceReferenceAccess(
          tx,
          context,
          portfolio,
          candidate.evidence,
          evidenceTargets([
            ...owner.targets,
            ...candidate.components.flatMap((component) =>
              component.target ? [component.target] : [],
            ),
          ]),
          purpose,
        )
        references.push(
          ...evidenceReferences(portfolio, candidate.evidence),
          ...this.costReferences(
            portfolio,
            candidate.components.flatMap((component) => component.costLines),
          ),
        )
        for (const component of candidate.components)
          if (component.execution) {
            if (component.execution.kind !== 'calculation_run')
              throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
            const packet = await tx.fixedReferences.readCalculationRun(
              portfolio,
              component.execution,
            )
            if (packet.classification.status !== 'classified')
              throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
            references.push(...packet.dataReferences)
          }
      }
      alternatives.push(alternative)
      decisionDocuments.push({ evaluationRunId: evaluation.id, document: evaluation.document })
      references.push(
        ...evidenceReferences(portfolio, alternative.evidence),
        ...this.costReferences(
          portfolio,
          alternative.components.flatMap((component) => component.costLines),
        ),
      )
      for (const component of alternative.components)
        if (component.execution) {
          if (component.execution.kind !== 'calculation_run')
            throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          const packet = await tx.fixedReferences.readCalculationRun(portfolio, component.execution)
          if (packet.classification.status !== 'classified')
            throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          references.push(...packet.dataReferences)
        }
      for (const id of choice.resourceUsageRevisionIds) {
        const usage = present(await tx.resources.getUsageRevision(portfolio, id))
        const source = present(await tx.resources.getUsageSource(portfolio, usage.sourceUsageId))
        const pool = present(await tx.resources.getRevision(portfolio, usage.poolRevisionId))
        await requireEvidenceReferenceAccess(
          tx,
          context,
          portfolio,
          source.evidence,
          [{ type: 'resource_pool', entityId: pool.entityId, revisionId: pool.id }],
          purpose,
        )
        usages.push(usage)
        references.push(...evidenceReferences(portfolio, source.evidence))
      }
    }
    for (const id of portfolio.resourcePoolRevisionIds) {
      const resource = present(await tx.resources.getRevision(portfolio, id))
      resources.push(resource)
      references.push(...this.costReferences(portfolio, resource.costLines))
    }
    await tx.currentAccess.requireReadAccess(this.request(context, portfolio, action, references))
    return {
      portfolio,
      alternatives: [...new Map(alternatives.map((row) => [row.id.toLowerCase(), row])).values()],
      resources,
      usages: [...new Map(usages.map((row) => [row.id.toLowerCase(), row])).values()],
      decisionDocuments: [
        ...new Map(
          decisionDocuments.map((row) => [row.evaluationRunId.toLowerCase(), row]),
        ).values(),
      ],
      references,
      workflowTcaSources,
    }
  }
  private async target(tx: EnterpriseReadPorts, input: PortfolioTarget) {
    const identity = present(await tx.portfolios.getById(input.scope, input.portfolioId))
    const revision = present(await tx.portfolios.getRevision(input.scope, input.revisionId))
    if (!same(revision.entityId, identity.id)) throw new PlatformError('NOT_FOUND')
    return { identity, revision }
  }
  async preview(context: RequestContext, input: PortfolioTarget) {
    let refs: EnterpriseDataReference[] = []
    const result = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read'),
      )
      const { revision } = await this.target(tx, input)
      const loaded = await this.loadPortfolioInputs(
        tx,
        context,
        revision,
        'enterprise.read',
        'process',
      )
      refs = loaded.references
      return evaluatePortfolioReview(loaded, this.dependencies.hasher)
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      const { revision } = await this.target(tx, input)
      const loaded = await this.loadPortfolioInputs(
        tx,
        context,
        revision,
        'enterprise.read',
        'process',
      )
      if (
        (await evaluatePortfolioReview(loaded, this.dependencies.hasher)).fingerprint !==
        result.fingerprint
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read', refs),
      )
    })
    return result
  }
  async freeze(
    context: RequestContext,
    input: PortfolioTarget & { expectedGeneration: number; previewFingerprint: string },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'portfolios')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'portfolio.write'),
      )
      const { identity, revision } = await this.target(tx, input)
      this.checkHead(identity, {
        expectedRevisionId: input.revisionId,
        expectedGeneration: input.expectedGeneration,
      })
      const loaded = await this.loadPortfolioInputs(tx, context, revision, 'portfolio.write')
      await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'portfolio.write', loaded.references),
      )
      const document = await evaluatePortfolioReview(loaded, this.dependencies.hasher)
      if (document.fingerprint !== input.previewFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      const evaluation: StoredPortfolioEvaluation = {
        ...input.scope,
        id: this.dependencies.ids.next(),
        portfolioRevisionId: revision.id,
        createdAt: context.now.toISOString(),
        createdBy: actor.userId,
        document,
      }
      await tx.portfolios.insertEvaluation(evaluation)
      await this.audit(tx, context, actor, 'enterprise.portfolio_evaluated', evaluation.id, {
        organizationId: input.scope.organizationId,
        runId: evaluation.id,
        inputHash: document.inputManifestHash,
        resultHash: document.resultHash,
        schemaVersion: document.version,
        restrictionCodes: document.result.constraints
          .filter((x) => x.status !== 'feasible')
          .map((x) => x.reasonCode ?? 'UNCONFIRMED'),
      })
      return evaluation
    })
  }
  async readPortfolioInSnapshot(
    context: RequestContext,
    input: PortfolioTarget,
    tx: EnterpriseReadPorts,
  ) {
    await tx.currentAccess.requireReadAccess(this.request(context, input.scope, 'enterprise.read'))
    const { revision } = await this.target(tx, input)
    await this.loadPortfolioInputs(tx, context, revision, 'enterprise.read')
    return revision
  }
  async readEvaluationInSnapshot(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      evaluationRunId: string
      fingerprint: string
    },
    tx: EnterpriseReadPorts,
    action: PlatformAction = 'enterprise.read',
  ) {
    await tx.currentAccess.requireReadAccess(this.request(context, input.scope, action))
    return (await this.fixed(tx, context, input, action)).evaluation
  }
  private async fixed(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      evaluationRunId: string
      fingerprint: string
    },
    action: PlatformAction,
  ) {
    const evaluation = present(
      await tx.portfolios.getEvaluation(input.scope, input.evaluationRunId),
    )
    if (evaluation.document.fingerprint !== input.fingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const { identity, revision } = await this.target(tx, {
      ...input,
      revisionId: evaluation.portfolioRevisionId,
    })
    const loaded = await this.loadPortfolioInputs(tx, context, revision, action)
    return { evaluation, identity, revision, references: loaded.references }
  }
  async decide(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      evaluationRunId: string
      fingerprint: string
      reason: string
      expectedCurrentDecisionId: string | null
      disposition?: 'selected' | 'deferred' | 'validation_requested'
      followUpConditions?: readonly string[]
    },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'portfolios')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'decision.record'),
      )
      const fixed = await this.fixed(tx, context, input, 'decision.record')
      await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'decision.record', fixed.references),
      )
      if (input.expectedCurrentDecisionId) {
        const previous = present(
          await tx.portfolios.getDecision(input.scope, input.expectedCurrentDecisionId),
        )
        const previousRevision = present(
          await tx.portfolios.getRevision(input.scope, previous.portfolioRevisionId),
        )
        if (!same(previousRevision.entityId, input.portfolioId))
          throw new PlatformError('NOT_FOUND')
      }
      const record = {
        ...input.scope,
        id: this.dependencies.ids.next(),
        portfolioRevisionId: fixed.evaluation.portfolioRevisionId,
        evaluationRunId: fixed.evaluation.id,
        fingerprint: input.fingerprint,
        disposition: input.disposition ?? 'selected',
        followUpConditions: input.followUpConditions ?? [],
        selectedChoiceIds:
          input.disposition === undefined || input.disposition === 'selected'
            ? fixed.revision.selectedChoiceIds
            : [],
        reason: input.reason,
        recordedAt: context.now.toISOString(),
        recordedBy: actor.userId,
        supersedesRecordId: input.expectedCurrentDecisionId,
      }
      assertPortfolioDecisionRecord(record, record, fixed.revision.selectedChoiceIds)
      await tx.portfolios.insertDecision(record)
      await this.audit(tx, context, actor, 'enterprise.portfolio_decided', record.id, {
        organizationId: input.scope.organizationId,
        evaluationRunId: record.evaluationRunId,
        recordId: record.id,
        fingerprint: record.fingerprint,
      })
      return record
    })
  }
  async authorize(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      evaluationRunId: string
      fingerprint: string
      expectedCurrentAuthorizationId: string | null
      decisionRecordId: string
      limit: Money
      reason: string
      conditions: readonly string[]
      budgetBasis: PortfolioAuthorizationRecord['budgetBasis']
    },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'portfolios')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'portfolio.approve'),
      )
      await tx.budgetLinks.lockCurrentAuthorization(input.scope, input.portfolioId)
      const fixed = await this.fixed(tx, context, input, 'portfolio.approve')
      await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'portfolio.approve', fixed.references),
      )
      const decision = present(
        await tx.portfolios.getCurrentDecision(input.scope, input.portfolioId),
      )
      if (!same(decision.id, input.decisionRecordId)) throw new PlatformError('STALE_REVISION')
      if (
        (decision.disposition !== undefined && decision.disposition !== 'selected') ||
        !same(decision.evaluationRunId, fixed.evaluation.id) ||
        decision.fingerprint !== input.fingerprint ||
        fixed.evaluation.document.result.status !== 'feasible' ||
        fixed.evaluation.document.result.costScope !== 'full_tca' ||
        input.limit.currency !== fixed.revision.currency ||
        input.limit.isZero() ||
        input.limit.isNegative()
      )
        throw new PlatformError('VALIDATION_FAILED')
      const cost = fixed.evaluation.document.result.costs[input.budgetBasis]
      if (
        cost.status !== 'calculated' ||
        Money.of(Decimal.parse(cost.value.amount), cost.value.currency).compare(input.limit) > 0
      )
        throw new PlatformError('VALIDATION_FAILED')
      const record: PortfolioAuthorizationRecord = {
        ...input.scope,
        id: this.dependencies.ids.next(),
        portfolioRevisionId: fixed.revision.id,
        evaluationRunId: fixed.evaluation.id,
        fingerprint: input.fingerprint,
        period: fixed.revision.period,
        budgetBasis: input.budgetBasis,
        limit: input.limit,
        reason: input.reason,
        conditions: input.conditions,
        approvedAt: context.now.toISOString(),
        approvedBy: actor.userId,
        supersedesAuthorizationId: input.expectedCurrentAuthorizationId,
      }
      assertPortfolioAuthorization(record, record)
      if (
        !(await tx.portfolios.insertAuthorization(record, {
          expectedCurrentAuthorizationId: input.expectedCurrentAuthorizationId,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      await this.audit(tx, context, actor, 'enterprise.portfolio_authorized', record.id, {
        organizationId: input.scope.organizationId,
        evaluationRunId: record.evaluationRunId,
        authorizationId: record.id,
        fingerprint: record.fingerprint,
      })
      return record
    })
  }
  async budget(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      expectedAuthorizationId: string
      allocationId: string
      expectedCurrentLinkId: string | null
      command: 'reserve' | 'link' | 'release'
      amount?: Money
      baselineId?: string
      projectId?: string
      periodMappingRevisionId?: string
    },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'portfolios')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'portfolio.approve'),
      )
      const authorization = present(
        await tx.budgetLinks.lockCurrentAuthorization(input.scope, input.portfolioId),
      )
      if (!same(authorization.id, input.expectedAuthorizationId))
        throw new PlatformError('STALE_REVISION')
      const fixed = await this.fixed(
        tx,
        context,
        {
          ...input,
          evaluationRunId: authorization.evaluationRunId,
          fingerprint: authorization.fingerprint,
        },
        'portfolio.approve',
      )
      await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'portfolio.approve', fixed.references),
      )
      if (
        input.command !== 'release' &&
        (fixed.identity.archivedAt !== null ||
          !same(fixed.identity.currentRevisionId, fixed.revision.id))
      )
        throw new PlatformError('STALE_REVISION')
      const current = await tx.budgetLinks.lockCurrentAllocationLink(
        input.scope,
        input.allocationId,
      )
      if (!same(current?.id ?? null, input.expectedCurrentLinkId))
        throw new PlatformError('STALE_REVISION')
      let next: BudgetCommitmentLink,
        superseded: BudgetCommitmentLink | null = current
          ? { ...current, status: 'superseded' }
          : null
      if (input.command === 'reserve') {
        if (!input.amount || input.amount.isZero() || input.amount.isNegative() || current)
          throw new PlatformError('VALIDATION_FAILED')
        next = {
          ...input.scope,
          id: this.dependencies.ids.next(),
          allocationId: input.allocationId,
          authorizationId: authorization.id,
          portfolioRevisionId: authorization.portfolioRevisionId,
          amount: input.amount,
          period: authorization.period,
          budgetBasis: authorization.budgetBasis,
          status: 'reserved',
          baseline: null,
          supersedesLinkId: null,
        }
      } else if (input.command === 'link') {
        if (!current || !input.projectId || !input.baselineId)
          throw new PlatformError('VALIDATION_FAILED')
        await tx.currentAccess.requireWriteAccess(
          this.request(context, input.scope, 'project.read'),
        )
        const baseline = present(
          await tx.budgetLinks.lockCurrentApprovedBaseline(input.scope, input.projectId),
        )
        if (!same(baseline.id, input.baselineId)) throw new PlatformError('STALE_REVISION')
        if (!input.periodMappingRevisionId) throw new PlatformError('VALIDATION_FAILED')
        const mapping = present(
          await tx.baselineMappings.getMappingRevision(input.scope, input.periodMappingRevisionId),
        )
        if (
          !same(mapping.baselineId, baseline.id) ||
          !same(mapping.projectId, baseline.projectId) ||
          canonicalJson(mapping.period) !== canonicalJson(baseline.period) ||
          mapping.budgetBasis !== baseline.budgetBasis
        )
          throw new PlatformError('STALE_REVISION')
        await requireEvidenceReferenceAccess(
          tx,
          context,
          input.scope,
          mapping.evidence,
          (await tx.baselineMappings.readMappingEvidenceTargets?.(input.scope, mapping.id)) ?? [],
          'process',
        )
        const linked = linkReservedBudget(
          authorization,
          current,
          this.dependencies.ids.next(),
          baseline,
        )
        next = linked.next
        superseded = linked.superseded
      } else {
        if (!current || !['reserved', 'linked'].includes(current.status))
          throw new PlatformError('VALIDATION_FAILED')
        next = {
          ...current,
          id: this.dependencies.ids.next(),
          status: 'released',
          baseline: null,
          supersedesLinkId: current.id,
        }
      }
      assertBudgetCommitmentLink(authorization, next)
      if (
        !(await tx.budgetLinks.replaceCurrentLink(input.scope, {
          expectedAuthorizationId: authorization.id,
          ...(input.command === 'link'
            ? { expectedMappingRevisionId: input.periodMappingRevisionId }
            : {}),
          expectedCurrentLinkId: input.expectedCurrentLinkId,
          next,
          superseded,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      await this.audit(
        tx,
        context,
        actor,
        input.command === 'link'
          ? 'enterprise.portfolio_budget_linked'
          : input.command === 'reserve'
            ? 'enterprise.portfolio_budget_reserved'
            : 'enterprise.portfolio_budget_released',
        next.id,
        input.command === 'link'
          ? {
              organizationId: input.scope.organizationId,
              authorizationId: authorization.id,
              baselineId: next.baseline!.id,
              linkId: next.id,
              periodMappingRevisionId: input.periodMappingRevisionId ?? null,
            }
          : {
              organizationId: input.scope.organizationId,
              authorizationId: authorization.id,
              linkId: next.id,
              allocationId: next.allocationId,
            },
      )
      return {
        link: next,
        summary: summarizeBudgetCommitments(
          authorization,
          await tx.budgetLinks.listAuthorizationLinks(input.scope, authorization.id),
          await tx.budgetLinks.listAllocationPayments(input.scope, authorization.id),
        ),
        baselineReapproved: false,
      }
    })
  }
  async listEvaluations(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string | null
      limit: number
      cursor: string | null
    },
  ) {
    const references: EnterpriseDataReference[] = []
    const result = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read'),
      )
      const page = await tx.portfolios.listEvaluations(input.scope, input)
      for (const evaluation of page.items) {
        const revision = present(
          await tx.portfolios.getRevision(input.scope, evaluation.portfolioRevisionId),
        )
        const loaded = await this.loadPortfolioInputs(tx, context, revision, 'enterprise.read')
        references.push(...loaded.references)
      }
      return page
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read', references),
      )
      for (const evaluation of result.items) {
        const revision = present(
          await tx.portfolios.getRevision(input.scope, evaluation.portfolioRevisionId),
        )
        const fresh = await this.fixed(
          tx,
          context,
          {
            scope: input.scope,
            portfolioId: revision.entityId,
            evaluationRunId: evaluation.id,
            fingerprint: evaluation.document.fingerprint,
          },
          'enterprise.read',
        )
        if (fresh.evaluation.document.fingerprint !== evaluation.document.fingerprint)
          throw new PlatformError('FINGERPRINT_CHANGED')
      }
    })
    return result
  }
  async authorizeReplay(
    context: RequestContext,
    scope: EnterpriseScope,
    action: PlatformAction,
    tx: EnterpriseTransactionalPorts,
    kind: 'resource' | 'contract' | 'portfolio',
    entityId?: string,
  ) {
    assertEnterpriseWriterEnabled(
      this.dependencies.capabilities,
      kind === 'resource'
        ? 'resources'
        : kind === 'contract'
          ? 'commercial_contracts'
          : 'portfolios',
    )
    await tx.currentAccess.requireWriteAccess(this.request(context, scope, action))
    if (entityId) {
      const repo =
        kind === 'resource'
          ? tx.resources
          : kind === 'contract'
            ? tx.commercialContracts
            : tx.portfolios
      const identity = present(await repo.getById(scope, entityId))
      if (identity.currentRevisionId) {
        const revision = present(await repo.getRevision(scope, identity.currentRevisionId))
        if (kind === 'portfolio')
          await this.loadPortfolioInputs(tx, context, revision as PortfolioRevision, action)
        if (kind === 'contract')
          await tx.currentAccess.requireWriteAccess(
            this.request(
              context,
              scope,
              action,
              evidenceReferences(scope, (revision as CommercialContractRevision).evidence),
            ),
          )
      }
    }
  }
  async authorizeEditFields(
    context: RequestContext,
    scope: EnterpriseScope,
    kind: 'resource' | 'contract' | 'portfolio',
    fields: unknown,
    tx: EnterpriseTransactionalPorts,
  ) {
    if (kind === 'portfolio')
      await this.loadPortfolioInputs(
        tx,
        context,
        { ...(fields as PortfolioFields), ...scope } as PortfolioRevision,
        'portfolio.write',
      )
    if (kind === 'contract')
      await tx.currentAccess.requireWriteAccess(
        this.request(
          context,
          scope,
          'commercial_contract.manage',
          evidenceReferences(scope, (fields as ContractFields).evidence),
        ),
      )
    if (kind === 'resource')
      await tx.currentAccess.requireWriteAccess(
        this.request(
          context,
          scope,
          'resource.manage',
          this.costReferences(scope, (fields as ResourceFields).costLines),
        ),
      )
  }
  private costReferences(
    scope: EnterpriseScope,
    lines: readonly import('@/domain/enterprise/alternative').EnterpriseEconomicCostLine[],
  ): EnterpriseDataReference[] {
    return lines.flatMap((line) =>
      ['organization_invoice', 'telemetry', 'labor_record', 'commercial_contract'].includes(
        line.provenance.sourceKind,
      )
        ? [
            {
              kind: 'organization' as const,
              organizationId: scope.organizationId,
              dataKind: (line.provenance.sourceKind === 'organization_invoice'
                ? 'billing'
                : line.provenance.sourceKind === 'commercial_contract'
                  ? 'commercial_contract'
                  : 'measurement') as 'billing' | 'measurement' | 'value' | 'commercial_contract',
            },
          ]
        : [],
    )
  }
  async authorizeFixedRevision(
    context: RequestContext,
    input: PortfolioTarget,
    tx: EnterpriseTransactionalPorts,
    action: PlatformAction,
  ) {
    const { revision } = await this.target(tx, input)
    const loaded = await this.loadPortfolioInputs(tx, context, revision, action)
    await tx.currentAccess.requireWriteAccess(
      this.request(context, input.scope, action, loaded.references),
    )
  }
  async authorizeFixedEvaluation(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      evaluationRunId: string
      fingerprint: string
    },
    tx: EnterpriseTransactionalPorts,
    action: PlatformAction,
  ) {
    const loaded = await this.fixed(tx, context, input, action)
    await tx.currentAccess.requireWriteAccess(
      this.request(context, input.scope, action, loaded.references),
    )
  }
  async authorizeBudgetReplay(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      expectedAuthorizationId: string
      command: string
      periodMappingRevisionId?: string
    },
    tx: EnterpriseTransactionalPorts,
  ) {
    const authorization = present(
      await tx.portfolios.getAuthorization(input.scope, input.expectedAuthorizationId),
    )
    await this.authorizeFixedEvaluation(
      context,
      {
        ...input,
        evaluationRunId: authorization.evaluationRunId,
        fingerprint: authorization.fingerprint,
      },
      tx,
      'portfolio.approve',
    )
    if (input.command === 'link') {
      await tx.currentAccess.requireWriteAccess(this.request(context, input.scope, 'project.read'))
      if (!input.periodMappingRevisionId) throw new PlatformError('VALIDATION_REQUIRED')
      const mapping = present(
        await tx.baselineMappings.getMappingRevision(input.scope, input.periodMappingRevisionId),
      )
      await requireEvidenceReferenceAccess(
        tx,
        context,
        input.scope,
        mapping.evidence,
        (await tx.baselineMappings.readMappingEvidenceTargets?.(input.scope, mapping.id)) ?? [],
        'process',
      )
    }
  }
  async reviseAllocation(
    context: RequestContext,
    input: InvestmentEdit<Fields<ResourceAllocationRevision>>,
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'resources')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'resource.manage'),
      )
      const previous = input.expectedRevisionId
        ? present(await tx.allocations.getAllocationRevision(input.scope, input.expectedRevisionId))
        : null
      const identity = input.entityId ?? this.dependencies.ids.next()
      if (previous && !same(previous.entityId, identity)) throw new PlatformError('NOT_FOUND')
      if ((previous?.revisionNo ?? 0) !== (input.expectedGeneration ?? 0))
        throw new PlatformError('STALE_REVISION')
      const pool = present(await tx.resources.getRevision(input.scope, input.fields.poolRevisionId))
      await tx.currentAccess.requireWriteAccess(
        this.request(
          context,
          input.scope,
          'resource.manage',
          this.costReferences(input.scope, pool.costLines),
        ),
      )
      const revision = await this.hash({
        ...input.fields,
        ...(await this.metadata(context, input.scope, actor.userId, previous, identity)),
      })
      const result = evaluateResourceAllocation(revision, pool)
      if (!previous)
        await tx.allocations.insertAllocation(
          { ...this.identity(context, input.scope, actor.userId), id: identity },
          { poolRevisionId: pool.id, sourceCostLineId: input.fields.sourceCostLineId },
        )
      if (
        !(await tx.allocations.saveAllocationRevision(input.scope, {
          revision,
          expectedRevisionId: input.expectedRevisionId ?? null,
          expectedGeneration: input.expectedGeneration ?? 0,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      await this.audit(
        tx,
        context,
        actor,
        'enterprise.resource_allocation_revised',
        identity,
        {
          organizationId: input.scope.organizationId,
          revisionId: revision.id,
          generation: revision.revisionNo,
          dataMode: input.scope.dataMode,
        },
        previous?.id ?? null,
        revision.id,
      )
      return { revision, result }
    })
  }
  async reviseBaselineMapping(
    context: RequestContext,
    input: InvestmentEdit<Fields<ProjectBaselineMappingRevision>>,
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'portfolios')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(
          context,
          input.scope,
          'portfolio.approve',
          evidenceReferences(input.scope, input.fields.evidence),
        ),
      )
      await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'budget.approve'),
      )
      const previous = input.expectedRevisionId
        ? present(
            await tx.baselineMappings.getMappingRevision(input.scope, input.expectedRevisionId),
          )
        : null
      const entityId = input.entityId ?? this.dependencies.ids.next()
      if (previous && !same(previous.entityId, entityId)) throw new PlatformError('NOT_FOUND')
      if ((previous?.revisionNo ?? 0) !== (input.expectedGeneration ?? 0))
        throw new PlatformError('STALE_REVISION')
      const revision = await this.hash({
        ...input.fields,
        ...(await this.metadata(context, input.scope, actor.userId, previous, entityId)),
      })
      assertProjectBaselineMappingRevision(revision)
      if (!previous)
        await tx.baselineMappings.insertMapping(
          { ...this.identity(context, input.scope, actor.userId), id: entityId },
          { baselineId: revision.baselineId, projectId: revision.projectId },
        )
      if (
        !(await tx.baselineMappings.saveMappingRevision(input.scope, {
          revision,
          expectedRevisionId: input.expectedRevisionId ?? null,
          expectedGeneration: input.expectedGeneration ?? 0,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      await this.audit(
        tx,
        context,
        actor,
        'enterprise.baseline_mapping_revised',
        entityId,
        {
          organizationId: input.scope.organizationId,
          baselineId: revision.baselineId,
          projectId: revision.projectId,
          revisionId: revision.id,
          generation: revision.revisionNo,
        },
        previous?.id ?? null,
        revision.id,
      )
      return { revision, baselineApprovalChanged: false, portfolioAuthorizationCreated: false }
    })
  }
  async readBaselineMapping(
    context: RequestContext,
    input: { scope: EnterpriseScope; revisionId: string },
  ) {
    const value = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(this.request(context, input.scope, 'project.read'))
      const revision = present(
        await tx.baselineMappings.getMappingRevision(input.scope, input.revisionId),
      )
      await tx.currentAccess.requireReadAccess(
        this.request(
          context,
          input.scope,
          'project.read',
          evidenceReferences(input.scope, revision.evidence),
        ),
      )
      return revision
    })
    await this.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess(
        this.request(
          context,
          input.scope,
          'project.read',
          evidenceReferences(input.scope, value.evidence),
        ),
      ),
    )
    return value
  }
  async authorizeResourceReplay(
    context: RequestContext,
    scope: EnterpriseScope,
    tx: EnterpriseTransactionalPorts,
    input: { poolRevisionId?: string; sourceUsageId?: string },
  ) {
    await this.authorizeReplay(context, scope, 'resource.manage', tx, 'resource')
    if (input.poolRevisionId) {
      const pool = present(await tx.resources.getRevision(scope, input.poolRevisionId))
      await tx.currentAccess.requireWriteAccess(
        this.request(context, scope, 'resource.manage', this.costReferences(scope, pool.costLines)),
      )
    }
    if (input.sourceUsageId) {
      const source = present(await tx.resources.getUsageSource(scope, input.sourceUsageId))
      await tx.currentAccess.requireWriteAccess(
        this.request(context, scope, 'resource.manage', evidenceReferences(scope, source.evidence)),
      )
    }
  }
  async splitBudget(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      expectedAuthorizationId: string
      allocationId: string
      expectedCurrentLinkId: string
      parts: readonly { allocationId: string; amount: Money }[]
    },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'portfolios')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'portfolio.approve'),
      )
      const authorization = present(
        await tx.budgetLinks.lockCurrentAuthorization(input.scope, input.portfolioId),
      )
      if (!same(authorization.id, input.expectedAuthorizationId))
        throw new PlatformError('STALE_REVISION')
      const fixed = await this.fixed(
        tx,
        context,
        {
          ...input,
          evaluationRunId: authorization.evaluationRunId,
          fingerprint: authorization.fingerprint,
        },
        'portfolio.approve',
      )
      await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'portfolio.approve', fixed.references),
      )
      const current = present(
        await tx.budgetLinks.lockCurrentAllocationLink(input.scope, input.allocationId),
      )
      if (!same(current.id, input.expectedCurrentLinkId)) throw new PlatformError('STALE_REVISION')
      const split = splitReservedBudget(
        authorization,
        current,
        input.parts.map((part) => ({ ...part, id: this.dependencies.ids.next(), baseline: null })),
      )
      if (
        !(await tx.budgetLinks.splitCurrentAllocation(input.scope, {
          expectedAuthorizationId: authorization.id,
          expectedCurrentLinkId: current.id,
          ...split,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      for (const link of split.next)
        await this.audit(tx, context, actor, 'enterprise.portfolio_budget_reserved', link.id, {
          organizationId: input.scope.organizationId,
          authorizationId: authorization.id,
          linkId: link.id,
          allocationId: link.allocationId,
        })
      return {
        ...split,
        summary: summarizeBudgetCommitments(
          authorization,
          await tx.budgetLinks.listAuthorizationLinks(input.scope, authorization.id),
          await tx.budgetLinks.listAllocationPayments(input.scope, authorization.id),
        ),
      }
    })
  }
  async authorizeUsageSourceReplay(
    context: RequestContext,
    scope: EnterpriseScope,
    source: Omit<ResourceUsageSource, 'id' | keyof EnterpriseScope>,
    tx: EnterpriseTransactionalPorts,
  ) {
    await this.authorizeResourceReplay(context, scope, tx, {
      poolRevisionId: source.poolRevisionId,
    })
    await tx.currentAccess.requireWriteAccess(
      this.request(context, scope, 'resource.manage', evidenceReferences(scope, source.evidence)),
    )
  }
  async readResourceRecord(
    context: RequestContext,
    input: { scope: EnterpriseScope; revisionId: string },
    kind: 'allocation' | 'usage',
  ) {
    let references: EnterpriseDataReference[] = []
    const result = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read'),
      )
      const revision =
        kind === 'allocation'
          ? present(await tx.allocations.getAllocationRevision(input.scope, input.revisionId))
          : present(await tx.resources.getUsageRevision(input.scope, input.revisionId))
      const pool = present(await tx.resources.getRevision(input.scope, revision.poolRevisionId))
      references = this.costReferences(input.scope, pool.costLines)
      if ('sourceUsageId' in revision) {
        const source = present(
          await tx.resources.getUsageSource(input.scope, revision.sourceUsageId),
        )
        references.push(...evidenceReferences(input.scope, source.evidence))
      }
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read', references),
      )
      return kind === 'allocation'
        ? {
            revision,
            result: evaluateResourceAllocation(revision as ResourceAllocationRevision, pool),
          }
        : { revision, result: summarizeResourceUsage(pool, [revision as ResourceUsageRevision]) }
    })
    await this.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read', references),
      ),
    )
    return result
  }
  async registerUsage(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      source: Omit<ResourceUsageSource, 'id' | keyof EnterpriseScope>
    },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'resources')
    return this.write(transaction, async (tx) => {
      await tx.currentAccess.requireWriteAccess(
        this.request(
          context,
          input.scope,
          'resource.manage',
          evidenceReferences(input.scope, input.source.evidence),
        ),
      )
      const source = { ...input.source, ...input.scope, id: this.dependencies.ids.next() }
      await tx.resources.registerUsageSource(source)
      return source
    })
  }
  async reviseUsage(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      sourceUsageId: string
      entityId?: string
      expectedRevisionId?: string | null
      expectedGeneration?: number
    },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'resources')
    return this.write(transaction, async (tx) => {
      const source = present(await tx.resources.getUsageSource(input.scope, input.sourceUsageId))
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(
          context,
          input.scope,
          'resource.manage',
          evidenceReferences(input.scope, source.evidence),
        ),
      )
      const previous = input.expectedRevisionId
        ? present(await tx.resources.getUsageRevision(input.scope, input.expectedRevisionId))
        : null
      const identity = input.entityId ?? this.dependencies.ids.next()
      if (previous && !same(previous.entityId, identity)) throw new PlatformError('NOT_FOUND')
      if ((previous?.revisionNo ?? 0) !== (input.expectedGeneration ?? 0))
        throw new PlatformError('STALE_REVISION')
      const revision: ResourceUsageRevision = await this.hash({
        ...(await this.metadata(context, input.scope, actor.userId, previous, identity)),
        poolRevisionId: source.poolRevisionId,
        serviceRevisionId: source.serviceRevisionId,
        sourceUsageId: source.id,
        kind: source.kind,
        quantity: source.quantity,
      })
      await tx.resources.saveUsageRevision(input.scope, revision)
      await this.audit(
        tx,
        context,
        actor,
        'enterprise.resource_usage_revised',
        identity,
        {
          organizationId: input.scope.organizationId,
          revisionId: revision.id,
          generation: revision.revisionNo,
          dataMode: input.scope.dataMode,
        },
        previous?.id ?? null,
        revision.id,
      )
      return revision
    })
  }
  private async dependencyPreview(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    input: PortfolioTarget & { selectedChoiceIds: readonly string[] },
  ) {
    await tx.currentAccess.requireReadAccess(this.request(context, input.scope, 'portfolio.write'))
    const value = await this.target(tx, input),
      revision = value.revision
    const selected = new Set(input.selectedChoiceIds.map((id) => id.toLowerCase()))
    const expand = (id: string) => {
      const choice = revision.choices.find((x) => same(x.id, id))
      if (!choice) throw new PlatformError('VALIDATION_FAILED')
      for (const dependency of choice.dependsOnChoiceIds)
        if (!selected.has(dependency.toLowerCase())) {
          selected.add(dependency.toLowerCase())
          expand(dependency)
        }
    }
    for (const id of [...selected]) expand(id)
    const proposed = revision.choices
      .filter((choice) => selected.has(choice.id.toLowerCase()))
      .map((choice) => choice.id)
    const portfolio = { ...revision, selectedChoiceIds: proposed }
    assertPortfolioRevision(portfolio)
    const loaded = await this.loadPortfolioInputs(tx, context, portfolio, 'portfolio.write')
    const document = await evaluatePortfolioReview(loaded, this.dependencies.hasher)
    const fingerprint = await this.dependencies.hasher.sha256Hex(
      canonicalJson({
        revisionId: revision.id,
        generation: value.identity.generation,
        selectedChoiceIds: input.selectedChoiceIds,
        proposed,
        documentFingerprint: document.fingerprint,
      }),
    )
    return {
      preview: {
        fingerprint,
        generation: value.identity.generation,
        addedChoiceIds: proposed.filter((id) => !input.selectedChoiceIds.some((x) => same(x, id))),
        proposedChoiceIds: proposed,
        document,
        resourcesReserved: false,
        authorizationCreated: false,
      },
      revision,
      references: loaded.references,
    }
  }
  async previewDependencies(
    context: RequestContext,
    input: PortfolioTarget & { selectedChoiceIds: readonly string[] },
  ) {
    const result = await this.dependencies.unitOfWork.readSnapshot((tx) =>
      this.dependencyPreview(tx, context, input),
    )
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'portfolio.write', result.references),
      )
      const fresh = await this.dependencyPreview(tx, context, input)
      if (fresh.preview.fingerprint !== result.preview.fingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
    })
    return result.preview
  }
  async includeDependencies(
    context: RequestContext,
    input: PortfolioTarget & {
      selectedChoiceIds: readonly string[]
      previewFingerprint: string
      expectedGeneration: number
    },
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'portfolios')
    return this.write(transaction, async (tx) => {
      const result = await this.dependencyPreview(tx, context, input),
        preview = result.preview
      if (preview.generation !== input.expectedGeneration) throw new PlatformError('STALE_REVISION')
      if (preview.fingerprint !== input.previewFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      const fields = Object.fromEntries(
        Object.entries(result.revision).filter(
          ([key]) =>
            ![
              'organizationId',
              'dataMode',
              'id',
              'entityId',
              'revisionNo',
              'parentRevisionId',
              'schemaVersion',
              'payloadHash',
              'createdAt',
              'createdBy',
            ].includes(key),
        ),
      ) as unknown as PortfolioFields
      return this.revisePortfolio(
        context,
        {
          scope: input.scope,
          entityId: input.portfolioId,
          expectedRevisionId: input.revisionId,
          expectedGeneration: input.expectedGeneration,
          fields: { ...fields, selectedChoiceIds: preview.proposedChoiceIds },
        },
        tx,
      )
    })
  }
  /** 저장한 현재 선택을 읽으며 GET으로 선택·승인·감사 사건을 추가하지 않는다. */
  async readCurrentDecision(
    context: RequestContext,
    input: { scope: EnterpriseScope; portfolioId: string },
  ): Promise<PortfolioDecisionRecord | null> {
    let references: readonly EnterpriseDataReference[] = []
    let unselectedRevisionId: string | null = null
    const record = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read'),
      )
      const identity = present(await tx.portfolios.getById(input.scope, input.portfolioId))
      const decision = await tx.portfolios.getCurrentDecision(input.scope, identity.id)
      if (decision !== null) {
        const fixed = await this.fixed(
          tx,
          context,
          {
            ...input,
            evaluationRunId: decision.evaluationRunId,
            fingerprint: decision.fingerprint,
          },
          'enterprise.read',
        )
        references = fixed.references
      } else {
        const revision = present(
          await tx.portfolios.getRevision(input.scope, present(identity.currentRevisionId)),
        )
        if (!same(revision.entityId, identity.id)) throw new PlatformError('INTEGRITY_VIOLATION')
        references = (await this.loadPortfolioInputs(tx, context, revision, 'enterprise.read'))
          .references
        unselectedRevisionId = revision.id
      }
      return decision
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read', references),
      )
      const current = await tx.portfolios.getCurrentDecision(input.scope, input.portfolioId)
      if (current?.id !== record?.id) throw new PlatformError('STALE_REVISION')
      if (record)
        await this.fixed(
          tx,
          context,
          { ...input, evaluationRunId: record.evaluationRunId, fingerprint: record.fingerprint },
          'enterprise.read',
        )
      else if (unselectedRevisionId) {
        const fresh = await this.target(tx, { ...input, revisionId: unselectedRevisionId })
        await this.loadPortfolioInputs(tx, context, fresh.revision, 'enterprise.read')
      }
    })
    return record
  }
  async readEvaluation(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      evaluationRunId: string
      fingerprint: string
    },
  ) {
    let references: readonly EnterpriseDataReference[] = []
    const value = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read'),
      )
      const fixed = await this.fixed(tx, context, input, 'enterprise.read')
      references = fixed.references
      return fixed.evaluation
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read', references),
      )
      const fresh = await this.fixed(tx, context, input, 'enterprise.read')
      if (fresh.evaluation.document.fingerprint !== value.document.fingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
    })
    return value
  }
  async exportCsv(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      portfolioId: string
      evaluationRunId: string
      fingerprint: string
    },
  ) {
    let references: readonly EnterpriseDataReference[] = []
    const fixed = await this.dependencies.unitOfWork.writeSnapshot(async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'enterprise.read'),
      )
      const loaded = await this.fixed(tx, context, input, 'enterprise.read')
      references = loaded.references
      await tx.currentAccess.requireWriteAccess(
        this.request(context, input.scope, 'enterprise.read', references),
      )
      await this.audit(tx, context, actor, 'enterprise.evaluation_exported', loaded.evaluation.id, {
        organizationId: input.scope.organizationId,
        runId: loaded.evaluation.id,
        format: 'csv',
        projectionPolicyVersion: 'investment-csv-1',
        fingerprint: loaded.evaluation.document.fingerprint,
      })
      return loaded.evaluation
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, input.scope, 'enterprise.read', references),
      )
      const fresh = await this.fixed(tx, context, input, 'enterprise.read')
      if (fresh.evaluation.document.fingerprint !== fixed.document.fingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
    })
    const result = fixed.document.result
    const cell = (value: string) =>
      '"' + (/^[=+\-@\t\r]/.test(value) ? "'" + value : value).replaceAll('"', '""') + '"'
    const rows = [
      [
        'runId',
        'fingerprint',
        'dataMode',
        'syntheticDependency',
        'periodStart',
        'periodEnd',
        'currency',
        'basis',
        'status',
        'amount',
      ],
      ...Object.entries(result.costs).map(([basis, cost]) => [
        fixed.id,
        fixed.document.fingerprint,
        result.dataMode,
        String(result.syntheticDependency),
        result.inputManifest.period.start,
        result.inputManifest.period.end,
        result.inputManifest.currency,
        basis,
        cost.status,
        cost.status === 'calculated'
          ? cost.value.amount
          : cost.status === 'unknown'
            ? (cost.knownPartial?.amount ?? '')
            : '',
      ]),
    ]
    return {
      content: rows.map((row) => row.map(cell).join(',')).join('\r\n'),
      fingerprint: fixed.document.fingerprint,
      filename: `portfolio-${fixed.id}.csv`,
    }
  }
}
