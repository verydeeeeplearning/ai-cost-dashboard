import {
  FX_SELECTION_PROVIDERS,
  scenarioSchemaVersionOf,
  type FxSelectionProvider,
  type ReferenceSelectionInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import type { FxRevisionDto } from '@/application/platform/dtos/exchange-rates'
import { withoutFxRevision, withScenarioField } from './scenario-edits'

/** 기준일이 이 일수보다 오래되면 경고한다(2C 6-4). 서버의 stale 판단(FX_STALE_DAYS)과 같은 값이다. */
export const FX_WARNING_DAYS = 7
const DAY_MS = 86_400_000

/** 입력에 고정한 환율 개정이다. 선택하지 않았으면 null이다. */
export interface FxSelection {
  readonly revisionId: string
  readonly rate: string
  readonly asOf: string
  readonly provider: FxSelectionProvider
}

export function fxSelectionOf(scenario: ScenarioInput): FxSelection | null {
  const references = scenario.references
  const revisionId = references?.exchangeRateRevisionId ?? null
  const selection = references?.exchangeRate
  return revisionId === null || selection === undefined ? null : { revisionId, ...selection }
}

/** 기준일(YYYY-MM-DD)이 오늘보다 7일 넘게 오래되었는지 확인한다. */
export function isStaleFx(asOf: string, today: string): boolean {
  const age = (Date.parse(`${today}T00:00:00.000Z`) - Date.parse(`${asOf}T00:00:00.000Z`)) / DAY_MS
  return age > FX_WARNING_DAYS
}

function providerOf(provider: string): FxSelectionProvider {
  return (FX_SELECTION_PROVIDERS as readonly string[]).includes(provider)
    ? (provider as FxSelectionProvider)
    : 'organization'
}

/**
 * 환율 개정을 현재 편집 입력에 고정한다. 참조 선택이 없는 입력은 공개 전용 참조 선택(형식 5)을 만들며, 평가일은 선택한
 * 날짜다. 이미 참조 선택이 있으면 다른 항목은 유지하고 환율만 바꾼다. 사용자 입력 환율과 함께 지정할 수 없으므로 지운다.
 */
export function withFxRevision(
  scenario: ScenarioInput,
  revision: FxRevisionDto,
  today: string,
): ScenarioInput {
  const base: ReferenceSelectionInput = scenario.references ?? {
    publicReleaseId: scenario.releaseId,
    contractReleaseId: null,
    contractPolicy: 'public_only',
    valuationDate: today,
    exchangeRateRevisionId: null,
    throughputSelections: [],
  }
  return {
    ...withScenarioField(scenario, 'exchangeRate', undefined),
    schemaVersion: scenarioSchemaVersionOf({ ...scenario, references: base }),
    references: {
      ...base,
      exchangeRateRevisionId: revision.revisionId,
      exchangeRate: {
        rate: revision.rate,
        asOf: revision.asOf,
        provider: providerOf(revision.provider),
      },
    },
  }
}

/** 기준정보 환율로 돌아간다. 사용자 입력 환율과 개정 선택을 모두 지운다. */
export function withReleaseRate(scenario: ScenarioInput): ScenarioInput {
  return withoutFxRevision(withScenarioField(scenario, 'exchangeRate', undefined))
}

/** 사용자 입력 환율을 적용한다. 값이 있으면 개정 선택을 지우고, 값이 없으면 기준정보 환율로 계산한다. */
export function withUserRate(scenario: ScenarioInput, value: string | undefined): ScenarioInput {
  if (value === undefined) return withScenarioField(scenario, 'exchangeRate', undefined)
  return withScenarioField(withoutFxRevision(scenario), 'exchangeRate', value)
}
