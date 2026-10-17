import type { EvaluatePortfolioInput } from '../dtos/portfolio-evaluation'
import { enterpriseCostFromDto } from './alternative'
import type { PortfolioWorkflowCostOverlay } from '@/domain/enterprise/portfolio-evaluation'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { unknownCost } from '@/domain/value-objects/cost-value'
const sameId = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** 금액은 사용자 입력이 아닌 엄격히 읽은 workflow/TCA 고정 원문에서 가져옵니다. */
export function portfolioWorkflowCosts(
  input: EvaluatePortfolioInput,
): readonly PortfolioWorkflowCostOverlay[] {
  return input.portfolio.choices
    .filter((choice) => input.portfolio.selectedChoiceIds.some((id) => sameId(id, choice.id)))
    .flatMap((choice) => {
      const row = input.decisionDocuments.find((row) =>
        sameId(row.evaluationRunId, choice.evaluationRunId),
      )
      if (!row)
        throw new InvalidInputError('workflowCost.evaluation', '선택한 고정 평가가 필요합니다.')
      if (row.document.format === 'ai-cost-dashboard/decision-evaluation') return []
      if (row.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation') {
        const document = row.document
        const scope = document.result.context
        const alternative = input.alternatives.find((value) =>
          sameId(value.id, choice.alternativeRevisionId),
        )
        const result = document.result.rows.find((value) =>
          sameId(value.alternativeRevisionId, choice.alternativeRevisionId),
        )
        if (
          !alternative ||
          !result ||
          !sameEnterprisePeriod(scope.period, input.portfolio.period) ||
          scope.currency !== input.portfolio.currency ||
          !['cash', 'period_cost'].includes(scope.costBasis)
        )
          throw new InvalidInputError(
            'workflowCost.period',
            '같은 고정 대안·기간·통화·지원 비용 기준이 필요합니다.',
          )
        // 제공 원가 원값은 새 고정 문서에 남습니다. 전체 TCA pin으로 위장하지 않습니다.
        return [
          {
            organizationId: input.portfolio.organizationId,
            dataMode: input.portfolio.dataMode,
            choiceId: choice.id,
            alternativeRevisionId: alternative.id,
            alternativePayloadHash: alternative.payloadHash,
            evaluationRunId: row.evaluationRunId,
            evaluationFingerprint: document.fingerprint,
            inputManifestHash: document.inputManifestHash,
            resultHash: document.resultHash,
            engineArtifactHash: document.engineArtifactHash,
            period: scope.period,
            currency: scope.currency,
            recognitionBasis: scope.costBasis,
            costScope: 'unknown' as const,
            cost: unknownCost('TCA_SOURCE_UNCONFIRMED', ['workflowTcaSources']),
            syntheticDependency: document.result.syntheticDependency,
            tcaInputs: [],
          },
        ]
      }
      const document = row.document
      const scope = document.result.inputManifest.comparisonScope
      if (
        !sameEnterprisePeriod(scope.period, input.portfolio.period) ||
        scope.currency !== input.portfolio.currency ||
        !['cash', 'period_cost'].includes(scope.costBasis)
      )
        throw new InvalidInputError(
          'workflowCost.period',
          '고정 TCA 원가는 같은 기간·통화·지원 비용 기준에서만 소비합니다.',
        )
      const alternative = input.alternatives.find((alternative) =>
        sameId(alternative.id, choice.alternativeRevisionId),
      )
      const result = document.result.alternativeResults.find((result) =>
        sameId(result.alternativeRevisionId, choice.alternativeRevisionId),
      )
      if (!alternative || !result)
        throw new InvalidInputError(
          'workflowCost.alternative',
          '정확한 고정 대안 결과가 필요합니다.',
        )
      let costScope: PortfolioWorkflowCostOverlay['costScope'] = 'full_tca'
      const pins = document.result.inputManifest.tcaInputs
        .filter((pin) => sameId(pin.alternativeRevisionId, alternative.id))
        .flatMap((pin) => {
          const fixed = input.workflowTcaSources?.find((source) => sameId(source.runId, pin.runId))
          if (!fixed)
            throw new InvalidInputError(
              'workflowTcaSources',
              '원가 요약의 실제 고정 TCA 원천이 필요합니다.',
            )
          assertSameEnterpriseScope(input.portfolio, fixed.boundary)
          assertSameEnterpriseScope(input.portfolio, fixed.ledger)
          const d = fixed.document
          if (
            d.fingerprint !== pin.fingerprint ||
            d.inputHash !== pin.inputHash ||
            d.resultHash !== pin.resultHash ||
            d.engineVersion !== pin.engineVersion ||
            (d.engineArtifactHash ?? null) !== pin.engineArtifactHash ||
            d.policyVersion !== pin.policyVersion ||
            !sameId(fixed.boundary.id, pin.boundaryRevisionId) ||
            fixed.boundary.payloadHash !== pin.boundaryHash ||
            !sameId(d.inputManifest.boundaryRevisionId, fixed.boundary.id) ||
            d.inputManifest.boundaryHash !== fixed.boundary.payloadHash ||
            !sameId(d.inputManifest.ledgerRevisionId, fixed.ledger.id) ||
            d.inputManifest.ledgerHash !== fixed.ledger.payloadHash ||
            !sameId(fixed.ledger.boundaryRevisionId, fixed.boundary.id) ||
            !sameEnterprisePeriod(fixed.boundary.period, scope.period) ||
            fixed.boundary.reportingCurrency !== scope.currency
          )
            throw new InvalidInputError(
              'workflowTcaSources',
              '고정 TCA 입력·결과·원장·경계 hash가 일치해야 합니다.',
            )
          const basis = fixed.boundary.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost'
          if (basis !== scope.costBasis) return []
          if (basis === scope.costBasis) {
            if (fixed.boundary.categoryScope.some((category) => category.status === 'unknown'))
              costScope = 'unknown'
            else if (
              costScope !== 'unknown' &&
              (fixed.boundary.categoryScope.some((category) => category.status === 'excluded') ||
                fixed.ledger.lines.some(
                  (line) => line.sourceDecisionModel?.costScope === 'direct_only',
                ))
            )
              costScope = 'direct_only'
          }
          return [
            {
              ...pin,
              ledgerRevisionId: fixed.ledger.id,
              ledgerHash: fixed.ledger.payloadHash,
              economicEventIds: [
                ...new Set(fixed.ledger.lines.map((line) => line.economicEventId)),
              ].sort(),
              includedInEconomicEventIds: [
                ...new Set(
                  fixed.ledger.lines.flatMap((line) => {
                    if (!line.includedInLineId) return []
                    const parent = fixed.ledger.lines.find((parent) =>
                      sameId(parent.entityId, line.includedInLineId!),
                    )
                    if (!parent)
                      throw new InvalidInputError(
                        'workflowTcaSources',
                        '고정 원장의 포함 부모가 필요합니다.',
                      )
                    return [parent.economicEventId]
                  }),
                ),
              ].sort(),
            },
          ]
        })
      if (pins.length === 0) costScope = 'unknown'
      return [
        {
          organizationId: input.portfolio.organizationId,
          dataMode: input.portfolio.dataMode,
          choiceId: choice.id,
          alternativeRevisionId: alternative.id,
          alternativePayloadHash: alternative.payloadHash,
          evaluationRunId: row.evaluationRunId,
          evaluationFingerprint: document.fingerprint,
          inputManifestHash: document.inputManifestHash,
          resultHash: document.resultHash,
          engineArtifactHash: document.engineArtifactHash,
          period: scope.period,
          currency: scope.currency,
          recognitionBasis: scope.costBasis,
          costScope,
          cost: pins.length
            ? enterpriseCostFromDto(result.totalCost)
            : unknownCost('TCA_SOURCE_UNCONFIRMED', ['workflowTcaSources']),
          syntheticDependency: document.result.syntheticDependency,
          tcaInputs: pins,
        },
      ]
    })
}
