import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { normalizeRevisionInput } from '@/application/scenario/normalize-scenario-input'

/** 버전 3으로 변환하고 검증한 전체 화면 입력의 개정본 해시다. */
export function revisionInputHash(input: ScenarioInput, hasher: Hasher): Promise<string> {
  return hasher.sha256Hex(canonicalJson(normalizeRevisionInput(input)))
}
