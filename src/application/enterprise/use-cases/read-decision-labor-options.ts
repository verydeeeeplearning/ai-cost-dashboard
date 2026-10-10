import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseUnitOfWork, EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { EnterpriseCapabilities } from '../capabilities'
import type { DecisionLaborOptions } from '../dtos/decision-labor-options'
import type { EnterpriseDecisions } from './decisions'
import type { HydrateDecisionSensitivity } from './hydrate-decision-sensitivity'
import { ReadPublicEconomicAccess } from './read-public-economic-access'
import { ReadPublicEconomicInputs } from './read-public-economic-inputs'

/** 이미 고정한 업무·가격 조건을 후속 평가에서 이어받으며 원천 숫자는 받지 않습니다. */
export class ReadDecisionLaborOptions {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly decisions: EnterpriseDecisions
      readonly hydrator: Pick<HydrateDecisionSensitivity, 'requireFixedAccess'>
      readonly capabilities: EnterpriseCapabilities
    },
  ) {}
  async execute(
    context: RequestContext,
    input: { scope: EnterpriseScope; caseId: string; evaluationRunId: string },
  ): Promise<DecisionLaborOptions> {
    const load = async (tx: EnterpriseReadPorts): Promise<DecisionLaborOptions> => {
      const evaluation = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        context,
        input,
        { now: () => context.now.toISOString() },
        tx,
      )
      const manifest = evaluation.document.result.inputManifest
      const base = {
        format: 'ai-cost-dashboard/decision-labor-options' as const,
        context: {
          ...input.scope,
          caseId: input.caseId,
          caseRevisionId: evaluation.caseRevisionId,
          evaluationRunId: evaluation.id,
        },
        selection: null,
        fixedModel: null,
        alternatives: [],
        references: [],
      }
      if (!tx.analysisModels || !tx.operations)
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const existing = await tx.analysisModels.getByEvaluation(input.scope, evaluation.id)
      if (existing) {
        await this.deps.hydrator.requireFixedAccess(context, existing, tx, 'read')
        return {
          ...base,
          fixedModel: { id: existing.id, sourceManifestHash: existing.sourceManifestHash },
          reasonCodes: ['MODEL_ALREADY_FIXED'],
        }
      }
      const origins = new Set<string>()
      for (const ref of manifest.tcaInputs) {
        const tca = await tx.tcaEvaluations.getById(input.scope, ref.runId)
        const ledger = tca
          ? await tx.costLedgers.getLedgerRevision(
              input.scope,
              tca.document.inputManifest.ledgerRevisionId,
            )
          : null
        if (!ledger) throw new PlatformError('INTEGRITY_VIOLATION')
        for (const line of ledger.lines)
          if (line.sourceDecisionModel)
            origins.add(line.sourceDecisionModel.model.sourceManifestHash)
      }
      if (origins.size !== 1)
        return {
          ...base,
          reasonCodes: [origins.size ? 'MODEL_SOURCE_AMBIGUOUS' : 'MODEL_SOURCE_UNAVAILABLE'],
        }
      const model = await tx.analysisModels.getByManifestHash(input.scope, [...origins][0]!)
      if (
        !model ||
        model.selection.caseId !== input.caseId ||
        model.selection.caseRevisionId !== evaluation.caseRevisionId
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      await this.deps.hydrator.requireFixedAccess(context, model, tx, 'read')
      const reasons: string[] = []
      if (manifest.comparisonScope.currency !== 'KRW')
        reasons.push('PUBLIC_LABOR_CURRENCY_UNSUPPORTED')
      if (!this.deps.capabilities.decision_evaluations || input.scope.dataMode !== 'demo')
        reasons.push('WRITER_DISABLED')
      const current = await tx.cases.getById(input.scope, input.caseId)
      if (
        !current ||
        current.archivedAt !== null ||
        current.currentRevisionId !== evaluation.caseRevisionId
      )
        reasons.push('CASE_HEAD_CHANGED')
      try {
        await this.deps.decisions.readWorkflowEvaluationInSnapshot(
          context,
          input,
          { now: () => context.now.toISOString() },
          tx,
          'process',
        )
        await this.deps.hydrator.requireFixedAccess(context, model, tx, 'process')
      } catch (error) {
        if (
          !(error instanceof PlatformError) ||
          ![
            'FORBIDDEN',
            'VALIDATION_BLOCKED',
            'EVIDENCE_ACCESS_REVOKED',
            'VALIDATION_REQUIRED',
          ].includes(error.code)
        )
          throw error
        reasons.push('CURRENT_PROCESS_PERMISSION_REQUIRED')
      }
      const alternatives: DecisionLaborOptions['alternatives'][number][] = []
      for (const binding of model.selection.alternatives) {
        const alternative = await tx.cases.getAlternativeRevision(
          input.scope,
          binding.alternativeRevisionId,
        )
        if (!alternative) throw new PlatformError('INTEGRITY_VIOLATION')
        const op = binding.operatingRevisionId
          ? await tx.operations.getRevision(input.scope, binding.operatingRevisionId)
          : null
        const roles =
          op?.kind === 'operating_model'
            ? [
                ...new Set(
                  op.model.steps
                    .filter((step) => step.executionMode !== 'automated')
                    .map((step) => step.roleId),
                ),
              ]
            : []
        alternatives.push({
          alternativeRevisionId: alternative.id,
          name: alternative.name,
          isBaseline: alternative.id === manifest.caseInput.baselineAlternativeRevisionId,
          roleId: roles.length === 1 ? roles[0]! : null,
        })
      }
      const references: DecisionLaborOptions['references'][number][] = []
      if (tx.publicEconomicInputs) {
        const access = new ReadPublicEconomicAccess(this.deps.unitOfWork)
        const inputs = await new ReadPublicEconomicInputs({
          reader: tx.publicEconomicInputs,
          access: { readCurrent: (metadata) => access.readCurrentInSnapshot(metadata, tx) },
          clock: { now: () => context.now.toISOString() },
        }).execute({
          kind: 'labor_statistics',
          purpose: 'labor_estimate',
          period: manifest.comparisonScope.period,
          expectedUnit: 'KRW/worker/month',
          expectedCurrency: 'KRW',
          conditions: {},
          temporalPolicy: 'snapshot_reference',
          use: 'internal_report',
        })
        for (const item of inputs.items) {
          const value = item.input
          if (!value || value.kind !== 'labor_statistics') continue
          const ref = value.reference
          if (
            ref.unit !== 'month' ||
            ref.timeBasis !== 'worked' ||
            ref.employerBurden !== 'excluded' ||
            ref.currency !== 'KRW' ||
            ref.values.base === null ||
            !ref.monthlyHours ||
            ref.monthlyHours.value === null ||
            item.metadata.publisher === null
          )
            continue
          references.push({
            reference: value.fixed,
            population: ref.population,
            workerPopulation: item.metadata.conditions.workerPopulation ?? null,
            publisher: item.metadata.publisher,
            attribution:
              (await access.readCurrentInSnapshot(item.metadata, tx)).rights?.attribution ?? null,
            sourceLocation: ref.sourceRef,
            periodLabel: `${ref.sourcePeriod.start.slice(0, 10)} ~ ${ref.sourcePeriod.end.slice(0, 10)} (종료일 미포함)`,
            monthlyWage: ref.values.base,
            monthlyHours: ref.monthlyHours.value,
            employerBurden: 'excluded',
            payComponents: ref.payComponents,
          })
        }
      }
      if (!references.length) reasons.push('PUBLIC_LABOR_UNAVAILABLE')
      if (!alternatives.some((a) => !a.isBaseline && a.roleId !== null))
        reasons.push('SINGLE_ROLE_UNAVAILABLE')
      return {
        ...base,
        alternatives,
        references,
        reasonCodes: reasons,
        selection: reasons.length
          ? null
          : { ...structuredClone(model.selection), evaluationRunId: evaluation.id },
      }
    }
    await this.deps.unitOfWork.readSnapshot(load)
    return this.deps.unitOfWork.readSnapshot(load)
  }
}
