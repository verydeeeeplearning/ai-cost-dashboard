import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import {
  assertCustomerReviewMaterialReference,
  assertCustomerReviewMaterialHead,
  assertResolvedCustomerReviewMaterial,
  assertCustomerReviewMaterialRevision,
  assertCustomerReviewEvaluationLink,
  assertCustomerReviewEvaluationRun,
  CUSTOMER_REVIEW_FIELD_PROOFS,
  type ResolvedCustomerReviewMaterial,
  type CustomerReviewMaterialRevision,
  type CustomerReviewEvaluationRun,
  type CustomerReviewEvaluationLink,
  type CustomerReviewMaterialHead,
  type CustomerReviewMaterialReference,
} from '@/domain/enterprise/customer-review-materials'
import { customerReviewMaterialsFixture } from '../../../support/customer-review-materials'
const cast = <T>(value: unknown): T => value as T
describe('J08 고객 자료 manifest의 엄격한 계약', () => {
  it.each([
    { revisionId: null, generation: 1 },
    { revisionId: randomUUID(), generation: 0 },
    { revisionId: null, generation: -1 },
    { revisionId: null, generation: 0.5 },
    { revisionId: 'head', generation: 1 },
    { revisionId: null, generation: 0, extra: true },
  ])('잘못된 head %j를 거부한다', (value) =>
    expect(() =>
      assertCustomerReviewMaterialHead(cast<CustomerReviewMaterialHead>(value)),
    ).toThrow(),
  )
  it.each([
    { kind: 'raw', revisionId: randomUUID(), payloadHash: 'a'.repeat(64) },
    { kind: 'measurement_dataset', revisionId: 'DEMO-OPS-MONTH-r1', payloadHash: 'a'.repeat(64) },
    { kind: 'measurement_dataset', revisionId: randomUUID(), payloadHash: 'A'.repeat(64) },
    {
      kind: 'measurement_dataset',
      revisionId: randomUUID(),
      payloadHash: 'a'.repeat(64),
      syntheticDependency: false,
    },
    {
      kind: 'measurement_dataset',
      revisionId: randomUUID(),
      payloadHash: 'a'.repeat(64),
      values: { acceptedOutcomes: '500' },
    },
  ])('고정 자료에 숫자·상태·mode 선언을 추가할 수 없다 %j', (value) =>
    expect(() =>
      assertCustomerReviewMaterialReference(cast<CustomerReviewMaterialReference>(value)),
    ).toThrow(),
  )
  it('모든 지원 종류의 고정 참조는 UUID/hash로만 구성한다', () => {
    for (const kind of [
      'tca_ledger',
      'measurement_dataset',
      'commercial_contract',
      'revenue_dataset',
    ] as const)
      expect(() =>
        assertCustomerReviewMaterialReference({
          kind,
          revisionId: randomUUID(),
          payloadHash: 'a'.repeat(64),
        }),
      ).not.toThrow()
  })
  it.each([
    ['원천 없는 자료', (m: ResolvedCustomerReviewMaterial) => ({ ...m, fixedSources: [] })],
    [
      '중복 계보',
      (m: ResolvedCustomerReviewMaterial) => ({ ...m, lineage: [...m.lineage, ...m.lineage] }),
    ],
    [
      '계보 없는 field',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        providedFields: [{ ...m.providedFields[0]!, lineageRevisionIds: [] }],
      }),
    ],
    [
      '원천 mode 혼합',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        fixedSources: [
          {
            ...m.fixedSources[0]!,
            reference: { ...m.fixedSources[0]!.reference, dataMode: 'demo' },
          },
        ],
      }),
    ],
    [
      '권리 ID 없음',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        fixedSources: [{ ...m.fixedSources[0]!, rightsRevisionId: 'head' }],
      }),
    ],
    [
      '합성 라벨 제거',
      (m: ResolvedCustomerReviewMaterial) => ({ ...m, syntheticDependency: false }),
    ],
    [
      '중복 field',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        providedFields: [...m.providedFields, ...m.providedFields],
      }),
    ],
    [
      '다른 typed 종류',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        reference: { ...m.reference, kind: 'commercial_contract' },
      }),
    ],
    [
      '미지원 requirement 이름',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        providedFields: [{ ...m.providedFields[0]!, field: 'investmentLimit' }],
      }),
    ],
    [
      '빈 공급을 완료로 선언',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        providedFields: [],
        unavailableReason: null,
      }),
    ],
  ] as const)('%s를 거부한다', async (_name, mutate) => {
    const f = await customerReviewMaterialsFixture(),
      m = f.material(['qualityPopulation'])
    expect(() =>
      assertResolvedCustomerReviewMaterial(cast<ResolvedCustomerReviewMaterial>(mutate(m))),
    ).toThrow()
  })
  it('입력 요구 이름만으로 다른 typed 의미를 충족시킬 수 없다', async () => {
    const f = await customerReviewMaterialsFixture(),
      m = f.material(['qualityPopulation'])
    expect(() =>
      assertResolvedCustomerReviewMaterial({
        ...m,
        providedFields: [
          {
            ...m.providedFields[0]!,
            semantic: CUSTOMER_REVIEW_FIELD_PROOFS.acceptedOutcomes.semantic,
          },
        ],
      }),
    ).toThrow()
  })
  it.each([
    ['missing 삭제', (m: CustomerReviewMaterialRevision) => ({ ...m, missingFields: [] })],
    [
      '합성 의존 삭제',
      (m: CustomerReviewMaterialRevision) => ({ ...m, syntheticDependency: false }),
    ],
    ['확보 라벨 변경', (m: CustomerReviewMaterialRevision) => ({ ...m, completeness: 'complete' })],
    ['승인 승격', (m: CustomerReviewMaterialRevision) => ({ ...m, approvalState: 'approved' })],
    [
      '실제 고객 연결',
      (m: CustomerReviewMaterialRevision) => ({ ...m, customerConnection: 'connected' }),
    ],
    ['초기 ID 재사용', (m: CustomerReviewMaterialRevision) => ({ ...m, id: m.reviewId })],
    [
      '초기 revision 재사용',
      (m: CustomerReviewMaterialRevision) => ({ ...m, id: m.reviewRevisionId }),
    ],
    [
      '감사 참조 data 소비',
      (m: CustomerReviewMaterialRevision) => ({
        ...m,
        derivedFrom: { ...m.derivedFrom, relationship: 'input' },
      }),
    ],
    [
      '정규화 값 추가',
      (m: CustomerReviewMaterialRevision) => ({
        ...m,
        internalValues: { acceptedOutcomes: '500' },
      }),
    ],
    [
      '제출 라벨 위조',
      (m: CustomerReviewMaterialRevision) => ({ ...m, submittedRequirementKeys: ['quality'] }),
    ],
  ] as const)('manifest의 %s를 거부한다', async (_name, mutate) => {
    const f = await customerReviewMaterialsFixture(),
      m = await f.revise.execute(f.context, f.revisionInput())
    expect(() =>
      assertCustomerReviewMaterialRevision(cast<CustomerReviewMaterialRevision>(mutate(m))),
    ).toThrow()
  })
  it('자료가 없는 평가는 unknown이며 nextInput이 누락 필드와 일치한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      m = await f.revise.execute(f.context, f.revisionInput())
    const link = await f.evaluate.execute(f.context, f.evaluationInput('economic'))
    expect(link.run.resultState).toBe('unknown')
    expect(link.run.nextInput).toEqual(m.missingFields)
    expect(() => assertCustomerReviewEvaluationRun(link.run, m)).not.toThrow()
    expect(link).not.toHaveProperty('cost')
    expect(link).not.toHaveProperty('roi')
  })
  it('완전한 관측 입력도 별도 customer_input이며 실적 승인으로 승격하지 않는다', async () => {
    const f = await customerReviewMaterialsFixture()
    const m = await f.revise.execute(
      f.context,
      f.revisionInput([
        f.material(['qualityPopulation'], 'measurement_dataset', false),
        f.material(['acceptedOutcomes'], 'measurement_dataset', false),
        f.material(['reviewMinutes'], 'measurement_dataset', false),
      ]),
    )
    const link = await f.evaluate.execute(f.context, f.evaluationInput())
    expect(m.syntheticDependency).toBe(false)
    expect(link.resultLabel).toBe('customer_input')
    expect(link.approvalState).toBe('not_approved')
    expect(link.customerConnection).toBe('CUSTOMER-01~05')
  })
  it.each([
    ['엔진 종류 불일치', (r: CustomerReviewEvaluationRun) => ({ ...r, version: 1 })],
    ['입력 hash 없음', (r: CustomerReviewEvaluationRun) => ({ ...r, inputHash: '' })],
    [
      '합성 의존 필드 삭제',
      (r: CustomerReviewEvaluationRun) => ({ ...r, remainingSyntheticDependencies: [] }),
    ],
    ['0 비용 삽입', (r: CustomerReviewEvaluationRun) => ({ ...r, cost: '0' })],
  ] as const)('평가 receipt의 %s를 거부한다', async (_name, mutate) => {
    const f = await customerReviewMaterialsFixture(),
      m = await f.revise.execute(f.context, f.revisionInput())
    const link = await f.evaluate.execute(f.context, f.evaluationInput())
    expect(() =>
      assertCustomerReviewEvaluationRun(cast<CustomerReviewEvaluationRun>(mutate(link.run)), m),
    ).toThrow()
  })
  it('link의 과거 자료 ID·hash와 결과 라벨을 대사한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      m = await f.revise.execute(f.context, f.revisionInput())
    const link = await f.evaluate.execute(f.context, f.evaluationInput())
    expect(() => assertCustomerReviewEvaluationLink(link, m)).not.toThrow()
    for (const extra of [
      { materialManifestHash: 'b'.repeat(64) },
      { resultLabel: 'customer_input' },
      { reviewRevisionId: randomUUID() },
      { id: link.run.runId },
    ])
      expect(() =>
        assertCustomerReviewEvaluationLink(
          cast<CustomerReviewEvaluationLink>({ ...link, ...extra }),
          m,
        ),
      ).toThrow()
  })
})
