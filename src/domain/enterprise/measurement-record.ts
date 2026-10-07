import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
} from './context'
import { assertEnterpriseText } from './business-service'

interface MeasurementRowContext {
  readonly sourceRecordKey: string
  readonly serviceId: string
  readonly definitionRevisionId: string
  readonly populationId: string
  readonly period: EnterprisePeriod
  readonly occurredAt: string
}
export interface OutcomeMeasurement extends MeasurementRowContext {
  readonly kind: 'outcome'
  readonly evaluationStage: 'joint_quality_slo' | 'completion' | 'draft_acceptance'
  readonly outcomeId: string
  readonly attemptNo: number
  readonly status:
    | 'arrived'
    | 'processing'
    | 'accepted'
    | 'rejected'
    | 'abandoned'
    | 'cancelled'
    | 'pending_review'
  readonly qualityPassed: boolean | null
  readonly sloPassed: boolean | null
  readonly jointBasis: 'direct_joint' | 'marginal_only' | 'assumed_joint'
  readonly acceptedDraft: boolean | null
}
export interface QualityMeasurement extends MeasurementRowContext {
  readonly kind: 'quality'
  readonly evaluationStage: 'joint_quality_slo' | 'completion' | 'draft_acceptance'
  readonly populationCount: string
  readonly eligibleCount: string
  readonly missingCount: string
  readonly qualityPassedCount: string | null
  readonly sloPassedCount: string | null
  readonly jointPassedCount: string | null
  readonly jointBasis: 'direct_joint' | 'marginal_only' | 'assumed_joint'
  readonly sampleMethod: 'full_population' | 'sampled' | 'synthetic_sample'
}
export interface LaborMeasurement extends MeasurementRowContext {
  readonly kind: 'labor'
  readonly phase: 'baseline' | 'alternative'
  readonly roleId: string
  readonly economicEventId: string
  readonly value:
    | {
        readonly status: 'known'
        readonly quantity: string
        readonly unit: 'person_minute' | 'person_hour'
      }
    | { readonly status: 'unknown'; readonly reasonCode: string }
}
export type EnterpriseMeasurement = OutcomeMeasurement | QualityMeasurement | LaborMeasurement

function count(value: string, field: string) {
  const decimal = parseEnterpriseDecimal(value, field)
  if (decimal.isNegative() || !/^[0-9]+$/.test(value))
    throw new InvalidInputError(field, '관측 건수는 0 이상의 정수 문자열이어야 합니다.')
  return decimal
}
export function assertEnterpriseMeasurement(row: EnterpriseMeasurement): void {
  assertEnterpriseText(row.sourceRecordKey, 'sourceRecordKey')
  assertEnterpriseUuid(row.serviceId, 'serviceId')
  assertEnterpriseUuid(row.definitionRevisionId, 'definitionRevisionId')
  assertEnterpriseText(row.populationId, 'populationId')
  assertEnterprisePeriod(row.period)
  assertEnterpriseTimestamp(row.occurredAt, 'occurredAt')
  if (Date.parse(row.occurredAt) < Date.parse(row.period.start))
    throw new InvalidInputError(
      'occurredAt',
      '행의 시각은 선언한 코호트 또는 운영 기간 시작보다 앞설 수 없습니다.',
    )
  switch (row.kind) {
    case 'outcome':
      assertEnterpriseText(row.outcomeId, 'outcomeId')
      if (
        !Number.isSafeInteger(row.attemptNo) ||
        row.attemptNo < 1 ||
        ![
          'arrived',
          'processing',
          'accepted',
          'rejected',
          'abandoned',
          'cancelled',
          'pending_review',
        ].includes(row.status)
      )
        throw new InvalidInputError('attemptNo', '업무 시도 번호와 판정 상태가 유효하지 않습니다.')
      for (const field of ['qualityPassed', 'sloPassed', 'acceptedDraft'] as const)
        if (row[field] !== null && typeof row[field] !== 'boolean')
          throw new InvalidInputError(field, '판정은 참·거짓·미확인만 허용합니다.')
      if (!['direct_joint', 'marginal_only', 'assumed_joint'].includes(row.jointBasis))
        throw new InvalidInputError('jointBasis', '공동 판정의 확보 방식을 명시해야 합니다.')
      break
    case 'quality': {
      const population = count(row.populationCount, 'populationCount'),
        eligible = count(row.eligibleCount, 'eligibleCount'),
        missing = count(row.missingCount, 'missingCount')
      if (eligible.compare(population) > 0 || missing.compare(eligible) > 0)
        throw new InvalidInputError(
          'eligibleCount',
          '평가·누락 건수는 모집단 범위 안이어야 합니다.',
        )
      const available = eligible.minus(missing)
      for (const field of ['qualityPassedCount', 'sloPassedCount', 'jointPassedCount'] as const)
        if (row[field] !== null && count(row[field], field).compare(available) > 0)
          throw new InvalidInputError(
            field,
            '통과 건수는 확인 가능한 평가 건수를 넘을 수 없습니다.',
          )
      if (
        row.jointPassedCount !== null &&
        row.qualityPassedCount !== null &&
        row.sloPassedCount !== null
      ) {
        const joint = count(row.jointPassedCount, 'jointPassedCount'),
          quality = count(row.qualityPassedCount, 'qualityPassedCount'),
          slo = count(row.sloPassedCount, 'sloPassedCount')
        if (
          joint.compare(quality) > 0 ||
          joint.compare(slo) > 0 ||
          joint.compare(quality.plus(slo).minus(available)) < 0
        )
          throw new InvalidInputError(
            'jointPassedCount',
            '공동 통과 건수와 같은 모집단의 주변 건수가 모순됩니다.',
          )
      }
      if (
        !['direct_joint', 'marginal_only', 'assumed_joint'].includes(row.jointBasis) ||
        !['full_population', 'sampled', 'synthetic_sample'].includes(row.sampleMethod)
      )
        throw new InvalidInputError('sampleMethod', '공동 측정·표본 방식을 명시해야 합니다.')
      break
    }
    case 'labor':
      assertEnterpriseText(row.roleId, 'roleId')
      assertEnterpriseText(row.economicEventId, 'economicEventId')
      if (!['baseline', 'alternative'].includes(row.phase))
        throw new InvalidInputError('phase', '기준안과 대안 공수를 구분해야 합니다.')
      if (row.value.status === 'known') {
        if (
          !['person_minute', 'person_hour'].includes(row.value.unit) ||
          parseEnterpriseDecimal(row.value.quantity).isNegative()
        )
          throw new InvalidInputError('value', '공수는 0 이상의 시간·분 수량이어야 합니다.')
      } else if (row.value.status === 'unknown')
        assertEnterpriseText(row.value.reasonCode, 'reasonCode')
      else throw new InvalidInputError('value', '공수 확보 상태를 명시해야 합니다.')
      break
    default:
      throw new InvalidInputError('kind', '지원하는 측정 자료 유형이 아닙니다.')
  }
}
