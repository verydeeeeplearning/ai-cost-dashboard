import { describe, expect, it } from 'vitest'
import { assertDecisionApplicationCoverage } from '@/domain/enterprise/decision-application-coverage'

const id = '00000000-0000-4000-8000-000000000001'
const value = {
  id,
  organizationId: id,
  dataMode: 'demo' as const,
  serviceId: id,
  schemaVersion: 1 as const,
  policyVersion: 'decision-application-coverage/1' as const,
  caseId: id,
  decisionRecordId: id,
  executionPlanRevisionId: id,
  executionObservationRevisionId: id,
  populationId: 'population',
  cohortId: 'cohort',
  actualAppliedAt: '2026-10-16T00:00:00.000Z',
  appliedCount: '60',
  targetCount: '100',
  countUnit: 'configuration',
  sourceFactRevisionId: id,
  sourceFactPayloadHash: 'a'.repeat(64),
  producerEventKey: 'feed:execution:1',
  sourceId: id,
  rightsSourceRevisionId: id,
  sourceRecordKey: 'execution:1',
  sourceRevision: 'v1',
  syntheticDependency: true,
  payloadHash: 'b'.repeat(64),
  createdAt: '2026-10-17T00:00:00.000Z',
  createdBy: id,
}
describe('명시된 실행 적용 범위', () => {
  it('합성 feed의 명시된 적용 수와 원천 pin을 보존합니다', () => {
    expect(() => assertDecisionApplicationCoverage(value)).not.toThrow()
  })
  it('적용 수가 대상 수보다 크거나 단위가 없으면 거부합니다', () => {
    expect(() => assertDecisionApplicationCoverage({ ...value, appliedCount: '101' })).toThrow()
    expect(() => assertDecisionApplicationCoverage({ ...value, countUnit: '' })).toThrow()
  })
  it('시연 자료를 비합성으로 표시하거나 적용 이후 근거 시각을 뒤집으면 거부합니다', () => {
    expect(() =>
      assertDecisionApplicationCoverage({ ...value, syntheticDependency: false }),
    ).toThrow()
    expect(() =>
      assertDecisionApplicationCoverage({ ...value, createdAt: '2026-10-15T00:00:00.000Z' }),
    ).toThrow()
  })
})
