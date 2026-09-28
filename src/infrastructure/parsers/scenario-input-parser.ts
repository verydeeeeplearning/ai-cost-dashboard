import { PlatformError } from '@/application/platform/platform-errors'
import type { ScenarioInputParser } from '@/application/platform/ports/scenario-input-parser'
import {
  issuesOf,
  scenarioInputSchema,
  SUPPORTED_SCENARIO_VERSIONS,
} from '@/infrastructure/persistence/scenario-schema'

/** 2A 저장소·공유 링크와 같은 구조 스키마와 이전 버전 변환을 사용한다. */
export class ScenarioInputParserAdapter implements ScenarioInputParser {
  parse(raw: unknown) {
    if (
      raw !== null &&
      typeof raw === 'object' &&
      'schemaVersion' in raw &&
      typeof raw.schemaVersion === 'number' &&
      !SUPPORTED_SCENARIO_VERSIONS.includes(raw.schemaVersion)
    ) {
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION', undefined, {
        fieldErrors: [
          {
            path: 'schemaVersion',
            code: 'UNSUPPORTED_SCHEMA_VERSION',
            message: '지원하지 않는 입력 버전이다.',
          },
        ],
      })
    }
    const parsed = scenarioInputSchema.safeParse(raw)
    if (!parsed.success)
      throw new PlatformError('INVALID_SCENARIO', undefined, {
        fieldErrors: issuesOf(parsed.error),
      })
    return parsed.data
  }
}
