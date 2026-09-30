import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { Decimal } from '@/domain/value-objects/decimal'
import { createDefaultScenario } from './default-scenario'

/**
 * 시나리오의 조직 조건이 기준정보의 예시 조직과 같은지 판단한다. 조직 조건은 업무 묶음, 기간별 직원 수, 업무별 조건
 * (요구 등급, 데이터 조건, 참여율 또는 사용자 수, 수요 가정, 응답 속도 목표)이다. 대안 선택, 단가 조건, 실험, 표시
 * 통화는 같은 조직의 선택이므로 비교하지 않는다. 10진 문자열은 값으로 비교한다(예를 들어 1000과 1000.0은 같다).
 */
export function isExampleOrganization(input: ScenarioInput, release: ScopedRelease): boolean {
  return (
    canonicalJson(conditionsOf(input)) ===
    canonicalJson(conditionsOf(createDefaultScenario(release)))
  )
}

function conditionsOf(input: ScenarioInput): unknown {
  return normalized({
    workloadSetId: input.workloadSetId,
    periods: input.periods,
    workloads: input.workloads.map((workload) => ({
      workloadId: workload.workloadId,
      requiredTier: workload.requiredTier,
      dataRequirement: workload.dataRequirement,
      participationRates: workload.participationRates,
      users: workload.users,
      demand: workload.demand,
      responseTarget: workload.responseTarget,
    })),
  })
}

/** 10진 문자열을 정규 표기로 바꾸고, 값이 없는 필드를 제거한다. */
function normalized(value: unknown): unknown {
  if (typeof value === 'string') {
    try {
      return Decimal.parse(value).toString()
    } catch {
      return value
    }
  }
  if (Array.isArray(value)) {
    return value.map(normalized)
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, item]) =>
        item === undefined ? [] : [[key, normalized(item)]],
      ),
    )
  }
  return value
}
