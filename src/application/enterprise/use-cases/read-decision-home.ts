import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionHomeDto, DecisionHomeCaseLink } from '../dtos/decision-home'
import type { DecisionWorkItemDto } from '../dtos/decision-work-items'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationReadPorts,
} from '../ports/observation-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseDecisions } from './decisions'
import type { DecisionAnalysisJobs } from './run-decision-analysis-job'
import type {
  ManageDecisionWorkItems,
  DecisionWorkItemListInput,
} from './manage-decision-work-items'

const unavailable = (error: unknown) =>
  error instanceof PlatformError &&
  [
    'NOT_FOUND',
    'FORBIDDEN',
    'EVIDENCE_ACCESS_REVOKED',
    'VALIDATION_REQUIRED',
    'VALIDATION_BLOCKED',
  ].includes(error.code)

export class ReadDecisionHome {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseObservationUnitOfWork
      readonly workItems: Pick<ManageDecisionWorkItems, 'listInSnapshot'>
      readonly decisions: Pick<EnterpriseDecisions, 'readWorkflowEvaluationInSnapshot'> &
        Partial<Pick<EnterpriseDecisions, 'readSupplyChainEvaluationInSnapshot'>>
      readonly jobs: Pick<DecisionAnalysisJobs, 'readInSnapshot'>
      readonly requestNow?: () => Date
    },
  ) {}
  private async link(
    context: RequestContext,
    scope: EnterpriseScope,
    item: DecisionWorkItemDto,
    tx: ObservationReadPorts,
  ): Promise<DecisionHomeCaseLink | null> {
    if (item.sourcesVisibility !== 'complete' || !item.serviceId) return null
    const ids = [
      ...new Set(
        [item.targetRevisionId, ...item.sources.map((source) => source.newEvaluationRunId)].filter(
          (value): value is string => value !== null,
        ),
      ),
    ]
    const records = []
    for (const id of ids) {
      const record =
        (await tx.evaluations.getWorkflowById(scope, id)) ??
        (await tx.evaluations.getSupplyChainById?.(scope, id))
      if (record) records.push(record)
    }
    if (records.length !== 1) return null
    const record = records[0]!
    const caseRevision = await tx.cases.getRevision(scope, record.caseRevisionId)
    if (
      !caseRevision ||
      caseRevision.targets.length !== 1 ||
      caseRevision.targets[0]?.type !== 'service' ||
      caseRevision.targets[0].serviceId !== item.serviceId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const caseId = caseRevision.entityId
    if (record.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation') {
      if (!this.deps.decisions.readSupplyChainEvaluationInSnapshot)
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const fixed = await this.deps.decisions.readSupplyChainEvaluationInSnapshot(
        context,
        { scope, caseId, evaluationRunId: record.id },
        tx,
        'read',
      )
      return {
        name: caseRevision.name,
        purpose: caseRevision.purpose,
        caseId,
        evaluationRunId: fixed.id,
        contractVersion: 'token-supply-chain/1',
        period: fixed.document.result.context.period,
        href: `/enterprise/${scope.organizationId}/decision-cases/${caseId}/workspace?${new URLSearchParams(
          {
            dataMode: scope.dataMode,
            evaluationRunId: fixed.id,
            fingerprint: fixed.document.fingerprint,
            contractVersion: 'token-supply-chain/1',
          },
        )}`,
      }
    }
    const fixed = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
      context,
      { scope, caseId, evaluationRunId: record.id },
      { now: () => context.now.toISOString() },
      tx,
    )
    return {
      name: caseRevision.name,
      purpose: caseRevision.purpose,
      caseId,
      evaluationRunId: fixed.id,
      period: fixed.document.result.inputManifest.comparisonScope.period,
      href: `/enterprise/${scope.organizationId}/decision-cases/${caseId}/workspace?dataMode=${scope.dataMode}&evaluationRunId=${fixed.id}`,
    }
  }
  private async project(
    context: RequestContext,
    input: DecisionWorkItemListInput,
    tx: ObservationReadPorts,
  ): Promise<DecisionHomeDto> {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    const workItems = await this.deps.workItems.listInSnapshot(context, input, tx)
    const caseLinks: Record<string, DecisionHomeCaseLink> = {}
    let trend: DecisionHomeDto['trend'] = {
      status: 'unavailable',
      reason: 'NO_AUTHORIZED_LINKED_GRAPH',
    }
    for (const item of workItems.items) {
      try {
        const link = await this.link(context, input.scope, item, tx)
        if (!link) continue
        caseLinks[item.workItemId] = link
        if (link.contractVersion === 'token-supply-chain/1') continue
        if (trend.status === 'available') continue
        const jobId = await tx.analysisJobs?.latest(input.scope, {
          caseId: link.caseId,
          evaluationRunId: link.evaluationRunId,
          analysisKind: 'cost_graphs',
        })
        if (!jobId) continue
        const job = await this.deps.jobs.readInSnapshot(context, input.scope, jobId, tx)
        if (job.state !== 'completed' || !job.result) continue
        if (
          job.input.caseId !== link.caseId ||
          job.input.evaluationRunId !== link.evaluationRunId ||
          job.input.analysisKind !== 'cost_graphs' ||
          job.result.output.analysisKind !== 'cost_graphs'
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const document = job.result.output.document
        if (canonicalJson(document.result.afterBasis.period) !== canonicalJson(link.period))
          throw new PlatformError('INTEGRITY_VIOLATION')
        trend = {
          status: 'available',
          scope: 'linked_work_item',
          workItemId: item.workItemId,
          jobId,
          link,
          document,
        }
      } catch (error) {
        if (!unavailable(error)) throw error
      }
    }
    return {
      format: 'ai-cost-dashboard/decision-home',
      context: { ...input.scope, checkedAt: context.now.toISOString(), timeZone: 'Asia/Seoul' },
      aggregateScope: 'authorized_work_items',
      workItems,
      caseLinks,
      trend,
    }
  }
  async execute(
    context: RequestContext,
    input: DecisionWorkItemListInput,
  ): Promise<DecisionHomeDto> {
    const first = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.deps.workItems.listInSnapshot(context, input, tx),
    )
    // 현재 권리·목록·분석을 같은 새 snapshot에서 다시 읽고 그 결과만 반환합니다.
    return this.deps.unitOfWork.readSnapshot(async (tx) => {
      const checked = await this.project(
        { ...context, now: this.deps.requestNow?.() ?? context.now },
        { ...input, asOf: first.asOf },
        tx,
      )
      if (checked.workItems.fingerprint !== first.fingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      return checked
    })
  }
}
