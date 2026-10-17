import type { DecisionCaseFieldsDto, DecisionCaseViewDto } from './dtos/decisions'

export interface PresentationDecisionInput {
  readonly baselineCost: string
  readonly alternativeCost: string
  readonly baselineMinutes: string
  readonly alternativeMinutes: string
  readonly quality: string
}
/** 숫자를 계산하지 않고 기존 안건 명령의 수동 계획 입력으로 전달합니다. */
export function presentationDecisionFields(
  view: DecisionCaseViewDto,
  input: PresentationDecisionInput,
): DecisionCaseFieldsDto {
  const r = view.revision
  const targets = r.targets.map(({ organizationId, dataMode, ...target }) => {
    void organizationId
    void dataMode
    return target
  })
  return {
    name: r.name,
    purpose: r.purpose,
    decisionType: r.decisionType,
    ownerRole: r.ownerRole,
    targets,
    period: r.period,
    currency: r.currency,
    costBasis: r.costBasis,
    outcomeDefinitionRevisionId: r.outcomeDefinitionRevisionId,
    requirementRevisionId: r.requirementRevisionId,
    costBoundaryRevisionId: r.costBoundaryRevisionId,
    deadline: r.deadline,
    reviewPolicyRevisionId: r.reviewPolicyRevisionId,
    constraints: r.constraints,
    baselineKey: 'baseline',
    candidates: (
      [
        ['baseline', '현재 운영 유지', input.baselineCost, input.baselineMinutes],
        ['alternative', '업무 지원 적용', input.alternativeCost, input.alternativeMinutes],
      ] as const
    ).map(([key, name, amount, minutes]) => ({
      key,
      name,
      changeType: key === 'baseline' ? 'defer' : 'api',
      period: r.period,
      costCoverage: 'direct_only',
      missingCostFields: [],
      qualityRatio: input.quality || null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
      components: [
        {
          target: targets[0] ?? null,
          execution: null,
          period: r.period,
          humanMinutes: minutes,
          costLines: [
            {
              economicEventKey: `${r.entityId}:${key}:manual`,
              sourceLineKey: `${r.entityId}:${key}:manual`,
              recognitionBasis: r.costBasis,
              period: r.period,
              inclusion: 'included',
              exclusionReason: null,
              includedInEconomicEventKey: null,
              cost: { status: 'calculated', value: { amount, currency: r.currency } },
            },
          ],
        },
      ],
      assumptions: [
        {
          field: 'manual_inputs',
          statement:
            '검토자가 입력한 직접비·공수·품질 계획입니다. 전체 원가·실측 품질·실현 성과를 뜻하지 않습니다.',
        },
      ],
      evidence: [],
    })),
  }
}
