import type { HardwareComparisonSettings } from '@/application/dtos/hardware-comparison-view'
import type { FieldIssue } from '@/application/errors'
import { normalizeDecimal, rejectIssues } from '@/application/scenario/prepare-scenario'
import { decimalIssues, issue } from '@/application/scenario/scenario-validation'
import { Decimal } from '@/domain/value-objects/decimal'

// GPU 하드웨어 비교 화면의 조작 값 검사다. 오류는 hardwareComparison 아래의 필드 경로로 반환한다.

export const PATH = 'hardwareComparison'

/** 조작 값의 숫자 형식과 범위를 검사한다. 모델·시나리오와 관계된 검사는 유스케이스가 수행한다. */
export function settingIssues(settings: HardwareComparisonSettings): FieldIssue[] {
  const decimal = (
    text: string | undefined,
    path: string,
    range: Parameters<typeof decimalIssues>[2],
  ) => (text === undefined ? [] : decimalIssues(text, `${PATH}.${path}`, range))
  return [
    ...decimal(settings.operatingPoint, 'operatingPoint', { positive: true }),
    ...decimal(settings.monthlyTokens, 'monthlyTokens', { positive: true }),
    ...decimal(settings.utilization, 'utilization', { positive: true, max: Decimal.ONE }),
    ...decimal(settings.headroomFactor, 'headroomFactor', { min: Decimal.ONE }),
    ...decimal(settings.operatingCostPerMonth, 'operatingCostPerMonth', { min: Decimal.ZERO }),
    ...Object.entries(settings.hardware ?? {}).flatMap(([hardwareId, item]) => [
      ...decimal(item.orgQuote, `hardware.${hardwareId}.orgQuote`, { positive: true }),
      ...decimal(item.gpusPerUnit, `hardware.${hardwareId}.gpusPerUnit`, { positive: true }),
    ]),
  ]
}

/** 입력 해시에 넣을 조작 값이다. 숫자는 정규 형태로 바꾼다. */
export function normalizedSettings(settings: HardwareComparisonSettings) {
  const decimal = (text: string | undefined) =>
    text === undefined ? undefined : normalizeDecimal(text)
  return {
    ...settings,
    operatingPoint: decimal(settings.operatingPoint),
    monthlyTokens: decimal(settings.monthlyTokens),
    utilization: decimal(settings.utilization),
    headroomFactor: decimal(settings.headroomFactor),
    operatingCostPerMonth: decimal(settings.operatingCostPerMonth),
    hardware: Object.fromEntries(
      Object.entries(settings.hardware ?? {}).map(([hardwareId, item]) => [
        hardwareId,
        { ...item, orgQuote: decimal(item.orgQuote), gpusPerUnit: decimal(item.gpusPerUnit) },
      ]),
    ),
  }
}

/** 조작 값 1개를 INVALID_SCENARIO 오류로 거부한다. */
export function reject(path: string, code: string, message: string): never {
  rejectIssues([issue(`${PATH}.${path}`, code, message)])
  throw new Error('unreachable')
}
