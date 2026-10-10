import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseCostToDto } from '@/application/enterprise/mappers/alternative'
import {
  calculateDecisionProviderCost,
  type DecisionProviderCostInput,
} from '@/domain/enterprise/decision-provider-unit-cost'

/** 고정 입력의 계산 문서입니다. 출처·현재 권한 확인과 저장은 DWI-16 평가 호출자가 담당합니다. */
export async function evaluateDecisionProviderCost(
  input: DecisionProviderCostInput,
  hasher: Hasher,
) {
  const { input: fixed, lines, subtotal, ...summary } = calculateDecisionProviderCost(input)
  const { selection, ...context } = fixed
  const { conversionRates, ...query } = selection.query
  const inputManifest = {
    engineVersion: summary.version,
    ...context,
    selection: {
      query: {
        ...query,
        ...(conversionRates === undefined
          ? {}
          : {
              conversionRates: conversionRates.map((rate) => ({
                ...rate,
                perUsd: rate.perUsd.toString(),
              })),
            }),
      },
      revisions: selection.revisions,
    },
  }
  const result = {
    ...summary,
    lines: lines.map(({ cost, ...line }) => ({ ...line, cost: enterpriseCostToDto(cost) })),
    subtotal: enterpriseCostToDto(subtotal),
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest))
  const resultHash = await hasher.sha256Hex(canonicalJson(result))
  return {
    format: 'ai-cost-dashboard/decision-provider-cost' as const,
    version: 1 as const,
    engineVersion: summary.version,
    accessValidation: 'required_at_caller' as const,
    inputManifest,
    inputManifestHash,
    result,
    resultHash,
    fingerprint: await hasher.sha256Hex(
      canonicalJson({ engineVersion: summary.version, inputManifestHash, resultHash }),
    ),
  }
}
