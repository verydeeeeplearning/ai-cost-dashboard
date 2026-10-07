import { describe, expect, it } from 'vitest'
import { assertOutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import { assertWorkloadRequirementRevision } from '@/domain/enterprise/workload-requirement'
import {
  summarizeOutcomeMeasurements,
  type LaborMeasurement,
} from '@/domain/enterprise/measurement'
import { assertMeasurementDatasetRevision } from '@/domain/enterprise/measurement-dataset'
import {
  measurementDefinition,
  measurementRequirement,
  measurementDataset,
  outcomeRow,
} from '../../../support/enterprise-measurements'

describe('결과 정의와 측정의 의미', () => {
  it('공수의 원단위와 미확인은 보존하며 시간·분을 변환 정책 없이 섞지 않는다', () => {
    const row: LaborMeasurement = {
      ...outcomeRow(),
      kind: 'labor',
      phase: 'alternative',
      roleId: 'reviewer',
      economicEventId: 'work-1',
      value: { status: 'unknown', reasonCode: 'LABOR_QUANTITY_UNKNOWN' },
    }
    const dataset = {
      ...measurementDataset([]),
      measurementKind: 'labor' as const,
      unit: 'person_minute' as const,
      records: [row],
      provenance: { sourceKind: 'labor_record' as const, syntheticDependency: false },
    }
    expect(() => assertMeasurementDatasetRevision(dataset, measurementDefinition)).not.toThrow()
    expect(summarizeOutcomeMeasurements(dataset, measurementDefinition)).toMatchObject({
      status: 'unknown',
      reasonCode: 'OUTCOME_ROWS_REQUIRED',
    })
    expect(() =>
      assertMeasurementDatasetRevision(
        {
          ...dataset,
          records: [{ ...row, value: { status: 'known', quantity: '1', unit: 'person_hour' } }],
        },
        measurementDefinition,
      ),
    ).toThrow()
  })
  it('코호트는 기간 밖의 후속 완료도 명시 관측 종료까지 추적하지만 월 운영과 섞지 않는다', () => {
    const closed = '2026-11-15T00:00:00.000Z'
    const definition = { ...measurementDefinition, reworkDeadline: closed }
    const dataset = {
      ...measurementDataset([outcomeRow({ occurredAt: '2026-11-10T00:00:00.000Z' })]),
      createdAt: closed,
      cohort: {
        ...measurementDataset([]).cohort,
        observedUntil: closed,
        expectedPopulationCount: '1',
      },
    }
    expect(summarizeOutcomeMeasurements(dataset, definition)).toMatchObject({
      status: 'calculated',
      value: '1',
    })
    expect(() =>
      summarizeOutcomeMeasurements(
        { ...dataset, cohort: { ...dataset.cohort, basis: 'period_operational' } },
        definition,
      ),
    ).toThrow()
  })
  it('완성된 결과 정의와 같은 조직·서비스·개정을 참조한 요구 조건을 허용한다', () => {
    expect(() => assertOutcomeDefinitionRevision(measurementDefinition)).not.toThrow()
    expect(() =>
      assertWorkloadRequirementRevision(measurementRequirement, measurementDefinition),
    ).not.toThrow()
  })
  it('타 조직·mode·서비스·정의와 다른 기간·모집단 요구 조건을 거부한다', () => {
    for (const change of [
      { dataMode: 'demo' as const },
      { serviceId: measurementRequirement.id },
      { definitionRevisionId: measurementRequirement.id },
      { populationId: 'other' },
      { period: { ...measurementRequirement.period, end: '2026-12-01T00:00:00Z' } },
    ])
      expect(() =>
        assertWorkloadRequirementRevision(
          { ...measurementRequirement, ...change },
          measurementDefinition,
        ),
      ).toThrow()
  })
  it('재시도 3회도 마지막 판정의 고유 업무 결과 1건만 집계한다', () => {
    const dataset = measurementDataset([
      outcomeRow({ attemptNo: 1, status: 'rejected' }),
      outcomeRow({ sourceRecordKey: 'row-2', attemptNo: 2, status: 'rejected' }),
      outcomeRow({ sourceRecordKey: 'row-3', attemptNo: 3 }),
    ])
    expect(summarizeOutcomeMeasurements(dataset, measurementDefinition)).toMatchObject({
      status: 'calculated',
      value: '1',
      measurementKind: 'joint_quality_slo',
      confidence: 'observed',
    })
  })
  it('quality와 SLO 주변 통과율만으로 동시 성공을 생성하지 않는다', () => {
    expect(
      summarizeOutcomeMeasurements(
        measurementDataset([outcomeRow({ jointBasis: 'marginal_only' })]),
        measurementDefinition,
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'JOINT_NOT_OBSERVED' })
  })
  it('초안 채택은 최종 추론 품질 분모와 분리한다', () => {
    const definition = { ...measurementDefinition, outcomeKind: 'draft_acceptance' as const }
    expect(
      summarizeOutcomeMeasurements(
        measurementDataset([
          outcomeRow({
            evaluationStage: 'draft_acceptance',
            acceptedDraft: true,
            qualityPassed: null,
            sloPassed: null,
          }),
        ]),
        definition,
      ),
    ).toMatchObject({ status: 'calculated', value: '1', measurementKind: 'draft_acceptance' })
    expect(
      summarizeOutcomeMeasurements(
        measurementDataset([outcomeRow({ acceptedDraft: true, status: 'pending_review' })]),
        measurementDefinition,
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'COHORT_INCOMPLETE' })
  })
  it('미완결·미확인과 완료된 0건을 구분한다', () => {
    expect(
      summarizeOutcomeMeasurements(
        { ...measurementDataset([]), cohort: { ...measurementDataset([]).cohort, closed: false } },
        measurementDefinition,
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'COHORT_INCOMPLETE' })
    expect(
      summarizeOutcomeMeasurements(
        measurementDataset([outcomeRow({ qualityPassed: null })]),
        measurementDefinition,
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'MEASUREMENT_UNKNOWN' })
    expect(
      summarizeOutcomeMeasurements(
        measurementDataset([outcomeRow({ qualityPassed: false })]),
        measurementDefinition,
      ),
    ).toMatchObject({ status: 'calculated', value: '0' })
  })
  it('합성 원천과 가정 자료를 관측으로 승격하지 않는다', () => {
    expect(() =>
      assertMeasurementDatasetRevision(
        {
          ...measurementDataset([]),
          provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
        },
        measurementDefinition,
      ),
    ).toThrow()
    expect(
      summarizeOutcomeMeasurements(
        { ...measurementDataset([outcomeRow()]), datumBasis: 'assumed' },
        measurementDefinition,
      ),
    ).toMatchObject({ confidence: 'assumed' })
  })
  it('같은 원문행과 같은 업무 시도를 중복 등록하거나 다른 정의·단위를 섞을 수 없다', () => {
    expect(() =>
      assertMeasurementDatasetRevision(
        measurementDataset([outcomeRow(), outcomeRow()]),
        measurementDefinition,
      ),
    ).toThrow()
    expect(() =>
      assertMeasurementDatasetRevision(
        measurementDataset([outcomeRow(), outcomeRow({ sourceRecordKey: 'another' })]),
        measurementDefinition,
      ),
    ).toThrow()
    expect(() =>
      assertMeasurementDatasetRevision(
        { ...measurementDataset([]), unit: 'token' },
        measurementDefinition,
      ),
    ).toThrow()
    expect(() =>
      assertMeasurementDatasetRevision(
        measurementDataset([outcomeRow({ definitionRevisionId: measurementRequirement.id })]),
        measurementDefinition,
      ),
    ).toThrow()
  })
})
