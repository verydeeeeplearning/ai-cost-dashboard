import { describe, expect, it } from 'vitest'
import { assessDecisionMonitorContinuity } from '@/domain/enterprise/decision-monitor-continuity'

const at = (h: number) => new Date(Date.UTC(2026, 9, 1, h)).toISOString()
const proof = (start: number, end: number, eligible = true) => ({
  from: at(start),
  until: at(end),
  eligible,
  evidenceRevisionIds: ['fixed-proof'],
})
describe('저장 근거에 따른 정상 유지 구간', () => {
  it('근거가 없거나 중간 구간이 비면 연속 정상을 추정하지 않습니다', () => {
    expect(assessDecisionMonitorContinuity(at(0), at(4), [])).toEqual({
      continuous: false,
      reasonCode: 'SOURCE_CONTINUITY_UNVERIFIED',
    })
    expect(
      assessDecisionMonitorContinuity(at(0), at(4), [proof(0, 1), proof(2, 4)]).continuous,
    ).toBe(false)
  })
  it('권리 회수 뒤 복원되거나 보존 중단이 있어도 정상 시간에 포함하지 않습니다', () => {
    expect(
      assessDecisionMonitorContinuity(at(0), at(4), [proof(0, 4), proof(1, 2, false)]),
    ).toEqual({
      continuous: false,
      reasonCode: 'SOURCE_ELIGIBILITY_INTERRUPTED',
    })
  })
  it('중단 뒤 새 관측의 시작부터 실제 근거가 이어지면 정상 유지가 다시 가능합니다', () => {
    expect(
      assessDecisionMonitorContinuity(at(2), at(26), [
        proof(0, 1),
        proof(1, 2, false),
        proof(2, 26),
      ]),
    ).toEqual({
      continuous: true,
      reasonCode: null,
    })
  })
  it('같은 시각의 중단 기록도 누락하지 않으며 생성 시각으로 빈 구간을 채우지 않습니다', () => {
    expect(
      assessDecisionMonitorContinuity(at(0), at(4), [proof(0, 4), proof(2, 2, false)]).continuous,
    ).toBe(false)
    expect(
      assessDecisionMonitorContinuity(at(0), at(4), [{ ...proof(0, 4), evidenceRevisionIds: [] }])
        .continuous,
    ).toBe(false)
  })
})
