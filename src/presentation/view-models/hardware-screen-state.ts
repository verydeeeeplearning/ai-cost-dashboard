import type {
  HardwareComparisonSettings,
  HardwareSettings,
} from '@/application/dtos/hardware-comparison-view'
import { HARDWARE_METRICS, type HardwareMetric } from './hardware-curve-chart'

// GPU 하드웨어 비교 화면의 상태를 공유 주소의 값으로 바꾼다. 주소의 값은 사용자가 바꿀 수 있으므로, 읽을 때 형식이
// 다른 값과 알 수 없는 필드를 제거한다. 값의 의미(모델 키, 곡선 ID, 숫자 범위)는 유스케이스가 검사한다.

/** 공유 주소에 기록하는 화면 상태다. */
export interface HardwareScreenState {
  readonly metric: HardwareMetric
  readonly hidden: readonly string[]
  readonly settings: HardwareComparisonSettings
}

/** 주소 값의 최대 길이다. 넘으면, 무시한다. */
const MAX_LENGTH = 4000
const MAX_TEXT = 200
const MAX_HARDWARE = 20

const SETTING_KEYS = [
  'apiOptionId',
  'workloadId',
  'modelKey',
  'scenarioId',
  'precision',
  'operatingPoint',
  'monthlyTokens',
  'utilization',
  'headroomFactor',
  'operatingCostPerMonth',
] as const satisfies readonly (keyof HardwareComparisonSettings)[]

const HARDWARE_TEXT_KEYS = [
  'curveId',
  'orgQuote',
  'entryId',
  'gpusPerUnit',
] as const satisfies readonly (keyof HardwareSettings)[]

/** 기본 상태이면, 빈 문자열이다. */
export function encodeHardwareState(state: HardwareScreenState): string {
  const body = {
    ...(state.metric === 'throughput' ? {} : { metric: state.metric }),
    ...(state.hidden.length === 0 ? {} : { hidden: state.hidden }),
    ...(Object.keys(state.settings).length === 0 ? {} : { settings: state.settings }),
  }
  return Object.keys(body).length === 0 ? '' : JSON.stringify(body)
}

export function decodeHardwareState(text: string): Partial<HardwareScreenState> {
  if (text === '' || text.length > MAX_LENGTH) {
    return {}
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return {}
  }
  if (!isRecord(parsed)) {
    return {}
  }
  const metric = HARDWARE_METRICS.find((item) => item === parsed.metric)
  const hidden = Array.isArray(parsed.hidden) ? parsed.hidden.filter(isText) : []
  const settings = isRecord(parsed.settings) ? settingsOf(parsed.settings) : {}
  return {
    ...(metric === undefined ? {} : { metric }),
    ...(hidden.length === 0 ? {} : { hidden }),
    ...(Object.keys(settings).length === 0 ? {} : { settings }),
  }
}

function settingsOf(raw: Record<string, unknown>): HardwareComparisonSettings {
  const entries: [string, unknown][] = SETTING_KEYS.flatMap((key) =>
    isText(raw[key]) ? [[key, raw[key]] as [string, unknown]] : [],
  )
  // 가격 지역은 기본값(default)이 아닌 허용 값(asia)만 기록한다.
  if (raw.priceRegion === 'asia') entries.push(['priceRegion', 'asia'])
  if (isRecord(raw.hardware)) {
    const hardware = Object.entries(raw.hardware)
      .slice(0, MAX_HARDWARE)
      .flatMap(([hardwareId, value]) => {
        const item = isText(hardwareId) && isRecord(value) ? hardwareOf(value) : {}
        return Object.keys(item).length === 0 ? [] : [[hardwareId, item] as const]
      })
    if (hardware.length > 0) {
      entries.push(['hardware', Object.fromEntries(hardware)])
    }
  }
  return Object.fromEntries(entries) as HardwareComparisonSettings
}

function hardwareOf(raw: Record<string, unknown>): HardwareSettings {
  return Object.fromEntries([
    ...HARDWARE_TEXT_KEYS.flatMap((key) => (isText(raw[key]) ? [[key, raw[key]]] : [])),
    ...(raw.useReference === true ? [['useReference', true]] : []),
  ]) as HardwareSettings
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 제어 문자가 없는 200자 이하의 문자열이다. */
function isText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_TEXT &&
    !/[\u0000-\u001f\u007f]/.test(value)
  )
}
