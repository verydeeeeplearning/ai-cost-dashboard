import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TRANSITION,
  DEFAULT_DEMAND,
  previewDemoTransition,
  previewDemoDemand,
  previewDemoRedeployment,
} from '@/application/enterprise/demo-planning'

const plan = (id: string, minutes = '4800') => ({
  id,
  sourceService: '문의 처리',
  targetService: '후속 지원',
  roleId: 'operator',
  ownerRole: '운영 담당',
  completionRule: '지원 업무 완료',
  minutes,
  stage: 'planned' as const,
  previousEventId: null,
  evidenceRevisionId: null,
  syntheticObservation: false,
})
describe('별도 합성 계약·수요·재투입', () => {
  it('10월 전환은 잔여300만+신규210만+전환100만을 한 번씩 계산한다', () => {
    const p = previewDemoTransition(DEFAULT_TRANSITION)
    expect(p).toMatchObject({
      status: 'ready',
      keepCash: '3000000',
      switchCash: '6100000',
      incrementalCash: '3100000',
      periodCost: '6100000',
      remainingObligation: '3000000',
      overlapMonths: '3',
    })
    const later = previewDemoTransition({ ...DEFAULT_TRANSITION, transitionMonth: '2026-12' })
    expect(later).toMatchObject({
      status: 'ready',
      switchCash: '4700000',
      periodCost: '4700000',
      remainingObligation: '1000000',
      overlapMonths: '1',
    })
  })
  it('해지·갱신 미확인은 절감·원가를 미산정으로 유지하고 잘못된 시점은 거부한다', () => {
    expect(previewDemoTransition({ ...DEFAULT_TRANSITION, termination: 'unknown' })).toMatchObject({
      status: 'unknown',
      switchCash: null,
      periodCost: null,
    })
    expect(previewDemoTransition({ ...DEFAULT_TRANSITION, renewal: 'unknown' }).status).toBe(
      'unknown',
    )
    expect(() =>
      previewDemoTransition({ ...DEFAULT_TRANSITION, transitionMonth: '2027-01' }),
    ).toThrow()
  })
  it('수요 2만과 한도1.5만은 거부·대기·대체까지 보존한다', () => {
    for (const disposition of ['rejected', 'queued', 'alternative'] as const) {
      const p = previewDemoDemand({
        ...DEFAULT_DEMAND,
        disposition,
        alternativeQuality: disposition === 'alternative' ? 'unknown' : null,
      })
      expect(p.requested).toBe('20000')
      expect(p.served).toBe('15000')
      expect([p.rejected, p.queued, p.alternative].filter((x) => x === '5000')).toHaveLength(1)
    }
    expect(previewDemoDemand({ ...DEFAULT_DEMAND, limit: '0' })).toMatchObject({
      served: '0',
      rejected: '20000',
    })
    expect(() => previewDemoDemand({ ...DEFAULT_DEMAND, requested: '-1' })).toThrow()
  })
  it('100시간 원천에80시간을 두 번 배정하거나 역할을 바꾸면 거부한다', () => {
    expect(previewDemoRedeployment([plan('one')]).totals.planned).toBe('4800')
    expect(() => previewDemoRedeployment([plan('one'), plan('two')])).toThrow()
    expect(() => previewDemoRedeployment([{ ...plan('one'), roleId: 'engineer' }])).toThrow()
  })
  it('각 단계는 별도 사건이며 실행 없이 관측으로 건너뛸 수 없다', () => {
    const evidence = '77777777-7777-4777-8777-000000000090'
    const a = plan('a'),
      b = {
        ...a,
        id: 'b',
        stage: 'assignment_confirmed' as const,
        previousEventId: 'a',
        evidenceRevisionId: evidence,
      },
      c = { ...b, id: 'c', stage: 'executed' as const, previousEventId: 'b' },
      d = {
        ...c,
        id: 'd',
        stage: 'observed' as const,
        previousEventId: 'c',
        syntheticObservation: true,
      }
    expect(previewDemoRedeployment([a, b, c, d]).totals).toEqual({
      planned: '4800',
      assignment_confirmed: '4800',
      executed: '4800',
      observed: '4800',
    })
    expect(() => previewDemoRedeployment([a, { ...d, previousEventId: 'a' }])).toThrow()
    expect(() =>
      previewDemoRedeployment([a, b, c, { ...d, syntheticObservation: false }]),
    ).toThrow()
  })
})
