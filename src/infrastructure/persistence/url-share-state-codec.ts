import { z } from 'zod'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import { loadModelPerformanceReferences } from '@/application/scenario/model-performance-references'
import { ApplicationError, type FieldIssue } from '@/application/errors'
import {
  SHARE_STATE_VERSION,
  type ShareState,
  type ShareStateCodec,
} from '@/application/ports/share-state-codec'
import { DECISION_QUESTION_TYPES } from '@/domain/services/decision-statement'
import {
  issuesOf,
  parseJsonStrict,
  scenarioInputSchema,
  SUPPORTED_SCENARIO_VERSIONS,
} from './scenario-schema'

/** 공유 문자열의 최대 길이다. 주소 표시줄과 서버가 처리할 수 있는 길이 안에서 정한다. */
const MAX_ENCODED_LENGTH = 20_000
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/

const shareStateSchema = z.strictObject({
  version: z.literal(SHARE_STATE_VERSION),
  scenario: scenarioInputSchema,
  viewMode: z.enum(['review', 'presentation']).optional(),
  // 2C-H 이전 주소와의 호환을 위해 결정 질문 값을 허용하고, 해석 결과에서는 제외한다.
  questionType: z.enum(DECISION_QUESTION_TYPES).optional(),
})

/**
 * 공유 상태를 JSON으로 직렬화하고 UTF-8 바이트를 base64url로 부호화한다.
 * 해석할 수 없는 문자열은 기본값으로 대체하지 않고 오류로 거부한다.
 */
export class UrlShareStateCodec implements ShareStateCodec {
  constructor(private readonly modelPerformance?: ModelPerformanceRepository) {}

  async encodePublic(state: ShareState): Promise<string> {
    this.validate(state, true)
    await loadModelPerformanceReferences(
      state.scenario,
      { modelPerformance: this.modelPerformance },
      undefined,
      true,
    )
    return this.serialize(state)
  }

  async decodePublic(text: string): Promise<ShareState> {
    const state = this.read(text, true)
    await loadModelPerformanceReferences(
      state.scenario,
      { modelPerformance: this.modelPerformance },
      undefined,
      true,
    )
    return state
  }
  /**
   * 다시 해석할 수 없는 상태는 공유 문자열로 만들지 않고 SHARE_STATE_INVALID 오류로 거부한다. 또한 공유 문자열이
   * 길이 한도를 넘으면, 해석할 수 없는 주소를 만들지 않도록 SHARE_STATE_TOO_LONG 오류로 거부한다.
   */
  encode(state: ShareState): string {
    this.validate(state)
    return this.serialize(state)
  }

  private validate(state: ShareState, verified = false): void {
    const parsed = shareStateSchema.safeParse(state)
    if (!parsed.success) {
      throw invalid(issuesOf(parsed.error))
    }
    rejectPrivateReference(parsed.data.scenario, verified)
  }

  private serialize(state: ShareState): string {
    const encoded = toBase64Url(JSON.stringify(state))
    if (encoded.length > MAX_ENCODED_LENGTH) {
      throw new ApplicationError(
        'SHARE_STATE_TOO_LONG',
        `공유 문자열이 길이 한도(${MAX_ENCODED_LENGTH}자)를 넘었다.`,
      )
    }
    return encoded
  }

  decode(text: string): ShareState {
    return this.read(text)
  }

  private read(text: string, verified = false): ShareState {
    const json = parseJson(text)
    if (versionMismatch(json)) {
      throw new ApplicationError(
        'SHARE_STATE_VERSION_MISMATCH',
        '공유 링크를 만든 앱 버전과 현재 앱 버전이 다르다.',
      )
    }
    const parsed = shareStateSchema.safeParse(json)
    if (!parsed.success) {
      throw invalid(issuesOf(parsed.error))
    }
    const { version, scenario, viewMode } = parsed.data
    rejectPrivateReference(scenario, verified)
    return { version, scenario, ...(viewMode === undefined ? {} : { viewMode }) }
  }
}

/** 조직 계약 가격을 포함한 입력은 공개 주소로 공유하지 않는다(D9). 조직 안의 보고서와 보호 파일만 허용한다. */
function rejectPrivateReference(scenario: ScenarioInput, verified: boolean): void {
  if (scenario.references?.contractReleaseId != null)
    throw new ApplicationError(
      'SHARE_STATE_CONTRACT_BLOCKED',
      '조직 계약 가격을 포함한 입력은 공유 링크로 만들 수 없다.',
    )
  if (
    scenario.references?.exchangeRate?.provider === 'organization' ||
    (!verified && (scenario.references?.modelPerformanceSelections?.length ?? 0) > 0)
  )
    throw new ApplicationError(
      'SHARE_STATE_PRIVATE_REFERENCE_BLOCKED',
      '범위를 확인하지 않은 내부 근거는 공개 주소로 공유할 수 없다.',
    )
}

function parseJson(text: string): unknown {
  if (text.length > MAX_ENCODED_LENGTH || !BASE64URL_PATTERN.test(text)) {
    throw invalid()
  }
  try {
    return parseJsonStrict(fromBase64Url(text))
  } catch {
    throw invalid()
  }
}

/** 공유 상태나 시나리오 입력에 숫자 버전이 있고 읽을 수 있는 버전이 아니면 true다. */
function versionMismatch(json: unknown): boolean {
  const versions = z
    .looseObject({
      version: z.number(),
      scenario: z.looseObject({ schemaVersion: z.number() }).optional(),
    })
    .safeParse(json)
  if (!versions.success) {
    return false
  }
  const { version, scenario } = versions.data
  return (
    version !== SHARE_STATE_VERSION ||
    (scenario !== undefined && !SUPPORTED_SCENARIO_VERSIONS.includes(scenario.schemaVersion))
  )
}

function invalid(issues: readonly FieldIssue[] = []): ApplicationError {
  return new ApplicationError('SHARE_STATE_INVALID', '공유 링크의 상태를 해석할 수 없다.', issues)
}

function toBase64Url(text: string): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** base64url을 UTF-8 문자열로 해석한다. 잘못된 UTF-8 바이트는 대체 문자로 바꾸지 않고 거부한다. */
function fromBase64Url(text: string): string {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '='))
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}
