import { describe, expect, it } from 'vitest'
import {
  projectTrainingRecovery,
  trainingLossFromIntervals,
} from '@/domain/goodput/training-progress'

const model = {
  mainGpus: 64,
  jobGpus: 32,
  failedNodeGpus: 8,
  spareGpus: 0,
  hours: '730',
  incidents: 2,
  detectionHours: '0.1',
  replayHours: '0.5',
  initializationHours: '0.2',
  recoveryWaitHours: '4',
  spareWaitHours: '0',
  eventsSeparated: true,
}
describe('학습 진척과 예비 용량', () => {
  it('예비 없는 손실 307.2와 충분한 예비의 손실 51.2를 구분한다', () => {
    const without = projectTrainingRecovery(model),
      withSpare = projectTrainingRecovery({ ...model, spareGpus: 8 })
    expect(without.status).toBe('calculated')
    expect(withSpare.status).toBe('calculated')
    if (without.status === 'calculated' && withSpare.status === 'calculated') {
      expect(without.lostGpuHours.toString()).toBe('307.2')
      expect(withSpare.lostGpuHours.toString()).toBe('51.2')
      expect(withSpare.billedGpus).toBe(72)
      expect(withSpare.normalGpus).toBe(64)
      expect(withSpare.retainedGpuHours.toString()).toBe('46668.8')
    }
  })
  it('예비 부족이나 동시 사건은 시간축 모델 없이 보장하지 않는다', () => {
    expect(projectTrainingRecovery({ ...model, spareGpus: 4 })).toMatchObject({
      status: 'unknown',
      reasonCode: 'SPARE_INSUFFICIENT',
    })
    expect(projectTrainingRecovery({ ...model, eventsSeparated: false })).toMatchObject({
      status: 'unknown',
      reasonCode: 'TIME_AXIS_REQUIRED',
    })
    expect(() => projectTrainingRecovery({ ...model, incidents: 100000 })).toThrow()
  })
  it('서로 겹치지 않는 사건의 복구 시간이 노출 기간을 넘으면 거부한다', () => {
    expect(() => projectTrainingRecovery({ ...model, hours: '5' })).toThrow()
  })
  it('겹친 경보는 GPU별 시간 합집합으로 계산하고 기간 밖은 제외한다', () => {
    const period = { start: '2026-10-01T00:00:00Z', end: '2026-10-01T04:00:00Z', timeZone: 'UTC' }
    const result = trainingLossFromIntervals(
      period,
      ['gpu-1', 'gpu-2'],
      [
        {
          incidentId: 'failure-a',
          gpuIds: ['gpu-1', 'gpu-2'],
          start: '2026-10-01T00:00:00Z',
          end: '2026-10-01T02:00:00Z',
        },
        {
          incidentId: 'same-alert',
          gpuIds: ['gpu-1'],
          start: '2026-10-01T01:00:00Z',
          end: '2026-10-01T03:00:00Z',
        },
        {
          incidentId: 'outside',
          gpuIds: ['gpu-2'],
          start: '2026-09-30T20:00:00Z',
          end: '2026-09-30T23:00:00Z',
        },
      ],
    )
    expect(result.lostGpuHours.toString()).toBe('5')
    expect(result.retainedGpuHours.toString()).toBe('3')
    expect(() =>
      trainingLossFromIntervals(
        period,
        ['gpu-1'],
        [{ incidentId: 'x', gpuIds: ['spare-1'], start: period.start, end: period.end }],
      ),
    ).toThrow()
  })
})
