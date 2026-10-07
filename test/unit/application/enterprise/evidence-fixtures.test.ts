import { describe, expect, it } from 'vitest'
import {
  enterpriseEvidenceDemoFixture,
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
} from '@/application/enterprise/evidence-demo-fixtures'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import { evidenceId } from '../../../support/enterprise-evidence'
describe('합성 사례와 고객 입력서의 구분', () => {
  it('4개 시연의 업무 범위와 원천 사건을 구분한다', () => {
    const fixtures = ENTERPRISE_EVIDENCE_FIXTURE_IDS.map(enterpriseEvidenceDemoFixture)
    expect(new Set(fixtures.map((f) => f.scopeId)).size).toBe(4)
    expect(new Set(fixtures.map((f) => f.eventNamespace)).size).toBe(4)
    expect(fixtures.every((f) => f.provenance.syntheticDependency)).toBe(true)
    expect(fixtures.find((f) => f.id === 'PF-Q4')?.period.end).not.toEqual(
      fixtures.find((f) => f.id === 'OPS-MONTH')?.period.end,
    )
  })
  it('고객 입력서에는 새 식별자·필요자료만 남고 합성 금액·관측을 복사하지 않는다', () => {
    let id = 4200
    const useCase = new CreateEnterpriseCustomerReview({ next: () => evidenceId(id++) })
    const fixture = enterpriseEvidenceDemoFixture('B-CASH'),
      before = JSON.stringify(fixture)
    const draft = useCase.prepare('B-CASH', [
      { kind: 'gpu_price', revisionId: 'gpu-prices-2026-10', entryId: 'aws-h100-on-demand' },
    ])
    expect(draft.id).not.toBe(draft.revisionId)
    expect(draft.internalValues).toEqual({})
    expect(draft.observations).toEqual([])
    expect(draft.requirements[0]?.status).toBe('missing')
    expect(draft.derivedFrom.relationship).toBe('audit_only')
    expect(draft.publicReferences).toHaveLength(1)
    expect(JSON.stringify(fixture)).toBe(before)
    expect(() => useCase.execute()).toThrow()
  })
  it('같은 fixture 조회는 독립된 자료를 반환하여 다른 예시 편집에 영향을 받지 않는다', () => {
    const first = enterpriseEvidenceDemoFixture('OPS-MONTH')
    ;(first.inputs as Record<string, string>).uniqueItems = '0'
    expect(enterpriseEvidenceDemoFixture('OPS-MONTH').inputs.uniqueItems).toBe('20000')
  })
})
