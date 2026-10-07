import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import type {
  DecisionEvaluationDocument,
  DecisionEvaluationDto,
  EvaluateDecisionInput,
} from '@/application/enterprise/dtos/decision-evaluation'
import {
  ENTERPRISE_DECISION_ENGINE_VERSION,
  evaluateDecisionCase,
} from '@/domain/enterprise/decision-evaluation'
import type { CostValue } from '@/domain/value-objects/cost-value'
import type { Money } from '@/domain/value-objects/money'
import {
  ENTERPRISE_RECOGNITION_BASES,
  type EnterpriseRecognitionBasis,
} from '@/domain/enterprise/context'

const moneyDto = (money: Money) => ({ amount: money.amount.toString(), currency: money.currency })

function costDto(cost: CostValue): EnterpriseCostValueDto {
  if (cost.status === 'calculated') return { status: 'calculated', value: moneyDto(cost.value) }
  if (cost.status === 'not_applicable')
    return { status: 'not_applicable', reasonCode: cost.reasonCode }
  return {
    status: 'unknown',
    reasonCode: cost.reasonCode,
    missingFields: [...cost.missingFields],
    ...(cost.knownPartial === undefined ? {} : { knownPartial: moneyDto(cost.knownPartial) }),
  }
}

/** 조회한 고정 개정만 평가한다. 접근 확인과 원자 저장은 호출자의 UoW가 담당한다. */
export async function evaluateDecision(
  input: EvaluateDecisionInput,
  hasher: Hasher,
): Promise<DecisionEvaluationDocument> {
  const evaluated = evaluateDecisionCase(input.caseRevision, input.alternatives)
  const result: DecisionEvaluationDto = {
    ...evaluated,
    alternativeResults: evaluated.alternativeResults.map((alternative) => ({
      ...alternative,
      costs: Object.fromEntries(
        ENTERPRISE_RECOGNITION_BASES.map((basis) => [basis, costDto(alternative.costs[basis])]),
      ) as Readonly<Record<EnterpriseRecognitionBasis, EnterpriseCostValueDto>>,
      totalCost: costDto(alternative.totalCost),
      unitCost: costDto(alternative.unitCost),
      humanMinutes: alternative.humanMinutes?.toString() ?? null,
      knownPartialHumanMinutes: alternative.knownPartialHumanMinutes.toString(),
    })),
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(result.inputManifest))
  const resultHash = await hasher.sha256Hex(canonicalJson(result))
  const fingerprint = await hasher.sha256Hex(
    canonicalJson({
      engineVersion: ENTERPRISE_DECISION_ENGINE_VERSION,
      inputManifestHash,
      resultHash,
    }),
  )
  return {
    format: 'ai-cost-dashboard/decision-evaluation',
    version: 1,
    engineVersion: ENTERPRISE_DECISION_ENGINE_VERSION,
    fingerprint,
    inputManifestHash,
    resultHash,
    result,
  }
}
