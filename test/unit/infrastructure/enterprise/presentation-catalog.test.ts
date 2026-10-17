import { describe, expect, it } from 'vitest'
import {
  readPresentationDataset,
  parsePresentationDataset,
} from '@/infrastructure/enterprise/presentation-case-catalog'
import {
  presentationCaseReferenceKey,
  presentationCaseContext,
} from '@/application/enterprise/presentation-case-context'

const organizationId = '11111111-1111-4111-8111-111111111111'
const sessionId = '22222222-2222-4222-8222-222222222222'
const otherSessionId = '33333333-3333-4333-8333-333333333333'
const serviceId = '44444444-4444-4444-8444-444444444444'
const otherServiceId = '55555555-5555-4555-8555-555555555555'
const context = {
  organizationId,
  dataMode: 'demo' as const,
  sessionId,
  datasetVersion: 'enterprise-presentation/2026-10-v1',
  catalogKey: 'CS-B01',
  serviceId,
}

describe('고객 검토 사례의 고정 입력 계약', () => {
  it('12개 업무와 10개 유형의 60개 서로 다른 사례를 제공한다', () => {
    const data = readPresentationDataset()
    expect(data.departments).toHaveLength(8)
    expect(data.services).toHaveLength(12)
    expect(data.cases).toHaveLength(60)
    expect(new Set(data.cases.map((row) => row.key)).size).toBe(60)
    for (const family of 'ABCDEFGHIJ')
      expect(data.cases.filter((row) => row.family === family)).toHaveLength(6)
    expect(data.provenance).toEqual({ dataMode: 'demo', syntheticDependency: true })
  })

  it('모든 사례를 존재하는 부서·업무와 기존 화면에 연결한다', () => {
    const data = readPresentationDataset()
    for (const row of data.cases) {
      const service = data.services.find((item) => item.key === row.serviceKey)
      expect(service).toBeDefined()
      expect(data.departments.some((item) => item.key === service?.departmentKey)).toBe(true)
      expect(row.title).not.toMatch(/시연|합성|mock|fixture|demo/i)
      expect(row.primaryScreen).toBeTruthy()
      expect(row.conditionSummary.length).toBeGreaterThan(3)
    }
  })

  it('공개 가격이나 계산 정답을 사례 정의에 주입하지 않는다', () => {
    const data = readPresentationDataset()
    expect(() =>
      parsePresentationDataset({
        ...data,
        cases: [{ ...data.cases[0], expectedResult: { amount: '1000' } }, ...data.cases.slice(1)],
      }),
    ).toThrow()
    expect(JSON.stringify(data)).not.toContain('verificationStatus')
    expect(JSON.stringify(data)).not.toContain('expectedRevenue')
  })

  it('같은 key를 가진 두 사례와 누락한 사례를 거부한다', () => {
    const data = readPresentationDataset()
    expect(() =>
      parsePresentationDataset({ ...data, cases: [data.cases[0], ...data.cases.slice(0, 59)] }),
    ).toThrow()
    expect(() => parsePresentationDataset({ ...data, cases: data.cases.slice(1) })).toThrow()
  })

  it('없는 업무·부서와 중복 업무를 거부한다', () => {
    const data = readPresentationDataset()
    expect(() =>
      parsePresentationDataset({
        ...data,
        cases: [{ ...data.cases[0], serviceKey: 'U99' }, ...data.cases.slice(1)],
      }),
    ).toThrow()
    expect(() =>
      parsePresentationDataset({
        ...data,
        services: [{ ...data.services[0], departmentKey: 'missing' }, ...data.services.slice(1)],
      }),
    ).toThrow()
    expect(() =>
      parsePresentationDataset({
        ...data,
        services: [data.services[0], ...data.services.slice(0, 11)],
      }),
    ).toThrow()
  })

  it('달력에 없는 날짜와 거꾸로 된 기간을 거부한다', () => {
    const data = readPresentationDataset()
    expect(() =>
      parsePresentationDataset({
        ...data,
        planningPeriod: { ...data.planningPeriod, start: '2026-02-30T00:00:00+09:00' },
      }),
    ).toThrow()
    expect(() =>
      parsePresentationDataset({
        ...data,
        observationPeriod: { ...data.observationPeriod, start: data.observationPeriod.end },
      }),
    ).toThrow()
  })

  it('계획의 시작 전에 끝난 관측 기간을 쓰고 같은 기간의 비교 계획을 별도로 둔다', () => {
    const data = readPresentationDataset()
    expect(Date.parse(data.observationPeriod.end)).toBeLessThanOrEqual(
      Date.parse(data.planningPeriod.start),
    )
    expect(data.comparisonPlanPeriod).toEqual(data.observationPeriod)
    expect(data.observationMonths).toEqual(['2026-07', '2026-08', '2026-09'])
  })

  it('반환한 정의를 수정해도 다음 요청의 원본은 바뀌지 않는다', () => {
    const data = readPresentationDataset()
    ;(data.cases[0] as { title: string }).title = '변경된 제목'
    expect(readPresentationDataset().cases[0]?.title).not.toBe('변경된 제목')
  })
})

describe('사례별 브라우저 참조 문맥', () => {
  it('세션·조직·자료판·업무·사례를 모두 저장 key에 포함한다', () => {
    const key = presentationCaseReferenceKey(context, 'model')
    const others = [
      { ...context, organizationId: otherSessionId },
      { ...context, sessionId: otherSessionId },
      { ...context, serviceId: otherServiceId },
      { ...context, catalogKey: 'CS-B02' },
      { ...context, datasetVersion: 'enterprise-presentation/2026-10-v2' },
    ]
    expect(
      new Set([key, ...others.map((item) => presentationCaseReferenceKey(item, 'model'))]).size,
    ).toBe(6)
    expect(presentationCaseReferenceKey(context, 'plan')).not.toBe(key)
  })

  it('잘못된 조직·세션·모드·사례 key를 저장하기 전에 거부한다', () => {
    for (const values of [
      { ...context, organizationId: 'not-a-uuid' },
      { ...context, sessionId: '../another-session' },
      { ...context, dataMode: 'customer' as const },
      { ...context, catalogKey: 'CS-Z99' },
      { ...context, datasetVersion: '' },
    ])
      expect(() => presentationCaseContext(values)).toThrow()
  })

  it('기술 상태 key에 외부 URL이나 경로를 주입할 수 없다', () => {
    for (const name of ['../model', 'https://another.test', '', 'model?case=other'])
      expect(() => presentationCaseReferenceKey(context, name)).toThrow()
  })

  it('URL 문맥과 내부 key는 정규화된 UUID를 사용한다', () => {
    const value = presentationCaseContext({
      ...context,
      organizationId: 'ABCDEF12-1111-4111-8111-111111111111',
    })
    expect(value.organizationId).toBe('abcdef12-1111-4111-8111-111111111111')
    expect(presentationCaseReferenceKey(value, 'model')).toContain(value.organizationId)
  })
})
