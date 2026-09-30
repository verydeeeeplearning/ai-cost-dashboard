import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CHANGE_DETECTION_POLICY,
  classifyFxChange,
  classifyMeasurementChange,
  classifyPriceChange,
  classifyRun,
  type PriceSnapshot,
} from '@/domain/policies/change-classification'

const snapshot = (rate: string, overrides: Partial<PriceSnapshot> = {}): PriceSnapshot => ({
  contentHash: `hash-${rate}`,
  rate,
  unitKey: 'input_token|1000000|USD',
  ...overrides,
})
const change = (previous: string | null, next: string | null, extra = {}) =>
  classifyPriceChange({
    previous: previous === null ? null : snapshot(previous),
    next: next === null ? null : snapshot(next),
    evidenceOk: true,
    modelMapped: true,
    ...extra,
  })

describe('변경 등급 분류', () => {
  it('정규 내용 해시가 같으면 기록만 한다', () => {
    expect(
      classifyPriceChange({
        previous: snapshot('2.5'),
        next: snapshot('2.5'),
        evidenceOk: true,
        modelMapped: true,
      }),
    ).toMatchObject({ kind: 'unchanged', grade: 'record' })
  })

  it.each([
    ['2.00', '2.10', 'small_price', 'A'],
    ['2.00', '2.1002', 'medium_price', 'B'],
    ['2.00', '2.5998', 'medium_price', 'B'],
    ['2.00', '2.60', 'jump', 'C'],
    ['2.00', '1.40', 'jump', 'C'],
    ['2.00', '1.90', 'small_price', 'A'],
  ] as const)('가격 %s → %s는 %s(%s)다', (previous, next, kind, grade) => {
    expect(change(previous, next)).toMatchObject({ kind, grade })
  })

  it('소폭 변경이라도 근거 원문이나 파서 상태가 정상이 아니면 A로 분류하지 않는다', () => {
    expect(change('2.00', '2.05', { evidenceOk: false })).toMatchObject({
      kind: 'small_price',
      grade: 'B',
    })
  })

  it('무료에서 유료, 유료에서 무료로 바뀌면 급변(C)이다', () => {
    expect(change('0', '0.1')).toMatchObject({ kind: 'jump', grade: 'C' })
    expect(change('0.1', '0')).toMatchObject({ kind: 'jump', grade: 'C' })
  })

  it('새 항목은 모델 대응이 정확하면 B, 없으면 보류다', () => {
    expect(change(null, '2.00')).toMatchObject({ kind: 'new_item', grade: 'B' })
    expect(change(null, '2.00', { modelMapped: false })).toMatchObject({
      kind: 'new_item',
      grade: 'hold',
    })
  })

  it('단위·조건·통화가 바뀌면 우회할 수 없는 C다', () => {
    const result = classifyPriceChange({
      previous: snapshot('2.00'),
      next: snapshot('2.00', { contentHash: 'other', unitKey: 'input_token|1000|USD' }),
      evidenceOk: true,
      modelMapped: true,
    })
    expect(result).toMatchObject({ kind: 'unit_or_condition', grade: 'C', overridable: false })
  })

  it('사라진 항목은 자동 삭제하지 않는 C이고, 연속 3회부터 중단 후보다', () => {
    expect(change('2.00', null, { missingStreak: 2 })).toMatchObject({
      kind: 'disappeared',
      grade: 'C',
      stopCandidate: false,
    })
    expect(change('2.00', null, { missingStreak: 3 })).toMatchObject({ stopCandidate: true })
  })

  it('같은 출처의 다른 리전·채널 중앙값 대비 3배 이상 또는 1/3 이하, 음수는 이상치(C)다', () => {
    expect(change('2.00', '2.05', { peerMedianRate: '0.68' })).toMatchObject({
      kind: 'outlier',
      grade: 'C',
    })
    expect(change('2.00', '2.05', { peerMedianRate: '0.69' })).toMatchObject({
      kind: 'small_price',
    })
    expect(change('2.00', '2.01', { peerMedianRate: '6.03' })).toMatchObject({ kind: 'outlier' })
    expect(change('2.00', '2.01', { peerMedianRate: '6.02' })).toMatchObject({
      kind: 'small_price',
    })
    expect(change(null, '-0.1')).toMatchObject({ kind: 'outlier', grade: 'C' })
  })

  it('성능 측정은 기존 곡선을 유지한 추가만 A이고, 환율은 같은 제공자·기준일 규칙의 새 영업일만 A다', () => {
    expect(classifyMeasurementChange({ existingCurvesKept: true })).toMatchObject({
      kind: 'measurement_added',
      grade: 'A',
    })
    expect(classifyMeasurementChange({ existingCurvesKept: false }).grade).toBe('C')
    expect(classifyFxChange({ sameProvider: true, sameDateRule: true })).toMatchObject({
      kind: 'fx_new_day',
      grade: 'A',
    })
    expect(classifyFxChange({ sameProvider: false, sameDateRule: true }).grade).toBe('B')
  })

  it('A 변경이 전체의 20%를 넘으면 모두 B로 올리고, 20% 이하이면 그대로 둔다', () => {
    const a = change('2.00', '2.02')
    const unchanged = change('2.00', '2.00')
    const at20 = classifyRun({
      schemaValid: true,
      previousRowCount: 10,
      currentRowCount: 10,
      items: [a, a, ...Array(8).fill(unchanged)],
    })
    const over20 = classifyRun({
      schemaValid: true,
      previousRowCount: 10,
      currentRowCount: 10,
      items: [a, a, a, ...Array(7).fill(unchanged)],
    })
    expect(at20).toMatchObject({ status: 'ok' })
    if (at20.status === 'ok')
      expect(at20.items.filter((item) => item.grade === 'A')).toHaveLength(2)
    expect(over20.status).toBe('ok')
    if (over20.status === 'ok') {
      expect(over20.items.filter((item) => item.grade === 'A')).toHaveLength(0)
      expect(over20.items.filter((item) => item.grade === 'B')).toHaveLength(3)
    }
  })

  it('스키마 위반, 빈 응답, 행 수 50% 이상 감소는 실행 실패이고 후보를 만들지 않는다', () => {
    const base = { schemaValid: true, previousRowCount: 100, items: [] }
    expect(classifyRun({ ...base, schemaValid: false, currentRowCount: 100 })).toEqual({
      status: 'failed',
      kind: 'structure',
      reason: 'SCHEMA_INVALID',
    })
    expect(classifyRun({ ...base, currentRowCount: 0 })).toMatchObject({ reason: 'EMPTY_RESPONSE' })
    expect(classifyRun({ ...base, currentRowCount: 50 })).toMatchObject({ reason: 'ROW_DROP' })
    expect(classifyRun({ ...base, currentRowCount: 51 })).toMatchObject({ status: 'ok' })
  })

  it('기본 정책 값은 도메인 규칙 표와 같다', () => {
    expect(DEFAULT_CHANGE_DETECTION_POLICY).toMatchObject({
      smallChangeMax: '0.05',
      jumpMin: '0.3',
      autoShareMax: '0.2',
      disappearanceStreak: 3,
      outlierFactor: '3',
      rowDropMin: '0.5',
    })
  })
})
