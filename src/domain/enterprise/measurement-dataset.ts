import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterprisePeriod,
  type EnterpriseQuantityUnit,
  type EnterpriseScope,
} from './context'
import {
  assertEnterpriseProvenance,
  assertEnterpriseRevision,
  type EnterpriseProvenance,
  type EnterpriseRevision,
} from './revision'
import {
  assertOutcomeDefinitionRevision,
  type OutcomeDefinitionRevision,
} from './outcome-definition'
import { assertEnterpriseMeasurement, type EnterpriseMeasurement } from './measurement-record'
import { assertEnterpriseText } from './business-service'
import {
  assertWorkloadResultMetadata,
  type WorkloadResultMetadata,
} from './workload-result-binding'
import {
  assertEnterpriseCaptureSpec,
  type EnterpriseCaptureSpec,
  type EnterpriseSourceRightsRevision,
} from './source-rights'

export type MeasurementKind = 'outcome' | 'quality' | 'labor'
export type MeasurementCompleteness =
  | { readonly kind: 'complete' }
  | {
      readonly kind: 'partial'
      readonly missingScope: string
      readonly excludedRecordKeys: readonly string[]
    }
export interface MeasurementDatasetRevision extends EnterpriseScope, EnterpriseRevision {
  readonly serviceId: string
  readonly definitionRevisionId: string
  readonly sourceImportId: string
  readonly sourceHash: string
  readonly mappingRevisionId: string
  readonly measurementKind: MeasurementKind
  readonly period: EnterprisePeriod
  readonly populationId: string
  readonly unit: EnterpriseQuantityUnit
  readonly cohort: {
    readonly cohortId: string
    readonly basis: 'cohort_complete' | 'period_operational'
    readonly closed: boolean
    readonly observedUntil: string
    readonly expectedPopulationCount: string | null
  }
  readonly datumBasis: 'assumed' | 'observed'
  readonly provenance: EnterpriseProvenance
  readonly supersedesRevisionId: string | null
  readonly completeness: MeasurementCompleteness
  readonly records: readonly EnterpriseMeasurement[]
  readonly workloadResultMetadata?: WorkloadResultMetadata
}
export interface MeasurementImport extends EnterpriseScope {
  readonly id: string
  readonly serviceId: string
  readonly definitionRevisionId: string
  readonly measurementKind: MeasurementKind
  readonly sourceHash: string
  readonly sourceRevisionId: string
  readonly mappingRevisionId: string
  readonly parserVersion: string
  readonly capture: Extract<EnterpriseCaptureSpec, { mode: 'stored' }>
  readonly rights: EnterpriseSourceRightsRevision
  readonly state: 'preview' | 'validated' | 'confirmed' | 'rejected'
  readonly generation: number
  readonly validationHash: string | null
  readonly createdAt: string
  readonly createdBy: string
  readonly records: readonly EnterpriseMeasurement[]
  readonly errors: readonly { readonly sourceRecordKey: string; readonly code: string }[]
  readonly period: EnterprisePeriod
  readonly populationId: string
  readonly unit: EnterpriseQuantityUnit
  readonly cohort: MeasurementDatasetRevision['cohort']
  readonly datumBasis: 'assumed' | 'observed'
  readonly provenance: EnterpriseProvenance
  readonly completeness: MeasurementCompleteness
  readonly workloadResultMetadata?: WorkloadResultMetadata
}
export function assertMeasurementDatasetRevision(
  value: MeasurementDatasetRevision,
  definition: OutcomeDefinitionRevision,
): void {
  assertEnterpriseRevision(value)
  assertEnterpriseUuid(value.sourceImportId, 'sourceImportId')
  if (value.supersedesRevisionId !== null)
    assertEnterpriseUuid(value.supersedesRevisionId, 'supersedesRevisionId')
  if (
    value.revisionNo === 1
      ? value.supersedesRevisionId !== null
      : value.supersedesRevisionId?.toLowerCase() !== value.parentRevisionId?.toLowerCase()
  )
    throw new InvalidInputError(
      'supersedesRevisionId',
      '정정은 같은 dataset의 이전 고정 개정을 명시해야 합니다.',
    )
  assertMeasurementObservation(value, definition)
}

function assertMeasurementObservation(
  value: MeasurementDatasetRevision | MeasurementImport,
  definition: OutcomeDefinitionRevision,
): void {
  assertOutcomeDefinitionRevision(definition)
  assertSameEnterpriseScope(definition, value)
  assertEnterpriseProvenance(value.provenance)
  if (value.workloadResultMetadata !== undefined) {
    const metadata = value.workloadResultMetadata
    assertWorkloadResultMetadata(metadata)
    if (metadata.sourceHash !== value.sourceHash || metadata.cohortId !== value.cohort.cohortId)
      throw new InvalidInputError(
        'workloadResultMetadata',
        '결과 metadata는 같은 원천 hash와 등록 cohort를 참조해야 합니다.',
      )
    if (
      metadata.basis === 'observed' &&
      (value.dataMode === 'demo' ||
        value.datumBasis !== 'observed' ||
        value.provenance.syntheticDependency)
    )
      throw new InvalidInputError(
        'basis',
        '합성·가정 평가 조건을 실제 관측으로 승격할 수 없습니다.',
      )
  }
  for (const field of ['serviceId', 'definitionRevisionId', 'mappingRevisionId'] as const)
    assertEnterpriseUuid(value[field], field)
  if (
    !/^[a-f0-9]{64}$/.test(value.sourceHash) ||
    !['assumed', 'observed'].includes(value.datumBasis) ||
    !['quality', 'outcome', 'labor'].includes(value.measurementKind)
  )
    throw new InvalidInputError('sourceHash', '원문 hash·자료 종류·신뢰 구분이 필요합니다.')
  if (
    value.datumBasis === 'observed' &&
    (value.dataMode === 'demo' ||
      value.provenance.syntheticDependency ||
      ['synthetic_fixture', 'user_assumption', 'editorial_assessment'].includes(
        value.provenance.sourceKind,
      ))
  )
    throw new InvalidInputError('datumBasis', '합성·가정 자료를 실제 관측으로 승격할 수 없습니다.')
  if (
    value.datumBasis === 'observed' &&
    ['outcome', 'quality'].includes(value.measurementKind) &&
    value.provenance.sourceKind !== 'telemetry'
  )
    throw new InvalidInputError(
      'sourceKind',
      '고객의 품질·완료 관측은 해당 고객의 telemetry 원천에서 확인해야 합니다.',
    )
  assertEnterprisePeriod(value.period)
  assertEnterpriseText(value.populationId, 'populationId')
  assertEnterpriseText(value.cohort.cohortId, 'cohortId')
  assertEnterpriseTimestamp(value.cohort.observedUntil, 'observedUntil')
  if (
    value.cohort.expectedPopulationCount !== null &&
    !/^[0-9]{1,200}$/.test(value.cohort.expectedPopulationCount)
  )
    throw new InvalidInputError(
      'expectedPopulationCount',
      '예상 모집단은 명시적 0 이상의 정수 또는 미확인입니다.',
    )
  if (
    value.datumBasis === 'observed' &&
    Date.parse(value.cohort.observedUntil) > Date.parse(value.createdAt)
  )
    throw new InvalidInputError(
      'observedUntil',
      '실제 관측의 종료는 자료 생성 시각보다 뒤일 수 없습니다.',
    )
  if (
    !['cohort_complete', 'period_operational'].includes(value.cohort.basis) ||
    typeof value.cohort.closed !== 'boolean'
  )
    throw new InvalidInputError('cohort', '코호트의 관측 방식과 완결 여부를 명시해야 합니다.')
  if (
    value.serviceId.toLowerCase() !== definition.serviceId.toLowerCase() ||
    value.definitionRevisionId.toLowerCase() !== definition.id.toLowerCase() ||
    value.populationId !== definition.populationId ||
    (value.measurementKind === 'labor'
      ? !['person_minute', 'person_hour'].includes(value.unit)
      : value.unit !== definition.unit) ||
    value.period.timeZone !== definition.period.timeZone ||
    Date.parse(value.period.start) !== Date.parse(definition.period.start) ||
    Date.parse(value.period.end) !== Date.parse(definition.period.end)
  )
    throw new InvalidInputError(
      'definitionRevisionId',
      '측정은 같은 정의·업무·단위·기간·모집단에 연결해야 합니다.',
    )
  if (value.completeness.kind === 'partial') {
    assertEnterpriseText(value.completeness.missingScope, 'missingScope', 2000)
    value.completeness.excludedRecordKeys.forEach((key) =>
      assertEnterpriseText(key, 'excludedRecordKeys'),
    )
  } else if (value.completeness.kind !== 'complete')
    throw new InvalidInputError('completeness', '관측의 완전성과 부분 범위를 명시해야 합니다.')
  if (value.records.length > 10000)
    throw new InvalidInputError('records', '측정 개정은 최대 10000개 행을 저장합니다.')
  const keys = new Set<string>(),
    attempts = new Set<string>()
  for (const row of value.records) {
    assertEnterpriseMeasurement(row)
    if (
      (value.cohort.basis === 'period_operational' &&
        Date.parse(row.occurredAt) >= Date.parse(value.period.end)) ||
      Date.parse(row.occurredAt) > Date.parse(value.cohort.observedUntil)
    )
      throw new InvalidInputError(
        'occurredAt',
        '기간 운영은 기간 안의 행만, 코호트는 명시한 관측 종료까지의 후속 처리를 포함합니다.',
      )
    if (
      row.kind !== value.measurementKind ||
      row.serviceId.toLowerCase() !== value.serviceId.toLowerCase() ||
      row.definitionRevisionId.toLowerCase() !== value.definitionRevisionId.toLowerCase() ||
      row.populationId !== value.populationId ||
      row.period.timeZone !== value.period.timeZone ||
      Date.parse(row.period.start) !== Date.parse(value.period.start) ||
      Date.parse(row.period.end) !== Date.parse(value.period.end)
    )
      throw new InvalidInputError(
        'records',
        '다른 자료 유형·정의·기간·모집단의 행을 섞을 수 없습니다.',
      )
    if (keys.has(row.sourceRecordKey))
      throw new InvalidInputError('sourceRecordKey', '같은 원문 행을 중복 등록할 수 없습니다.')
    keys.add(row.sourceRecordKey)
    if (row.kind !== 'labor' && row.evaluationStage !== definition.outcomeKind)
      throw new InvalidInputError(
        'evaluationStage',
        '초안 채택·최종 완료·품질 및 SLO 공동 판정의 평가 단계를 섞을 수 없습니다.',
      )
    if (row.kind === 'outcome') {
      const key = JSON.stringify([row.outcomeId, row.attemptNo])
      if (attempts.has(key) || row.attemptNo > definition.maxAttempts)
        throw new InvalidInputError(
          'attemptNo',
          '동일 업무 시도의 중복이나 시도 상한 초과를 허용하지 않습니다.',
        )
      attempts.add(key)
    }
    if (row.kind === 'labor' && row.value.status === 'known' && row.value.unit !== value.unit)
      throw new InvalidInputError('unit', '공수 원단위를 보존해야 합니다.')
  }
}

/** 미리보기 상태는 관측·성과 확정을 뜻하지 않습니다. 실제 원문 바이트와 권리는 어댑터가 대사합니다. */
export function assertMeasurementImport(
  value: MeasurementImport,
  definition: OutcomeDefinitionRevision,
): void {
  assertEnterpriseUuid(value.id, 'id')
  assertEnterpriseUuid(value.createdBy, 'createdBy')
  assertEnterpriseTimestamp(value.createdAt, 'createdAt')
  assertEnterpriseText(value.parserVersion, 'parserVersion')
  assertEnterpriseText(value.sourceRevisionId, 'sourceRevisionId')
  if (
    !['preview', 'validated', 'confirmed', 'rejected'].includes(value.state) ||
    !Number.isSafeInteger(value.generation) ||
    value.generation < 0
  )
    throw new InvalidInputError('state', '수입 검토 상태와 generation이 유효하지 않습니다.')
  if (value.validationHash !== null && !/^[a-f0-9]{64}$/.test(value.validationHash))
    throw new InvalidInputError('validationHash', '검증 hash는 SHA-256 형식이어야 합니다.')
  if (['validated', 'confirmed'].includes(value.state) && value.validationHash === null)
    throw new InvalidInputError('validationHash', '검증·확정 상태에는 검증 hash가 필요합니다.')
  if (
    value.sourceHash !== value.capture.rawBytesHash ||
    value.rights.sourceKind !== value.provenance.sourceKind ||
    value.rights.sourceRevisionId !== value.sourceRevisionId
  )
    throw new InvalidInputError('sourceHash', '원문 캡처와 원천 유형·개정·hash가 같아야 합니다.')
  assertEnterpriseCaptureSpec(value.capture, {
    hash: value.sourceHash,
    byteLength: value.capture.byteLength,
  })
  value.errors.forEach((error) => {
    assertEnterpriseText(error.sourceRecordKey, 'sourceRecordKey')
    if (!/^[A-Z][A-Z0-9_]{0,79}$/.test(error.code))
      throw new InvalidInputError('code', '행 오류는 정의한 사유 코드여야 합니다.')
  })
  assertMeasurementObservation(value, definition)
}
