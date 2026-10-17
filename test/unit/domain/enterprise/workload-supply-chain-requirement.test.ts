import { describe, expect, it } from 'vitest'
import {
  assertWorkloadRequirementRevision,
  assessWorkloadCandidate,
  type WorkloadRequirementRevision,
  type WorkloadSupplyChainRequirement,
} from '@/domain/enterprise/workload-requirement'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const metadata = {
  organizationId: uid(1),
  dataMode: 'demo' as const,
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: '2026-10-13T00:00:00Z',
  createdBy: uid(2),
}
const period = {
  start: '2026-10-01T00:00:00Z',
  end: '2026-11-01T00:00:00Z',
  timeZone: 'Asia/Seoul',
}
const definition: OutcomeDefinitionRevision = {
  ...metadata,
  id: uid(3),
  entityId: uid(4),
  serviceId: uid(5),
  status: 'complete',
  outcomeKind: 'joint_quality_slo',
  outcomeUnit: 'resolved_ticket',
  unit: 'item',
  period,
  populationId: 'cohort-1',
  deduplicationRule: 'outcome_id',
  completionRule: '최종 완료',
  qualityRule: '업무 품질',
  sloRule: 'E2E 한도',
  maxAttempts: 2,
  reworkDeadline: period.end,
  humanReviewPolicy: '검수 포함',
  failurePolicy: '실패 제외',
}
const requirement: WorkloadRequirementRevision = {
  ...metadata,
  id: uid(6),
  entityId: uid(7),
  serviceId: uid(5),
  definitionRevisionId: uid(3),
  status: 'complete',
  period,
  populationId: 'cohort-1',
  unit: 'item',
  minimumQualityScore: '0.9',
  maximumE2eMs: '1000',
  maximumAttempts: 2,
}
export const supplyChain: WorkloadSupplyChainRequirement = {
  format: 'workload-supply-chain-requirement',
  version: 1,
  languages: ['ko'],
  capabilities: ['tool_calling'],
  minimumContextTokens: 16000,
  policy: {
    processingRegions: ['KR'],
    storageRegions: ['KR'],
    maximumRetentionDays: 30,
    allowsTraining: false,
    requiresTenantIsolation: true,
    allowedLicenses: ['commercial'],
  },
}

describe('기존 업무 요구의 공급 조건', () => {
  it('구형 요구에 새 기본값을 주입하지 않고 기존 정의 검사를 유지합니다', () => {
    expect(() => assertWorkloadRequirementRevision(requirement, definition)).not.toThrow()
    expect(requirement).not.toHaveProperty('supplyChain')
    expect(() =>
      assertWorkloadRequirementRevision({ ...requirement, supplyChain }, definition),
    ).not.toThrow()
    expect(() =>
      assertWorkloadRequirementRevision(
        { ...requirement, supplyChain, populationId: 'other' },
        definition,
      ),
    ).toThrow()
  })
  it('중복·과도한 목록·잘못된 버전과 문맥·보존 한도를 거부합니다', () => {
    const invalid = [
      { ...supplyChain, languages: ['ko', 'ko'] },
      { ...supplyChain, capabilities: Array.from({ length: 33 }, (_, n) => `c${n}`) },
      { ...supplyChain, minimumContextTokens: 0 },
      { ...supplyChain, version: 2 },
      { ...supplyChain, policy: { ...supplyChain.policy, maximumRetentionDays: -1 } },
    ]
    for (const value of invalid)
      expect(() =>
        assertWorkloadRequirementRevision(
          { ...requirement, supplyChain: value as WorkloadSupplyChainRequirement },
          definition,
        ),
      ).toThrow()
  })
  it('저가와 무관하게 SLO 실패는 제외하고 정책 미확인은 확인 대기로 남깁니다', () => {
    expect(
      assessWorkloadCandidate([
        { condition: 'quality', state: 'pass', basis: 'synthetic', reason: '등록 합성 결과' },
        { condition: 'slo', state: 'fail', basis: 'synthetic', reason: '한도 초과' },
        {
          condition: 'policy',
          state: 'unknown',
          basis: 'documented',
          reason: 'tenant 처리 위치 미확인',
        },
      ]),
    ).toMatchObject({ status: 'excluded', executionEligible: false })
    expect(
      assessWorkloadCandidate([
        { condition: 'slo', state: 'pass', basis: 'synthetic', reason: '등록 결과' },
        { condition: 'policy', state: 'unknown', basis: 'documented', reason: '저장만 KR' },
      ]),
    ).toMatchObject({ status: 'pending_validation', executionEligible: false })
  })
  it('확인 결과와 근거 성격을 보존하며 빈 검사는 적격으로 만들지 않습니다', () => {
    const checks = [
      {
        condition: 'capability',
        state: 'pass',
        basis: 'documented',
        reason: '도구 호출 지원 문서',
      },
      { condition: 'quality', state: 'pass', basis: 'synthetic', reason: '등록 결과' },
      { condition: 'slo', state: 'pass', basis: 'synthetic', reason: '등록 결과' },
      { condition: 'policy', state: 'pass', basis: 'synthetic', reason: '합성 tenant 정책' },
    ] as const
    expect(assessWorkloadCandidate(checks)).toMatchObject({
      status: 'eligible',
      executionEligible: true,
      checks,
    })
    expect(assessWorkloadCandidate([])).toMatchObject({
      status: 'pending_validation',
      executionEligible: false,
    })
    expect(assessWorkloadCandidate(checks.slice(0, 1))).toMatchObject({
      status: 'pending_validation',
      executionEligible: false,
    })
  })
})
