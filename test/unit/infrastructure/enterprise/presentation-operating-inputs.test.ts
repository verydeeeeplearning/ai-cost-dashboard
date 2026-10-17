import { describe, expect, it } from 'vitest'
import { createPresentationOperatingFields } from '@/infrastructure/enterprise/presentation-operating-inputs'
import {
  calculateAssistedOperatingTime,
  calculateHumanTimeBreakEvenFraction,
} from '@/domain/enterprise/operating-time'
import { applyDemandPolicy } from '@/domain/enterprise/demand-policy'
import { validateOperatingModel } from '@/domain/enterprise/operating-model'

const context = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'demo' as const,
  sessionId: '22222222-2222-4222-8222-222222222222',
  datasetVersion: 'enterprise-presentation/2026-10-v1',
  serviceId: '33333333-3333-4333-8333-333333333333',
}
const serviceRevisionId = '44444444-4444-4444-8444-444444444444'
const create = (catalogKey: string) =>
  createPresentationOperatingFields({ ...context, catalogKey }, serviceRevisionId)
const scope = { organizationId: context.organizationId, dataMode: 'demo' as const }

describe('실제 공수 엔진으로 계산하는 여섯 운영 사례 입력', () => {
  it.each([
    ['CS-B01', '154800', '5200'],
    ['CS-B02', '164800', '-4800'],
    ['CS-B03', '160000', '0'],
  ])('%s의 기존 160000분과 대안 공수를 독립 기대값으로 대조한다', (key, minutes, net) => {
    const fields = create(key)
    const value = calculateAssistedOperatingTime({ scope, ...fields.model.assisted })
    expect(value.baselineMinutes.toString()).toBe('160000')
    expect(value.alternativeMinutes.toString()).toBe(minutes)
    expect(value.netMinutes.toString()).toBe(net)
    expect(fields.model.pricing).toBeNull()
  })

  it('채택률 64.8%의 사람 시간 임계값을 기존 엔진으로 재현한다', () => {
    const fields = create('CS-B03')
    const value = calculateHumanTimeBreakEvenFraction({ scope, ...fields.model.assisted })
    expect(value.status).toBe('within_range')
    if (value.status !== 'no_unique_threshold') expect(value.fraction.toString()).toBe('0.648')
  })

  it('재시도율 25%의 호출과 토큰을 같은 고유 업무량에서 계산한다', () => {
    const fields = create('CS-B04')
    const value = calculateAssistedOperatingTime({ scope, ...fields.model.assisted })
    expect(value.inquiries.toString()).toBe('20000')
    expect(value.calls.toString()).toBe('25000')
    expect(value.inputTokens.toString()).toBe('75000000')
    expect(value.outputTokens.toString()).toBe('12500000')
  })

  it('성장 수요의 초과 8000건을 대기량으로 남긴다', () => {
    const fields = create('CS-B05')
    expect(fields.baselineDemand).toBe('10000')
    const value = applyDemandPolicy(scope, fields.model.assisted.demand, {
      scope,
      ...fields.demandPolicy,
    })
    expect(value.requested.toString()).toBe('20000')
    expect(value.served.toString()).toBe('12000')
    expect(value.queued.toString()).toBe('8000')
  })

  it('성장 전 10000건의 기준 모델도 별도 입력으로 준비한다', () => {
    const fields = createPresentationOperatingFields(
      {
        ...context,
        catalogKey: 'CS-B05',
      },
      serviceRevisionId,
      'baseline',
    )
    const value = calculateAssistedOperatingTime({ scope, ...fields.model.assisted })
    expect(value.inquiries.toString()).toBe('10000')
    expect(value.calls.toString()).toBe('11000')
  })

  it('재투입 사례의 확보분 60시간과 요청 40·30시간을 분리한다', () => {
    const fields = create('CS-B06')
    const value = calculateAssistedOperatingTime({ scope, ...fields.model.assisted })
    expect(value.netMinutes.toString()).toBe('3600')
    expect(fields.redeploymentMinutes).toEqual(['2400', '1800'])
  })

  it('모든 사례가 기존 단계·분기·용량 검사와 원시 입력 계약을 충족한다', () => {
    for (let i = 1; i <= 6; i++) {
      const fields = create(`CS-B0${i}`)
      expect(() => validateOperatingModel({ scope, ...fields.model.model })).not.toThrow()
      expect(fields.model.serviceId).toBe(context.serviceId)
      expect(fields.model.serviceRevisionId).toBe(serviceRevisionId)
      expect(fields.model.model.period.end).toBe('2026-11-01T00:00:00+09:00')
      expect(fields.model.name).not.toMatch(/시연|합성|mock|fixture/i)
    }
  })

  it('다른 유형이나 모드·자료판의 입력을 현재 사례로 대체하지 않는다', () => {
    expect(() => create('CS-A01')).toThrow()
    expect(() =>
      createPresentationOperatingFields(
        {
          ...context,
          catalogKey: 'CS-B01',
          dataMode: 'customer',
        },
        serviceRevisionId,
      ),
    ).toThrow()
    expect(() =>
      createPresentationOperatingFields(
        {
          ...context,
          catalogKey: 'CS-B01',
          datasetVersion: 'enterprise-presentation/missing',
        },
        serviceRevisionId,
      ),
    ).toThrow()
  })
})
