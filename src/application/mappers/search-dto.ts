import type { MoneyDto } from '@/application/dtos/common'
import type { UsageRankingDto } from '@/application/dtos/crossover-view'
import type { SearchResultDto } from '@/application/dtos/decision-summary'
import type {
  CrossoverResult,
  MonthlyCostComparison,
  SearchNotFound,
  SearchUnknown,
  ThroughputThresholdResult,
} from '@/domain/services/crossover'
import { toCostValueDto, toMoneyDto } from './domain-dto'

export function toCrossoverResultDto(result: CrossoverResult): SearchResultDto<{
  readonly monthlyTokens: string
  readonly selfHostCost: MoneyDto
  readonly apiCost: MoneyDto
}> {
  if (result.status !== 'found') {
    return notFoundDto(result)
  }
  return {
    status: 'found',
    monthlyTokens: result.monthlyTokens.toString(),
    selfHostCost: toMoneyDto(result.selfHostCost),
    apiCost: toMoneyDto(result.apiCost),
  }
}

export function toThresholdResultDto(result: ThroughputThresholdResult): SearchResultDto<{
  readonly tokensPerGpuPerMonth: string
  readonly selfHostCost: MoneyDto
  readonly apiCost: MoneyDto
}> {
  if (result.status !== 'found') {
    return notFoundDto(result)
  }
  return {
    status: 'found',
    tokensPerGpuPerMonth: result.tokensPerGpuPerMonth.toString(),
    selfHostCost: toMoneyDto(result.selfHostCost),
    apiCost: toMoneyDto(result.apiCost),
  }
}

function notFoundDto(result: SearchNotFound | SearchUnknown): SearchResultDto<never> {
  return result.status === 'not_found'
    ? { status: 'not_found', reasonCode: result.reasonCode }
    : { status: 'unknown', reasonCode: result.reasonCode, missingFields: [...result.missingFields] }
}

export function toUsageRankingDto(comparison: MonthlyCostComparison<string>): UsageRankingDto {
  const { ranking, gapToRunnerUp } = comparison
  return {
    ranked: ranking.ranked.map(({ key, rank, amount }) => ({
      optionId: key,
      rank,
      amount: toMoneyDto(amount),
    })),
    excluded: ranking.excluded.map(({ key, cost }) => ({
      optionId: key,
      cost: toCostValueDto(cost),
    })),
    ...(gapToRunnerUp === undefined ? {} : { gapToRunnerUp: toMoneyDto(gapToRunnerUp) }),
  }
}
