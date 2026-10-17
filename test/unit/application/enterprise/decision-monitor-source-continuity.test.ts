import { expect, it } from 'vitest'
import { assessDecisionMonitorSourceContinuity } from '@/application/enterprise/use-cases/assess-decision-monitor-source-continuity'
import type { ObservationReadPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { DecisionFollowupSample } from '@/application/enterprise/dtos/decision-followup-sample'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  at = (h: number) => new Date(Date.UTC(2026, 9, 1, h)).toISOString()
const scope = { organizationId: uid(1), dataMode: 'demo' as const },
  source = uid(2),
  hash = 'a'.repeat(64)
function rights(
  n: number,
  h: number,
  parent: string | null,
  allowed = true,
): EnterpriseSourceRightsRevision {
  return {
    id: uid(n),
    entityId: uid(3),
    revisionNo: n - 9,
    parentRevisionId: parent,
    schemaVersion: 1,
    payloadHash: hash,
    createdAt: at(h),
    createdBy: uid(4),
    sourceKind: 'synthetic_fixture',
    sourceRevisionId: source,
    checkedAt: at(h),
    evidenceLocation: 'document:policy',
    permissions: {
      read: 'allowed',
      store: 'allowed',
      process: allowed ? 'allowed' : 'denied',
      internal_report: 'allowed',
      external_report: 'denied',
      redistribute: 'denied',
    },
    validFrom: null,
    validUntil: null,
    attribution: null,
    restrictions: [],
  }
}
function fixture(records: EnterpriseSourceRightsRevision[], stateHour = 0) {
  const sample = {
    sourceComparisonId: uid(5),
    sourceComparisonHash: hash,
    observedAt: at(30),
  } as DecisionFollowupSample
  const tx = {
    followupComparisons: {
      comparisons: {
        getById: async () => ({
          payloadHash: hash,
          selection: { applicationCoverageRevisionId: uid(6) },
        }),
      },
    },
    applicationCoverages: {
      coverages: { getById: async () => ({ rightsSourceRevisionId: source }) },
    },
    evidence: {
      getSourceControl: async () => ({
        currentRightsRevisionId: records.at(-1)?.id ?? null,
        currentStateRevisionId: uid(7),
      }),
      getRightsRevision: async (_c: unknown, id: string) =>
        records.find((v) => v.id === id) ?? null,
      getSourceState: async () => ({
        id: uid(7),
        sourceRevisionId: source,
        state: 'available',
        parentRevisionId: null,
        createdAt: at(stateHour),
      }),
    },
  } as unknown as ObservationReadPorts
  return { tx, sample }
}
it('실제 권리 회수·복원 chain은 정상 유지 시간의 중단입니다', async () => {
  const f = fixture([rights(10, 0, null), rights(11, 2, uid(10), false), rights(12, 3, uid(11))])
  expect(await assessDecisionMonitorSourceContinuity(f.tx, scope, f.sample, at(1))).toEqual({
    continuous: false,
    reasonCode: 'SOURCE_ELIGIBILITY_INTERRUPTED',
  })
  expect(await assessDecisionMonitorSourceContinuity(f.tx, scope, f.sample, at(4))).toEqual({
    continuous: true,
    reasonCode: null,
  })
})
it('확인 이전 권리·상태 구간은 생성 시각으로 보완하지 않습니다', async () => {
  const f = fixture([rights(10, 3, null)], 3)
  expect(await assessDecisionMonitorSourceContinuity(f.tx, scope, f.sample, at(1))).toEqual({
    continuous: false,
    reasonCode: 'SOURCE_CONTINUITY_UNVERIFIED',
  })
})
it('현재 허용만으로 과거 권리 만료 구간을 건너뛰지 않습니다', async () => {
  const first = { ...rights(10, 0, null), validUntil: at(2) },
    f = fixture([first, rights(11, 3, uid(10))])
  expect(await assessDecisionMonitorSourceContinuity(f.tx, scope, f.sample, at(1))).toEqual({
    continuous: false,
    reasonCode: 'SOURCE_ELIGIBILITY_INTERRUPTED',
  })
})
it('누락된 고정 권리 개정은 무결성 오류로 거부합니다', async () => {
  const f = fixture([rights(11, 3, uid(10))])
  await expect(
    assessDecisionMonitorSourceContinuity(f.tx, scope, f.sample, at(4)),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})
