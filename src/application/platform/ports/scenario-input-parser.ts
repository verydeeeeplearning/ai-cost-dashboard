import type { ScenarioInput } from '@/application/dtos/scenario-input'

/** 이전 입력 버전을 현재 버전으로 바꾸고, 구조 오류를 입력 항목과 함께 반환하는 포트다. */
export interface ScenarioInputParser {
  parse(raw: unknown): ScenarioInput
}
