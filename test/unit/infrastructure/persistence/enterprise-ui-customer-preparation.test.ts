import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import { enterpriseEvidenceDemoFixture } from '@/application/enterprise/evidence-demo-fixtures'
import {
  BrowserCustomerReviewPreparationRepository,
  CUSTOMER_PREPARATION_STORAGE_KEY,
  type CustomerReviewPreparationRecord,
} from '@/infrastructure/persistence/browser-customer-review-preparation-repository'
const setup = () => {
  const data = new Map<string, string>()
  const repository = new BrowserCustomerReviewPreparationRepository({
    storage: () => ({
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        data.set(key, value)
      },
      removeItem: (key) => {
        data.delete(key)
      },
    }),
    lock: { run: async (_key, work) => work() },
  })
  return { repository, data }
}
const record = (id: string): CustomerReviewPreparationRecord => {
  return {
    id: randomUUID(),
    preparation: new CreateEnterpriseCustomerReview({ next: randomUUID }).prepare('OPS-MONTH'),
    mockInputs: [],
    syntheticDependency: false,
    execution: 'browser_preparation_only',
    commandKey: `key-${id}`,
  }
}
describe('고객 검토 준비서의 브라우저 합성 저장 경계', () => {
  it('새 ID/빈 내부값/감사 계보를 저장하고 일부 mock만 별도로 붙이며 원래 합성 입력은 불변', async () => {
    const { repository } = setup()
    const original = enterpriseEvidenceDemoFixture('OPS-MONTH')
    const first = record('first')
    const state = await repository.append(0, first)
    const second = {
      ...record('second'),
      preparation: first.preparation,
      mockInputs: [
        {
          field: 'acceptedOutcomes',
          value: '12000',
          sourceKind: 'synthetic_fixture' as const,
          status: 'mock_draft' as const,
        },
      ],
      syntheticDependency: true,
    }
    const changed = await repository.append(state.generation, second)
    expect(changed.generation).toBe(2)
    expect(changed.records[0]).toEqual(first)
    expect(changed.records[1]!.preparation.internalValues).toEqual({})
    expect(changed.records[1]!.preparation.observations).toEqual([])
    expect(changed.records[1]!.syntheticDependency).toBe(true)
    expect(enterpriseEvidenceDemoFixture('OPS-MONTH')).toEqual(original)
    expect(await repository.read()).toEqual(changed)
  })
  it('같은 명령 반복은 한 기록만 만들고 다른 명령 stale CAS는 거부한다', async () => {
    const { repository } = setup()
    const first = record('first')
    const saved = await repository.append(0, first)
    expect(await repository.append(0, first)).toEqual(saved)
    await expect(repository.append(0, record('other'))).rejects.toThrow(/충돌/)
    expect(await repository.read()).toEqual(saved)
  })
  it('합성 관측·내부값·라벨 변조·미검증 공개 참조·범위 밖 mock 필드를 저장하거나 복원하지 않는다', async () => {
    const { repository, data } = setup()
    const first = record('first')
    // 외부 JSON 부정입력은 runtime 경계를 통과시킨다. 정식 prepare DTO를 완화하지 않는다.
    const invalid: CustomerReviewPreparationRecord = JSON.parse(
      JSON.stringify({
        ...first,
        preparation: { ...first.preparation, internalValues: { acceptedOutcomes: '12000' } },
      }),
    )
    await expect(repository.append(0, invalid)).rejects.toThrow()
    data.set(
      CUSTOMER_PREPARATION_STORAGE_KEY,
      JSON.stringify({
        format: 'browser-customer-review-preparation',
        generation: 1,
        records: [invalid],
      }),
    )
    await expect(repository.read()).rejects.toThrow()
    const other = setup()
    await expect(
      other.repository.append(0, {
        ...first,
        preparation: {
          ...first.preparation,
          publicReferences: [{ kind: 'gpu_price', revisionId: 'unreviewed', entryId: 'gpu' }],
        },
      }),
    ).rejects.toThrow()
    await expect(
      other.repository.append(0, {
        ...first,
        mockInputs: [
          { field: 'salary', value: '100', sourceKind: 'synthetic_fixture', status: 'mock_draft' },
        ],
        syntheticDependency: true,
      }),
    ).rejects.toThrow()
  })
})
