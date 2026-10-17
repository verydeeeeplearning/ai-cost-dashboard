import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type {
  DecisionEvaluationOption,
  DecisionEvaluationOptionCandidate,
  DecisionEvaluationOptionFormat,
  DecisionEvaluationOptionsDto,
  DecisionEvaluationOptionsQuery,
} from '../dtos/decision-evaluation-options'
import { EnterpriseDecisions } from './decisions'

type Dependencies = ConstructorParameters<typeof EnterpriseDecisions>[0] & {
  readonly requestNow?: () => Date
}
const supported = new Set<string>([
  'ai-cost-dashboard/decision-evaluation',
  'ai-cost-dashboard/decision-workflow-evaluation',
  'ai-cost-dashboard/token-supply-chain-evaluation',
])
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const inScope = (a: EnterpriseScope, b: EnterpriseScope) =>
  same(a.organizationId, b.organizationId) && a.dataMode === b.dataMode
const unsupported = () =>
  new PlatformError('VALIDATION_FAILED', '자료 형식을 확인할 수 없어 목록을 제공하지 못했습니다.')

/** 저장된 평가의 이름을 투영하며 계산·고정·선택 사건을 만들지 않습니다. */
export class ReadDecisionEvaluationOptions {
  private readonly decisions: EnterpriseDecisions
  constructor(private readonly deps: Dependencies) {
    this.decisions = new EnterpriseDecisions(deps)
  }

  private async project(
    context: RequestContext,
    scope: EnterpriseScope,
    caseId: string,
    candidate: DecisionEvaluationOptionCandidate,
    tx: EnterpriseReadPorts,
  ): Promise<DecisionEvaluationOption> {
    if (!inScope(candidate, scope)) throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    if (!supported.has(candidate.format) || candidate.version !== 1) throw unsupported()
    const input = { scope, caseId, evaluationRunId: candidate.id }
    const stored =
      candidate.format === 'ai-cost-dashboard/decision-evaluation'
        ? await this.decisions.readDecisionEvaluationInSnapshot(context, input, tx)
        : candidate.format === 'ai-cost-dashboard/decision-workflow-evaluation'
          ? await this.decisions.readWorkflowEvaluationInSnapshot(
              context,
              input,
              { now: () => (this.deps.requestNow?.() ?? context.now).toISOString() },
              tx,
            )
          : await this.decisions.readSupplyChainEvaluationInSnapshot(context, input, tx)
    if (
      !inScope(stored, scope) ||
      !same(stored.id, candidate.id) ||
      !same(stored.caseRevisionId, candidate.caseRevisionId)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    if (
      stored.document.format !== candidate.format ||
      stored.document.version !== candidate.version
    )
      throw unsupported()
    const revision = await tx.cases.getRevision(scope, stored.caseRevisionId)
    if (!revision) throw new PlatformError('NOT_FOUND')
    if (!inScope(revision, scope) || !same(revision.entityId, caseId))
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const alternatives = await tx.cases.listAlternativeRevisions(scope, revision.id)
    if (alternatives.some((v) => !inScope(v, scope) || !same(v.caseRevisionId, revision.id)))
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    return {
      evaluationRunId: stored.id,
      evaluationFingerprint: stored.document.fingerprint,
      format: candidate.format as DecisionEvaluationOptionFormat,
      version: 1,
      engineVersion: stored.document.engineVersion,
      createdAt: stored.createdAt,
      caseRevisionId: revision.id,
      caseName: revision.name,
      period: revision.period,
      currency: revision.currency,
      alternatives: alternatives.map((v) => ({
        alternativeRevisionId: v.id,
        alternativeName: v.name,
        period: v.period,
      })),
      sourceState: 'readable',
    }
  }

  async read(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly caseId: string
    } & DecisionEvaluationOptionsQuery,
  ): Promise<DecisionEvaluationOptionsDto> {
    const { scope, caseId, ...query } = input
    const requireCase = async (tx: EnterpriseReadPorts) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      const current = await tx.cases.getById(scope, caseId)
      if (!current) throw new PlatformError('NOT_FOUND')
      if (!inScope(current, scope)) throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      if (query.caseRevisionId !== undefined) {
        const revision = await tx.cases.getRevision(scope, query.caseRevisionId)
        if (!revision) throw new PlatformError('NOT_FOUND')
        if (!inScope(revision, scope) || !same(revision.entityId, caseId))
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      }
    }
    const first = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await requireCase(tx)
      const page = await tx.evaluations.listDecisionEvaluationOptions(scope, caseId, query)
      if (page.items.some((v) => !supported.has(v.format) || v.version !== 1)) throw unsupported()
      const items = []
      for (const candidate of page.items)
        items.push(await this.project(context, scope, caseId, candidate, tx))
      return { page, items }
    })
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await requireCase(tx)
      for (const [index, candidate] of first.page.items.entries()) {
        const checked = await this.project(context, scope, caseId, candidate, tx)
        const fixed = first.items[index]!
        if (
          checked.evaluationFingerprint !== fixed.evaluationFingerprint ||
          checked.caseRevisionId !== fixed.caseRevisionId
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
    })
    return { ...scope, caseId, items: first.items, nextCursor: first.page.nextCursor }
  }
}
