import type { ReportDto, ResultCurrencyDto } from '@/application/dtos/report'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { DECISION_ENGINE_VERSION } from '@/application/engine-version'
import type { Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toResultHardwareOptions } from '@/application/mappers/result-hardware'
import { toResultDecisionEvidence } from '@/application/mappers/result-document'
import {
  prepareScenario,
  runUseCase,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { fxRevisionSourceRef } from '@/application/scenario/display-currency'
import { required } from '@/application/scenario/required'
import { buildMixView } from './build-deployment-mix'
import { toScenarioOverview } from './calculate-scenario'
import { composeSummary } from './compose-decision-summary'

/**
 * 인쇄용 보고서의 데이터를 만든다. 시나리오를 한 번 준비하고, 시나리오 개요, 의사결정 요약, 업무별 조합 화면의 계산
 * 함수를 같은 준비 결과에 적용한다. 따라서 보고서의 계산 실행 ID와 금액은 각 화면과 같다.
 */
export class BuildReport {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  execute(input: ScenarioInput): Promise<Result<ReportDto>> {
    return runUseCase(async () => reportOf(await prepareScenario(input, this.dependencies)))
  }
}

/**
 * 준비한 시나리오로 보고서 읽기 모델을 만든다. JSON 내보내기도 같은 읽기 모델을 사용한다. 하드웨어 대안이 있으면,
 * 하드웨어 대안의 측정 자료와 출처를 결과 문서 형식으로 함께 반환한다.
 */
export function reportOf(prepared: PreparedScenario): ReportDto {
  const overview = toScenarioOverview(prepared)
  const summary = composeSummary(prepared)
  const hardware = toResultHardwareOptions(overview, summary)
  const report: ReportDto = {
    record: prepared.record,
    currency: currencyOf(prepared),
    overview,
    summary,
    mix: buildMixView(prepared),
    ...(hardware === undefined ? {} : { hardware }),
  }
  return deepFreeze({
    ...report,
    ...(prepared.record.engineVersion === DECISION_ENGINE_VERSION
      ? { decisionEvidence: toResultDecisionEvidence(prepared, report) }
      : {}),
  })
}

/**
 * 결과 금액의 통화와 적용 환율이다. 사용자가 환율을 입력하거나 환율 개정을 선택해도 기준정보 환율의 값, 기준일, 원본
 * 위치를 함께 기록해 두 환율을 비교할 수 있게 한다. 선택한 개정은 ID·기준일·제공자·근거를 기록한다(2C 6-2).
 */
function currencyOf({ release, model, conversion }: PreparedScenario): ResultCurrencyDto {
  if (conversion === undefined) {
    return { calculation: release.currency, display: release.currency }
  }
  const { rate } = conversion
  const reference = required(
    release.exchangeRates.find(({ currency }) => currency === rate.to),
    `exchangeRates.${rate.to}`,
  )
  const selection = model.input.references?.exchangeRate
  const revisionId = model.input.references?.exchangeRateRevisionId ?? null
  return {
    calculation: release.currency,
    display: rate.to,
    exchangeRate: {
      value: rate.value.toString(),
      unit: rate.unit,
      userInput: model.input.exchangeRate !== undefined,
      reference: {
        value: reference.rate.toString(),
        asOf: reference.asOf,
        sourceRef: reference.sourceRef,
      },
      ...(selection === undefined || revisionId === null
        ? {}
        : {
            selected: {
              revisionId,
              asOf: selection.asOf,
              provider: selection.provider,
              sourceRef: fxRevisionSourceRef(revisionId),
            },
          }),
    },
  }
}
