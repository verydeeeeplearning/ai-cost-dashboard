import { describe, expect, it } from 'vitest'
import { ConsumeDecisionMonitorSamples } from '@/application/enterprise/use-cases/consume-decision-monitor-samples'
import type { DecisionFollowupSample } from '@/application/enterprise/dtos/decision-followup-sample'
import type {
  DecisionMonitorSpecification,
  DecisionMonitorCapture,
  DecisionMonitorSavedState,
} from '@/application/enterprise/dtos/decision-monitor-samples'
import type { DecisionMonitorSampleTransaction } from '@/application/enterprise/ports/decision-monitor-samples'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
const uid = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`
const hash = (id: number) => id.toString(16).padStart(64, '0')
const at = (hour: number) =>
  new Date(Date.parse('2026-10-02T00:00:00.000Z') + hour * 3600000).toISOString()
const scope = { organizationId: uid(1), dataMode: 'demo' as const }
const context: RequestContext = {
  actor: { kind: 'user', userId: uid(2), verifiedEmail: null, memberships: [], platformRoles: [] },
  requestId: 'consumer',
  now: new Date('2026-10-10T00:00:00.000Z'),
}
const monitor: DecisionMonitorSpecification = {
  ...scope,
  id: uid(3),
  serviceId: uid(4),
  targetRevisionId: uid(5),
  conditionRevisionId: uid(6),
  conditionPayloadHash: hash(6),
  causeType: 'cost_change',
  condition: {
    kind: 'metric',
    metric: 'cost_delta',
    period: {
      start: '2026-10-01T00:00:00.000Z',
      end: '2026-11-01T00:00:00.000Z',
      timeZone: 'Asia/Seoul',
    },
    unit: 'KRW',
    operator: 'gt',
    threshold: '100',
  },
  majorCondition: {
    kind: 'metric',
    metric: 'cost_delta',
    period: {
      start: '2026-10-01T00:00:00.000Z',
      end: '2026-11-01T00:00:00.000Z',
      timeZone: 'Asia/Seoul',
    },
    unit: 'KRW',
    operator: 'gt',
    threshold: '180',
  },
  policy: {
    revisionId: uid(6),
    payloadHash: hash(60),
    version: 'decision-work-signal/1',
    clearAfterMs: 86400000,
    reopenAfterMs: 86400000,
    maxNormalGapMs: 21600000,
  },
  cohort: {
    populationId: 'support-all',
    cohortId: 'cohort-october',
    definitionRevisionIds: [uid(7)],
    basis: 'cohort_complete',
  },
}
function sample(id = 10, hour = 0, value: string | null = '150'): DecisionFollowupSample {
  return {
    ...scope,
    serviceId: monitor.serviceId,
    sourceComparisonId: uid(id),
    sourceComparisonHash: hash(id),
    economicSampleKey: hash(id + 1000),
    producerEventKey: `event-${id}`,
    metric: 'cost_delta',
    status: value === null ? 'unknown' : 'calculated',
    value,
    unit: 'KRW',
    period: monitor.condition.period,
    observedAt: at(hour),
    generatedAt: at(hour + 0.01),
    reasonCodes: value === null ? ['UNKNOWN_SOURCE'] : [],
    cohort: { ...monitor.cohort, closed: true, observedUntil: at(hour) },
    execution: {
      planId: uid(20),
      planRevisionId: uid(21),
      observationRevisionId: uid(22),
      actualAppliedAt: '2026-10-01T00:00:00.000Z',
      appliedCount: '2',
      targetCount: '2',
    },
    syntheticDependency: true,
    sourcePins: [{ id: uid(30 + id), payloadHash: hash(30 + id), kind: 'actual_fact' }],
    dataReferences: [],
  }
}
function fixture() {
  let currentSample = sample(),
    state: DecisionMonitorSavedState | null = null,
    processingError: string | null = null,
    failure = false
  const saved: DecisionMonitorCapture[] = [],
    seen = new Set<string>()
  const tx: DecisionMonitorSampleTransaction = {
    requireCurrentProcessing: async () => {
      if (processingError) throw new PlatformError(processingError as 'FORBIDDEN')
    },
    readMonitor: async () => monitor,
    readSample: async () => currentSample,
    hasEconomicSample: async (_scope, _monitorId, _policyHash, key) => seen.has(key),
    readState: async () => state,
    append: async (value) => {
      saved.push(value)
      state = {
        revisionId: uid(500 + saved.length),
        generation: saved.length,
        occurrence: value.occurrence,
      }
      seen.add(value.sample.economicSampleKey)
      if (failure) throw new Error('audit rejected')
    },
  }
  const unitOfWork = {
    writeSnapshot: async <T>(work: (tx: DecisionMonitorSampleTransaction) => Promise<T>) => {
      const before = structuredClone(state),
        count = saved.length,
        keys = [...seen]
      try {
        return await work(tx)
      } catch (error) {
        state = before
        saved.splice(count)
        seen.clear()
        keys.forEach((key) => seen.add(key))
        throw error
      }
    },
  }
  const consumer = new ConsumeDecisionMonitorSamples({
    unitOfWork,
    capabilities: enterpriseCapabilities({ decisions: true }),
  })
  return {
    consumer,
    saved,
    tx,
    set: (value: DecisionFollowupSample) => {
      currentSample = value
    },
    state: () => state,
    setState: (value: DecisionMonitorSavedState) => {
      state = value
    },
    deny: (code: string | null) => {
      processingError = code
    },
    fail: () => {
      failure = true
    },
    run: () =>
      consumer.consume(context, {
        scope,
        monitorId: monitor.id,
        comparisonId: currentSample.sourceComparisonId,
        metric: currentSample.metric,
      }),
  }
}
describe('실제 관측 pin을 소비하는 변화 신호 leaf', () => {
  it('저장된 권리 중단은 정상 유지 시간을 리셋하고 이후 새 관측 24시간은 정상 해제합니다', async () => {
    const f = fixture()
    await f.run()
    f.set(sample(11, 1, '50'))
    await f.run()
    expect(f.state()?.occurrence.normalSince).toBe(at(1))
    f.tx.assessContinuity = async () => ({
      continuous: false,
      reasonCode: 'SOURCE_ELIGIBILITY_INTERRUPTED',
    })
    f.set(sample(12, 2, '50'))
    expect(await f.run()).toMatchObject({
      transition: 'undetermined',
      reasonCode: 'SOURCE_ELIGIBILITY_INTERRUPTED',
      occurrence: { normalSince: null },
    })
    expect(f.saved.at(-1)?.restrictionCode).toBe('SOURCE_ELIGIBILITY_INTERRUPTED')
    // 같은 경제 관측 재전송은 중단 구간의 새 정상 증거가 아닙니다.
    f.set({ ...sample(13, 3, '50'), economicSampleKey: sample(12, 2, '50').economicSampleKey })
    expect(await f.run()).toMatchObject({ status: 'replayed' })
    f.tx.assessContinuity = async () => ({ continuous: true, reasonCode: null })
    for (let hour = 3; hour <= 27; hour += 6) {
      f.set(sample(100 + hour, hour, '50'))
      await f.run()
    }
    expect(f.state()?.occurrence.status).toBe('cleared')
  })
  it('같은 경제 관측을 새 comparison에 다시 저장해도 묶음·알림을 늘리지 않습니다', async () => {
    const f = fixture()
    const first = await f.run()
    expect(first).toMatchObject({ status: 'captured', transition: 'create', notify: true })
    f.set({ ...sample(11), economicSampleKey: sample().economicSampleKey, generatedAt: at(48) })
    expect(await f.run()).toMatchObject({ status: 'replayed', notify: false })
    expect(f.saved).toHaveLength(1)
    expect(f.saved[0]!.monitor.targetRevisionId).toBe(monitor.targetRevisionId)
    expect(f.saved[0]!.occurrence.lastSample.observedAt).toBe(at(0))
  })
  it('실제 정상 관측 24시간과 재발 대기를 기존 reducer로 처리합니다', async () => {
    const f = fixture()
    await f.run()
    for (const [index, hour] of [1, 7, 13, 19, 25].entries()) {
      f.set(sample(40 + index, hour, '50'))
      await f.run()
    }
    expect(f.state()!.occurrence).toMatchObject({
      status: 'cleared',
      clearedAt: at(25),
      occurrence: 1,
    })
    f.set(sample(50, 26))
    expect(await f.run()).toMatchObject({ transition: 'suppressed', notify: false })
    f.set(sample(51, 49))
    expect(await f.run()).toMatchObject({ transition: 'create', notify: true })
    expect(f.state()!.occurrence.occurrence).toBe(2)
  })
  it('계산 불가·cohort 불일치와 긴 관측 간격은 정상 유지 시간을 끊습니다', async () => {
    const f = fixture()
    await f.run()
    f.set(sample(60, 1, '50'))
    await f.run()
    f.set(sample(61, 3, null))
    expect(await f.run()).toMatchObject({ transition: 'undetermined', notify: false })
    expect(f.state()!.occurrence.normalSince).toBeNull()
    f.set({ ...sample(62, 4, '50'), cohort: { ...sample().cohort, cohortId: 'other-cohort' } })
    await f.run()
    expect(f.state()!.occurrence.normalSince).toBeNull()
    f.set(sample(63, 5, '50'))
    await f.run()
    f.set(sample(64, 12, '50'))
    await f.run()
    expect(f.state()!.occurrence.normalSince).toBe(at(12))
    expect(f.state()!.occurrence.status).toBe('active')
    f.set({ ...sample(65, 13, '50'), unit: 'USD' })
    await f.run()
    expect(f.state()!.occurrence.normalSince).toBeNull()
  })
  it('보류 중 경미 변화는 억제하고 명시 중대 조건만 재개합니다', async () => {
    const f = fixture()
    await f.run()
    f.setState({
      ...f.state()!,
      occurrence: { ...f.state()!.occurrence, status: 'deferred', deferUntil: at(8) },
    })
    f.set(sample(70, 1))
    expect(await f.run()).toMatchObject({ transition: 'suppressed', notify: false })
    f.set(sample(71, 2, '200'))
    expect(await f.run()).toMatchObject({ transition: 'resume', notify: true })
    expect(f.state()!.occurrence.status).toBe('active')
  })
  it('관측 시각 누락·부분 자료·오래된 관측을 새 정상으로 승격하지 않습니다', async () => {
    const f = fixture()
    f.set({ ...sample(), observedAt: null })
    expect(await f.run()).toMatchObject({ status: 'undetermined', notify: false })
    expect(f.saved).toHaveLength(0)
    f.set(sample(80, 10))
    await f.run()
    f.set({ ...sample(81, 11, null), reasonCodes: ['PARTIAL_SCOPE'] })
    await f.run()
    expect(f.state()!.occurrence.normalSince).toBeNull()
    f.set(sample(82, 2, '50'))
    expect(await f.run()).toMatchObject({ status: 'ignored', notify: false })
    expect(f.state()!.occurrence.lastSample.observedAt).toBe(at(11))
  })
  it('scope·metric·현재 process 권리·retention 검증 실패는 저장하지 않습니다', async () => {
    const f = fixture()
    f.set({ ...sample(), organizationId: uid(999) })
    await expect(f.run()).rejects.toMatchObject({ code: 'NOT_FOUND' })
    f.set({ ...sample(), metric: 'wrong_metric' })
    await expect(f.run()).rejects.toMatchObject({ code: 'NOT_FOUND' })
    f.set(sample())
    f.deny('EVIDENCE_ACCESS_REVOKED')
    await expect(f.run()).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    f.deny('VALIDATION_BLOCKED')
    await expect(f.run()).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(f.saved).toHaveLength(0)
  })
  it('감사 실패는 packet·발생 상태·경제 sample receipt를 함께 rollback합니다', async () => {
    const f = fixture()
    f.fail()
    await expect(f.run()).rejects.toThrow('audit rejected')
    expect(f.saved).toHaveLength(0)
    expect(f.state()).toBeNull()
  })
  it('sample을 읽은 뒤 process 권리가 회수되어도 저장하지 않습니다', async () => {
    const f = fixture(),
      read = f.tx.readSample
    f.tx.readSample = async (...args) => {
      const value = await read(...args)
      f.deny('EVIDENCE_ACCESS_REVOKED')
      return value
    }
    await expect(f.run()).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(f.saved).toHaveLength(0)
  })
  it('CAS 충돌은 기존 발생과 sample receipt를 덮어쓰지 않습니다', async () => {
    const f = fixture()
    await f.run()
    const before = structuredClone(f.state())
    f.set(sample(99, 2))
    f.tx.append = async (capture) => {
      expect(capture.expectedRevisionId).toBe(before!.revisionId)
      expect(capture.expectedGeneration).toBe(before!.generation)
      throw new PlatformError('REVISION_CONFLICT')
    }
    await expect(f.run()).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect(f.saved).toHaveLength(1)
    expect(f.state()).toEqual(before)
  })
  it('customer 모드의 합성 의존은 보존하고 actual 표시는 거절합니다', async () => {
    const f = fixture(),
      customerScope = { ...scope, dataMode: 'customer' as const }
    f.tx.readMonitor = async () => ({ ...monitor, ...customerScope })
    f.set({ ...sample(), ...customerScope })
    expect(
      await f.consumer.consume(context, {
        scope: customerScope,
        monitorId: monitor.id,
        comparisonId: sample().sourceComparisonId,
        metric: sample().metric,
      }),
    ).toMatchObject({ status: 'captured' })
    expect(f.saved[0]!.sample.syntheticDependency).toBe(true)
    const denied = fixture()
    denied.set({ ...sample(), syntheticDependency: false })
    await expect(denied.run()).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(denied.saved).toHaveLength(0)
  })
  it('writer를 끄면 transaction과 sample 조회도 시작하지 않습니다', async () => {
    const consumer = new ConsumeDecisionMonitorSamples({
      capabilities: enterpriseCapabilities(),
      unitOfWork: {
        writeSnapshot: async () => {
          throw new Error('transaction must not start')
        },
      },
    })
    await expect(
      consumer.consume(context, {
        scope,
        monitorId: monitor.id,
        comparisonId: sample().sourceComparisonId,
        metric: sample().metric,
      }),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
})
