import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type {
  EvaluatePortfolioInput,
  PortfolioEvaluationDocument,
  PortfolioEvaluationDto,
} from '../dtos/portfolio-evaluation'
import type { EnterpriseCostValueDto } from '../dtos/context'
import {
  ENTERPRISE_PORTFOLIO_ENGINE_VERSION,
  evaluatePortfolio,
} from '@/domain/enterprise/portfolio-evaluation'
import {
  ENTERPRISE_RECOGNITION_BASES,
  assertSameEnterpriseScope,
  type EnterpriseRecognitionBasis,
} from '@/domain/enterprise/context'
import { InvalidInputError } from '@/domain/errors/domain-error'
import type { CostValue } from '@/domain/value-objects/cost-value'

function costDto(cost: CostValue): EnterpriseCostValueDto {
  if (cost.status === 'calculated')
    return {
      status: 'calculated',
      value: { amount: cost.value.amount.toString(), currency: cost.value.currency },
    }
  if (cost.status === 'not_applicable')
    return { status: 'not_applicable', reasonCode: cost.reasonCode }
  return {
    status: 'unknown',
    reasonCode: cost.reasonCode,
    missingFields: [...cost.missingFields],
    ...(cost.knownPartial === undefined
      ? {}
      : {
          knownPartial: {
            amount: cost.knownPartial.amount.toString(),
            currency: cost.knownPartial.currency,
          },
        }),
  }
}

/** 현재 권한·고정 개정의 조회와 원자 저장은 UoW 호출자가 담당합니다. 원본 Money를 canonicalJson에 넘기지 않습니다. */
export async function evaluatePortfolioReview(
  input: EvaluatePortfolioInput,
  hasher: Hasher,
): Promise<PortfolioEvaluationDocument> {
  const selected = new Set(input.portfolio.selectedChoiceIds.map((id) => id.toLowerCase()))
  for (const choice of input.portfolio.choices.filter((choice) =>
    selected.has(choice.id.toLowerCase()),
  )) {
    const matches = input.decisionDocuments.filter(
      (row) => row.evaluationRunId.toLowerCase() === choice.evaluationRunId.toLowerCase(),
    )
    if (matches.length !== 1)
      throw new InvalidInputError('decisionDocuments', '선택한 안건의 고정 평가가 없거나 중복됐다.')
    const { document } = matches[0]!
    assertSameEnterpriseScope(input.portfolio, document.result)
    const manifestHash = await hasher.sha256Hex(canonicalJson(document.result.inputManifest))
    const resultHash = await hasher.sha256Hex(canonicalJson(document.result))
    const fingerprint = await hasher.sha256Hex(
      canonicalJson({
        engineVersion: document.engineVersion,
        inputManifestHash: manifestHash,
        resultHash,
      }),
    )
    const alternative = input.alternatives.find(
      (row) => row.id.toLowerCase() === choice.alternativeRevisionId.toLowerCase(),
    )
    if (
      document.format !== 'ai-cost-dashboard/decision-evaluation' ||
      document.version !== 1 ||
      document.engineVersion !== 'enterprise-decision-1.0.0' ||
      document.inputManifestHash !== manifestHash ||
      document.resultHash !== resultHash ||
      document.fingerprint !== fingerprint ||
      fingerprint !== choice.evaluationFingerprint ||
      document.result.inputManifest.caseRevisionId.toLowerCase() !==
        choice.caseRevisionId.toLowerCase() ||
      !document.result.inputManifest.alternativeRevisions.some(
        (row) =>
          row.id.toLowerCase() === choice.alternativeRevisionId.toLowerCase() &&
          row.payloadHash === alternative?.payloadHash,
      )
    )
      throw new InvalidInputError(
        'decisionDocuments',
        '안건 평가의 범위·대안 개정·해시가 선택과 다르다.',
      )
  }
  const evaluated = evaluatePortfolio(input)
  const result: PortfolioEvaluationDto = {
    ...evaluated,
    costs: Object.fromEntries(
      ENTERPRISE_RECOGNITION_BASES.map((basis) => [basis, costDto(evaluated.costs[basis])]),
    ) as Record<EnterpriseRecognitionBasis, EnterpriseCostValueDto>,
    humanMinutesByRole: Object.fromEntries(
      Object.entries(evaluated.humanMinutesByRole).map(([role, minutes]) => [
        role,
        minutes?.toString() ?? null,
      ]),
    ),
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(result.inputManifest))
  const resultHash = await hasher.sha256Hex(canonicalJson(result))
  const fingerprint = await hasher.sha256Hex(
    canonicalJson({
      engineVersion: ENTERPRISE_PORTFOLIO_ENGINE_VERSION,
      inputManifestHash,
      resultHash,
    }),
  )
  const document: PortfolioEvaluationDocument = {
    format: 'ai-cost-dashboard/portfolio-evaluation',
    version: 1,
    engineVersion: ENTERPRISE_PORTFOLIO_ENGINE_VERSION,
    inputManifestHash,
    resultHash,
    fingerprint,
    result,
  }
  return deepFreeze(structuredClone(document))
}
