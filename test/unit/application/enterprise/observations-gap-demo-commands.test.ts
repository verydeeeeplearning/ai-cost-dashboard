import { describe, expect, it } from 'vitest'
import {
  DEMO_ACTUALS_FIXTURE,
  previewDemoActuals,
  validateDemoWorkspaceCommand,
  validateDemoWorkspaceHistory,
} from '@/application/enterprise/demo-observations'
import { createDemoOperations, createDemoProduct } from '@/application/enterprise/demo-economics'
import {
  DEFAULT_DEMAND,
  DEFAULT_TRANSITION,
  previewDemoDemand,
  previewDemoRedeployment,
  previewDemoTransition,
} from '@/application/enterprise/demo-planning'
import type {
  DemoActualsKind,
  DemoWorkspaceCommand,
  DemoWorkspaceScope,
} from '@/application/enterprise/dtos/demo-workspace'
import type { DemoRedeploymentEvent } from '@/application/enterprise/dtos/demo-planning'

// 모두 합성 시연 입력이다. 공개 고정 가격·성능·환율을 대신하는 자료가 아니다.
const product = {
  price: '600',
  quantity: '30000',
  totalCost: '9000000',
  included: '100',
  limit: '1000',
  support: '업무시간 지원',
  refund: '재검토 후 환불',
  quality: '합성 품질 조건',
}
const plan = { firstCheck: '2026-10-20', ownerRole: '합성 측정 담당' }
const followup = { sourceDocumentId: 'synthetic-fixed-document', reason: '합성 후속 검토' }
const event: DemoRedeploymentEvent = {
  id: 'synthetic-plan',
  sourceService: '문의 처리',
  targetService: '문서 검토',
  roleId: 'operator',
  ownerRole: '합성 책임자',
  completionRule: '검토 완료',
  minutes: '60',
  stage: 'planned',
  previousEventId: null,
  evidenceRevisionId: null,
  syntheticObservation: false,
}
const evidenceId = '00000000-0000-4000-8000-000000007001'
function reject(scope: DemoWorkspaceScope, input: unknown, code = 'INVALID_INPUT') {
  expect(() => validateDemoWorkspaceCommand(scope, input as DemoWorkspaceCommand)).toThrow(
    expect.objectContaining({ code }),
  )
}

describe('observations-gap: 합성 실적·상품·측정·후속 저장 명령', () => {
  it.each([
    ['quality', '90', '%', 'assumed'],
    ['revenue', '18000000', '원', 'assumed'],
    ['labor', '72', '시간', 'partial'],
  ] as const)('실적 %s는 명시한 단위·증거 수준으로 반환한다', (kind, total, unit, claim) => {
    expect(previewDemoActuals(kind, DEMO_ACTUALS_FIXTURE[kind])).toMatchObject({
      total,
      unit,
      claim,
      errors: [],
      dataMode: 'demo',
    })
  })
  it.each([
    ['잘못된 머리글', 'key,amount\na,10', 1, '10'],
    ['열 누락', 'sourceRecordKey,value\na', 2, '0'],
    ['품질 상한 초과', 'sourceRecordKey,value\na,100.000001', 2, '0'],
    ['여러 품질 행', 'sourceRecordKey,value\na,90\nb,80', 1, '170'],
  ] as const)('%s는 유효 행 합계와 행 오류를 분리한다', (_label, source, errors, total) => {
    const result = previewDemoActuals('quality', source)
    expect(result.errors).toHaveLength(errors)
    expect(result.total).toBe(total)
  })
  it('행 상한은 1000개를 허용하고 1001개를 확정 불가로 표시한다', () => {
    const source =
      'sourceRecordKey,value\n' +
      Array.from({ length: 1001 }, (_, i) => 'row-' + i + ',1').join('\n')
    expect(previewDemoActuals('billing', source).errors).toHaveLength(1)
    expect(previewDemoActuals('billing', source.slice(0, source.lastIndexOf('\n')))).toMatchObject({
      total: '1000',
      errors: [],
    })
  })
  it.each([
    ['알 수 없는 실적 종류', 'other' as DemoActualsKind, 'sourceRecordKey,value\na,1'],
    ['원문 크기 초과', 'billing' as const, 'a'.repeat(100001)],
  ])('%s는 입력 오류다', (_label, kind, source) => {
    expect(() => previewDemoActuals(kind, source)).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT' }),
    )
  })
  it('고객 범위는 합성 명령 저장에 사용할 수 없다', () => {
    reject(
      'customer' as DemoWorkspaceScope,
      { kind: 'product', data: product },
      'UNSUPPORTED_SCOPE',
    )
  })
  it('허용된 수만큼 다른 키를 끼워 넣어도 엄격 필드 검증이 거절한다', () => {
    reject('B-CASH', {
      kind: 'measurement-plan',
      data: { firstCheck: plan.firstCheck, extra: 'x' },
    })
  })
  it.each([
    ['상품 포함량 소수', { ...product, included: '1.5' }],
    ['상품 한도 음수', { ...product, limit: '-1' }],
    ['상품 포함량 한도 초과', { ...product, included: '1001' }],
    ['상품 조건 길이 초과', { ...product, support: 'x'.repeat(1001) }],
    ['상품 조건 문자열 아님', { ...product, refund: null }],
  ])('%s는 저장할 수 없다', (_label, data) => reject('P-PRODUCT', { kind: 'product', data }))
  it('상품 조건·측정 계획·후속 검토는 유효한 별도 범위에서 저장 가능하다', () => {
    expect(() =>
      validateDemoWorkspaceCommand('P-PRODUCT', { kind: 'product', data: product }),
    ).not.toThrow()
    expect(() =>
      validateDemoWorkspaceCommand('B-CASH', { kind: 'measurement-plan', data: plan }),
    ).not.toThrow()
    expect(() =>
      validateDemoWorkspaceCommand('P-PRODUCT', { kind: 'follow-up', data: followup }),
    ).not.toThrow()
  })
  it.each([
    ['날짜 표기 오류', { ...plan, firstCheck: '2026/10/20' }],
    ['해석 불가 날짜', { ...plan, firstCheck: '2026-99-99' }],
    ['담당 역할 공백', { ...plan, ownerRole: '  ' }],
    ['담당 역할 길이 초과', { ...plan, ownerRole: 'x'.repeat(201) }],
  ])('%s인 측정 계획을 거절한다', (_label, data) =>
    reject('B-CASH', { kind: 'measurement-plan', data }),
  )
  it.each(['  ', 'x'.repeat(1001)])('비어 있거나 긴 후속 이유를 거절한다', (reason) => {
    reject('B-CASH', { kind: 'follow-up', data: { ...followup, reason } })
  })
  it.each([
    [
      '품질 합성 값 조작',
      { ...previewDemoActuals('quality', DEMO_ACTUALS_FIXTURE.quality), total: '100' },
    ],
    ['품질 오류 행', previewDemoActuals('quality', 'sourceRecordKey,value\na,101')],
  ])('%s는 검증된 실적으로 저장할 수 없다', (_label, data) => {
    reject('B-CASH', { kind: 'actuals', data, supersedesId: null, reason: '합성 확인' })
  })
  it.each(['  ', 'x'.repeat(1001)])('실적 확정 이유가 없거나 너무 길면 저장 불가다', (reason) => {
    reject('B-CASH', {
      kind: 'actuals',
      data: previewDemoActuals('quality', DEMO_ACTUALS_FIXTURE.quality),
      supersedesId: null,
      reason,
    })
  })
  it('매출은 상품 범위에서 가정 값으로 확인한다', () => {
    expect(() =>
      validateDemoWorkspaceCommand('P-PRODUCT', {
        kind: 'actuals',
        data: previewDemoActuals('revenue', DEMO_ACTUALS_FIXTURE.revenue),
        supersedesId: null,
        reason: '합성 매출 확인',
      }),
    ).not.toThrow()
  })
  it('확정 불가 계약 조건을 ready 결과로 조작해도 재계산 검증이 거절한다', () => {
    const data = previewDemoTransition({ ...DEFAULT_TRANSITION, termination: 'unknown' })
    reject('CONTRACT-TRANSITION', {
      kind: 'contract-transition',
      data: { ...data, status: 'ready' },
    })
  })
  it('수요 초과를 대체 경로로 보낼 때 품질 차이를 유지하고 조작 결과를 거절한다', () => {
    const data = previewDemoDemand({
      ...DEFAULT_DEMAND,
      disposition: 'alternative',
      alternativeQuality: 'different',
    })
    expect(data).toMatchObject({
      requested: '20000',
      served: '15000',
      alternative: '5000',
      qualityImpact: 'different',
    })
    reject('OPS-MONTH', { kind: 'demand-policy', data: { ...data, alternative: '0' } })
  })
  it('순 공수 0이면 동일, 과도한 운영 공수이면 증가로 표시한다', () => {
    // 20,000건의 기대 처리 공수는 150,000분이다. 기준 160,000분까지 운영 공수 10,000분이면 동일하다.
    expect(
      createDemoOperations({ operationsHours: '0', acceptancePercent: '0', retryPercent: '0' })
        .netDirection,
    ).toBe('increased')
    const zero = createDemoOperations({ inquiries: '0', operationsHours: '0' })
    expect(zero).toMatchObject({ netHours: '0', netDirection: 'equal', calls: '0' })
  })
  it('완료 0인 상품은 매출 0이고 단위원가는 알 수 없음으로 표시한다', () => {
    expect(createDemoProduct({ quantity: '0', totalCost: '9000000' })).toMatchObject({
      revenue: { amount: '0', currency: 'KRW' },
      unitCost: { status: 'unknown', reasonCode: 'ZERO_OUTCOME_DENOMINATOR' },
    })
  })
})

describe('observations-gap: 재투입 계획과 단계 이력의 근거 계약', () => {
  it('취소 가능한 계약의 해지 수수료는 현금과 기간 비용에 별도로 포함한다', () => {
    const result = previewDemoTransition({
      ...DEFAULT_TRANSITION,
      termination: 'cancellable',
      transitionMonth: '2026-11',
      overlap: '0',
      cancellationFee: '250000',
    })
    expect(result).toMatchObject({
      status: 'ready',
      keepCash: '3000000',
      switchCash: '3650000',
      incrementalCash: '650000',
      periodCost: '3650000',
      remainingObligation: '0',
    })
  })
  it.each(['-1', '1e3', '1000000000000', '1.1234567'])(
    '전환 수수료 %s는 유효 범위를 벗어난다',
    (cancellationFee) => {
      expect(() => previewDemoTransition({ ...DEFAULT_TRANSITION, cancellationFee })).toThrow()
    },
  )
  it('planned 재투입 명령은 저장 전 원량과 단계를 확인한다', () => {
    expect(() =>
      validateDemoWorkspaceCommand('OPS-MONTH', { kind: 'redeployment-event', data: event }),
    ).not.toThrow()
    expect(previewDemoRedeployment([event]).totals.planned).toBe('60')
  })
  it.each([
    ['사건 100개 상한', Array.from({ length: 101 }, (_, i) => ({ ...event, id: 'e-' + i }))],
    ['책임 역할 공백', [{ ...event, ownerRole: ' ' }]],
    ['완료 기준 길이 초과', [{ ...event, completionRule: 'x'.repeat(201) }]],
    ['다른 출발 업무', [{ ...event, sourceService: '다른 업무' }]],
    ['계획에 실행 근거', [{ ...event, evidenceRevisionId: evidenceId }]],
    [
      '없는 이전 사건',
      [
        {
          ...event,
          id: 'confirmed',
          stage: 'assignment_confirmed' as const,
          previousEventId: 'missing',
          evidenceRevisionId: evidenceId,
        },
      ],
    ],
  ])('%s를 이력에서 거절한다', (_label, events) => {
    expect(() =>
      validateDemoWorkspaceHistory(
        events.map((data) => ({ kind: 'redeployment-event' as const, data })),
      ),
    ).toThrow()
  })
  it('단계가 바뀌어도 책임·완료 기준·출발 업무를 유지해야 한다', () => {
    const confirmed = {
      ...event,
      id: 'confirmed',
      stage: 'assignment_confirmed' as const,
      previousEventId: event.id,
      evidenceRevisionId: evidenceId,
    }
    for (const changed of [{ ownerRole: '다른 담당' }, { completionRule: '다른 완료' }]) {
      expect(() => previewDemoRedeployment([event, { ...confirmed, ...changed }])).toThrow()
    }
    expect(previewDemoRedeployment([event, confirmed]).totals).toEqual({
      planned: '60',
      assignment_confirmed: '60',
      executed: '0',
      observed: '0',
    })
  })
})
