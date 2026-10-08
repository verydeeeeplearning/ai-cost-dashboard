import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  assertEnterpriseCustomerReview,
  assertCustomerReviewScope,
  copyCustomerReviewPublicReferences,
  type EnterpriseCustomerReview,
} from '@/domain/enterprise/customer-review'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

function empty(): EnterpriseCustomerReview {
  return {
    id: randomUUID(),
    revisionId: randomUUID(),
    organizationId: ORG_ID,
    dataMode: 'customer',
    status: 'connection_deferred',
    customerConnection: 'CUSTOMER-01~03',
    derivedFrom: { fixtureRevisionId: 'DEMO-OPS-MONTH-r1', relationship: 'audit_only' },
    internalValues: {},
    observations: [],
    publicReferences: [],
    requirements: [
      {
        key: 'quality',
        question: '고객 품질 모집단이 확인됐나요?',
        ownerRole: '업무 책임자',
        missingReason: '미입수',
        requiredFields: ['population', 'reviewMinutes'],
        disposition: 'required',
        fixed: null,
        status: 'missing',
      },
    ],
    syntheticDependency: false,
    schemaVersion: 1,
    revisionNo: 1,
    parentRevisionId: null,
    createdAt: '2026-10-08T00:00:00Z',
    createdBy: USER_ID,
    payloadHash: 'a'.repeat(64),
    resultState: 'not_evaluated',
  }
}
describe('J08 빈 고객 입력서의 domain 경계', () => {
  it('빈 입력서는 숫자 0이나 확인된 고객 성과로 표시하지 않는다', () => {
    const review = empty()
    expect(() => assertEnterpriseCustomerReview(review)).not.toThrow()
    expect(review.observations).toEqual([])
    expect(review.internalValues).toEqual({})
    expect(review.resultState).toBe('not_evaluated')
  })
  it.each([
    ['dataMode', 'demo'],
    ['status', 'confirmed'],
    ['syntheticDependency', true],
    ['observations', [{ accepted: '20000' }]],
    ['internalValues', { price: '30000' }],
    ['permissions', ['enterprise.read']],
    ['resultState', 'actual_customer_effect'],
    ['revisionNo', 2],
    ['schemaVersion', 2],
    ['parentRevisionId', randomUUID()],
  ] as const)('%s 라벨/필드 변경으로 고객 실적으로 승격할 수 없다', (key, value) => {
    expect(() =>
      assertEnterpriseCustomerReview({ ...empty(), [key]: value } as EnterpriseCustomerReview),
    ).toThrow()
  })
  it('ID 재사용과 감사 참조의 접근 권한 승격을 거부한다', () => {
    const review = empty()
    expect(() => assertEnterpriseCustomerReview({ ...review, revisionId: review.id })).toThrow()
    expect(() =>
      assertEnterpriseCustomerReview({
        ...review,
        derivedFrom: { ...review.derivedFrom, relationship: 'read_access' as 'audit_only' },
      }),
    ).toThrow()
  })
  it('미입수 필드를 일부만 라벨 변경해도 고정/확정 관측으로 채택하지 않는다', () => {
    const review = empty()
    const needs = review.requirements.map((need) => ({
      ...need,
      status: 'available' as 'missing',
      fixed: {
        scope: 'organization',
        dataMode: 'demo',
        revisionId: randomUUID(),
      } as unknown as null,
    }))
    expect(() => assertEnterpriseCustomerReview({ ...review, requirements: needs })).toThrow()
  })
  it('customer scope에 역할·권한 또는 임의 확장 필드를 운반하지 않는다', () => {
    expect(() =>
      assertCustomerReviewScope({
        organizationId: ORG_ID,
        dataMode: 'customer',
        roles: ['admin'],
      } as never),
    ).toThrow()
  })
  it.each(['latest', 'CURRENT', 'head', 'demo:OPS-MONTH', 'organization:bill', '', 'with space'])(
    '%s는 고정 공개 개정 pointer가 아니다',
    (revisionId) => {
      expect(() =>
        copyCustomerReviewPublicReferences([
          { kind: 'gpu_price', revisionId, entryId: 'aws-h100-on-demand' },
        ]),
      ).toThrow()
    },
  )
  it('3종 고정 공개 pointer는 값·권리를 복제하지 않고 독립된 배열로 반환한다', () => {
    const pointers = [
      { kind: 'gpu_price', revisionId: 'gpu-prices-2026-10', entryId: 'aws-h100-on-demand' },
      { kind: 'benchmark', revisionId: 'inferencex-2026-09-29', curveId: 'h100-dsv4' },
      { kind: 'exchange_rate', revisionId: '2026-06-workbook', currency: 'USD' },
    ]
    const copied = copyCustomerReviewPublicReferences(pointers)
    expect(copied).toEqual(pointers)
    expect(copied).not.toBe(pointers)
    pointers[0]!.revisionId = 'gpu-prices-other'
    expect(copied[0]!.revisionId).toBe('gpu-prices-2026-10')
  })
  it.each([
    { kind: 'gpu_price', revisionId: 'v1', entryId: 'h100', values: { price: 1 } },
    { kind: 'benchmark', revisionId: 'v1', curveId: 'curve', rights: 'allowed' },
    { kind: 'exchange_rate', revisionId: 'v1', currency: 'usd' },
    { kind: 'organization_invoice', revisionId: 'v1', entryId: 'demo-invoice' },
    { kind: 'gpu_price', revisionId: 'v1', entryId: 'h100', dataMode: 'demo' },
  ])('공개 pointer의 값·권리·내부 mode 혼합은 거부한다: $kind', (reference) => {
    expect(() => copyCustomerReviewPublicReferences([reference])).toThrow()
  })
  it('중복·과도한 pointer 배열을 버리지 않고 명시 거부한다', () => {
    const reference = { kind: 'gpu_price', revisionId: 'v1', entryId: 'h100' }
    expect(() => copyCustomerReviewPublicReferences([reference, reference])).toThrow()
    expect(() =>
      copyCustomerReviewPublicReferences(
        Array.from({ length: 65 }, (_, i) => ({ ...reference, entryId: 'gpu-' + i })),
      ),
    ).toThrow()
  })
})
