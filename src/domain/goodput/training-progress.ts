import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  type EnterprisePeriod,
} from '@/domain/enterprise/context'
import { Decimal } from '@/domain/value-objects/decimal'
import { integer, nonNegative, text } from './validation'

export interface TrainingRecoveryAssumption {
  readonly mainGpus: number
  readonly jobGpus: number
  readonly failedNodeGpus: number
  readonly spareGpus: number
  readonly hours: string
  readonly incidents: number
  readonly detectionHours: string
  readonly replayHours: string
  readonly initializationHours: string
  readonly recoveryWaitHours: string
  readonly spareWaitHours: string
  readonly eventsSeparated: boolean
}
/** 명시한 가정의 독립 모델입니다. ClusterMAX 공식 계산기의 재현으로 표시하지 않습니다. */
export function projectTrainingRecovery(input: TrainingRecoveryAssumption) {
  integer(input.mainGpus, 'mainGpus', 1)
  integer(input.jobGpus, 'jobGpus', 1)
  integer(input.failedNodeGpus, 'failedNodeGpus', 1)
  integer(input.spareGpus, 'spareGpus')
  integer(input.incidents, 'incidents')
  if (input.jobGpus > input.mainGpus || input.failedNodeGpus > input.jobGpus)
    throw new InvalidInputError('jobGpus', '작업과 고장 노드는 주요 용량 안에 있어야 합니다.')
  if (typeof input.eventsSeparated !== 'boolean')
    throw new InvalidInputError('eventsSeparated', '사건 중첩 가정을 명시해야 합니다.')
  const hours = nonNegative(input.hours, 'hours'),
    detection = nonNegative(input.detectionHours, 'detectionHours'),
    replay = nonNegative(input.replayHours, 'replayHours'),
    initialization = nonNegative(input.initializationHours, 'initializationHours'),
    recoveryWait = nonNegative(input.recoveryWaitHours, 'recoveryWaitHours'),
    spareWait = nonNegative(input.spareWaitHours, 'spareWaitHours')
  if (hours.isZero()) throw new InvalidInputError('hours', '양의 노출 시간이 필요합니다.')
  if (input.incidents > 0 && !input.eventsSeparated)
    return { status: 'unknown' as const, reasonCode: 'TIME_AXIS_REQUIRED' }
  if (input.incidents > 0 && input.spareGpus > 0 && input.spareGpus < input.failedNodeGpus)
    return { status: 'unknown' as const, reasonCode: 'SPARE_INSUFFICIENT' }
  const normalGpuHours = hours.times(Decimal.fromInteger(input.mainGpus)),
    billedGpus = integer(input.mainGpus + input.spareGpus, 'billedGpus', 1)
  const perIncidentHours = detection
    .plus(replay)
    .plus(initialization)
    .plus(input.spareGpus > 0 ? spareWait : recoveryWait)
  if (perIncidentHours.times(Decimal.fromInteger(input.incidents)).compare(hours) > 0)
    throw new InvalidInputError(
      'incidents',
      '겹치지 않는 사건의 복구 시간이 노출 기간을 초과합니다.',
    )
  const lostGpuHours = perIncidentHours
    .times(Decimal.fromInteger(input.jobGpus))
    .times(Decimal.fromInteger(input.incidents))
  if (lostGpuHours.compare(normalGpuHours) > 0)
    throw new InvalidInputError('incidents', '손실이 주요 용량의 전체 노출 시간을 초과합니다.')
  return {
    status: 'calculated' as const,
    modelId: 'declared-training-recovery-v1' as const,
    confidence: 'assumed' as const,
    normalGpus: input.mainGpus,
    billedGpus,
    normalGpuHours,
    billedGpuHours: hours.times(Decimal.fromInteger(billedGpus)),
    spareGpuHours: hours.times(Decimal.fromInteger(input.spareGpus)),
    lostGpuHours,
    retainedGpuHours: normalGpuHours.minus(lostGpuHours),
  }
}

export interface TrainingLossInterval {
  readonly incidentId: string
  readonly gpuIds: readonly string[]
  readonly start: string
  readonly end: string
}
/** 확인한 영향 GPU·시간 구간의 합집합입니다. 예비 GPU는 주요 작업의 손실에서 제외합니다. */
export function trainingLossFromIntervals(
  period: EnterprisePeriod,
  mainGpuIds: readonly string[],
  intervals: readonly TrainingLossInterval[],
) {
  assertEnterprisePeriod(period)
  if (mainGpuIds.length === 0 || mainGpuIds.length > 10000 || intervals.length > 10000)
    throw new InvalidInputError('intervals', 'GPU와 사건의 지원 범위를 벗어났습니다.')
  const byGpu = new Map<string, [number, number][]>()
  for (const id of mainGpuIds) {
    text(id, 'gpuId')
    if (byGpu.has(id)) throw new InvalidInputError('gpuIds', '주요 GPU 식별자가 중복됐습니다.')
    byGpu.set(id, [])
  }
  const start = Date.parse(period.start),
    end = Date.parse(period.end)
  let associations = 0
  for (const row of intervals) {
    text(row.incidentId, 'incidentId')
    assertEnterpriseTimestamp(row.start, 'start')
    assertEnterpriseTimestamp(row.end, 'end')
    if (
      Date.parse(row.end) <= Date.parse(row.start) ||
      row.gpuIds.length === 0 ||
      new Set(row.gpuIds).size !== row.gpuIds.length
    )
      throw new InvalidInputError('intervals', '사건 구간과 영향 GPU를 확인해야 합니다.')
    associations += row.gpuIds.length
    if (associations > 100000)
      throw new InvalidInputError('intervals', '사건과 GPU 대응의 지원 범위를 벗어났습니다.')
    const clippedStart = Math.max(start, Date.parse(row.start)),
      clippedEnd = Math.min(end, Date.parse(row.end))
    for (const id of row.gpuIds) {
      const values = byGpu.get(id)
      if (!values) throw new InvalidInputError('gpuIds', '주요 작업에 없는 GPU입니다.')
      if (clippedEnd > clippedStart) values.push([clippedStart, clippedEnd])
    }
  }
  let lostMilliseconds = 0n
  for (const values of byGpu.values()) {
    values.sort((a, b) => a[0] - b[0])
    let open: [number, number] | null = null
    for (const span of values) {
      if (open === null) open = [...span]
      else if (span[0] <= open[1]) open[1] = Math.max(open[1], span[1])
      else {
        lostMilliseconds += BigInt(open[1]) - BigInt(open[0])
        open = [...span]
      }
    }
    if (open) lostMilliseconds += BigInt(open[1]) - BigInt(open[0])
  }
  const totalMilliseconds = (BigInt(end) - BigInt(start)) * BigInt(mainGpuIds.length)
  const divisor = Decimal.fromInteger(3600000)
  return {
    lostGpuHours: Decimal.fromInteger(lostMilliseconds).dividedBy(divisor),
    retainedGpuHours: Decimal.fromInteger(totalMilliseconds - lostMilliseconds).dividedBy(divisor),
    unit: 'gpu_hour' as const,
    method: 'gpu_interval_union' as const,
  }
}
