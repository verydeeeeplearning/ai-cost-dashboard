import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { DecisionAnalysisInputResolver } from '../ports/decision-analysis-executor'

/** 신구 고정 문서는 각 형식으로 읽고 현재 권리는 매번 확인합니다. */
export class ReadSupplyChainEvaluation {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly resolver: Pick<DecisionAnalysisInputResolver, 'requireAccess'>
      readonly requestNow?: () => Date
    },
  ) {}
  async readInSnapshot(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly caseId: string
      readonly evaluationRunId: string
    },
    tx: EnterpriseReadPorts,
  ) {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    if (!tx.evaluations.getSupplyChainById) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const record = await tx.evaluations.getSupplyChainById(input.scope, input.evaluationRunId)
    if (!record) throw new PlatformError('NOT_FOUND')
    if (record.document.inputManifest.input.caseId !== input.caseId)
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    await this.deps.resolver.requireAccess(context, record.document.inputManifest.input, tx, 'read')
    return record
  }
  async execute(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly caseId: string
      readonly evaluationRunId: string
    },
  ) {
    const work = (tx: EnterpriseReadPorts) => this.readInSnapshot(context, input, tx)
    const first = await this.deps.unitOfWork.readSnapshot(work)
    const checked = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.readInSnapshot({ ...context, now: this.deps.requestNow?.() ?? context.now }, input, tx),
    )
    if (first.document.fingerprint !== checked.document.fingerprint)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return first
  }
}
