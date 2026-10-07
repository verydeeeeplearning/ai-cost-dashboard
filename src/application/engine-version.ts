import {
  DECISION_SCENARIO_SCHEMA_VERSION,
  scenarioSchemaVersionOf,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import { TCA_ENGINE_VERSION, type ScenarioInput7 } from '@/application/tca/documents'

/**
 * 계산 엔진 버전이다. 계산 규칙이 바뀌면, 올리고, 계산 기록과 입력 해시에 포함한다. 1.3.0은 가격 검증 전 기준정보의
 * 결론을 조건부로 표시한다(2C-H 1-1). 금액은 1.2.0과 같다.
 */
export const ENGINE_VERSION = '1.3.0'

/** 구체 모델·채택 규칙·성능 근거의 새 의미만 별도 엔진을 사용한다. */
export const DECISION_ENGINE_VERSION = '2.0.0'
export function engineVersionOf(input: ScenarioInput | ScenarioInput7): string {
  if (input.schemaVersion === 7) return TCA_ENGINE_VERSION
  return scenarioSchemaVersionOf(input) === DECISION_SCENARIO_SCHEMA_VERSION
    ? DECISION_ENGINE_VERSION
    : ENGINE_VERSION
}
