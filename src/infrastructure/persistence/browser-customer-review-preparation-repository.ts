import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import {
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
  enterpriseEvidenceDemoFixture,
} from '@/application/enterprise/evidence-demo-fixtures'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DemoBrowserStorage, DemoBrowserLock } from './browser-demo-review-repository'
export type CustomerReviewPreparation = ReturnType<CreateEnterpriseCustomerReview['prepare']>
export interface CustomerReviewMockInput {
  readonly field: string
  readonly value: string
  readonly sourceKind: 'synthetic_fixture'
  readonly status: 'mock_draft'
}
export interface CustomerReviewPreparationRecord {
  readonly id: string
  readonly preparation: CustomerReviewPreparation
  readonly mockInputs: readonly CustomerReviewMockInput[]
  readonly syntheticDependency: boolean
  readonly execution: 'browser_preparation_only'
  readonly commandKey: string
}
export interface CustomerReviewPreparationState {
  readonly format: 'browser-customer-review-preparation'
  readonly generation: number
  readonly records: readonly CustomerReviewPreparationRecord[]
}
export const CUSTOMER_PREPARATION_STORAGE_KEY =
  'ai-cost-dashboard:browser-customer-review-preparation:v1'
const invalid = () =>
  new Error('빈 검토 준비서의 합성 저장 경계가 맞지 않습니다. 원본을 보존하고 다시 준비합니다.')
function assertRecord(record: CustomerReviewPreparationRecord): void {
  if (
    !record ||
    typeof record.id !== 'string' ||
    !record.id.trim() ||
    typeof record.commandKey !== 'string' ||
    !record.commandKey.trim() ||
    record.execution !== 'browser_preparation_only' ||
    !record.preparation ||
    !Array.isArray(record.mockInputs)
  )
    throw invalid()
  const prepared = record.preparation
  const fixture = ENTERPRISE_EVIDENCE_FIXTURE_IDS.find(
    (id) =>
      enterpriseEvidenceDemoFixture(id).fixtureRevisionId ===
      prepared.derivedFrom?.fixtureRevisionId,
  )
  if (
    !fixture ||
    typeof prepared.id !== 'string' ||
    typeof prepared.revisionId !== 'string' ||
    !prepared.id.trim() ||
    !prepared.revisionId.trim() ||
    prepared.id === prepared.revisionId
  )
    throw invalid()
  let index = 0
  const expected = new CreateEnterpriseCustomerReview({
    next: () => (index++ === 0 ? prepared.id : prepared.revisionId),
  }).prepare(fixture)
  // 현재 prepare는 공개 참조의 현재 권리를 검증하지 않는다. 허용 증거 계약 전까지 공유 참조는 비워 둔다.
  if (canonicalJson(expected) !== canonicalJson(prepared)) throw invalid()
  const fields = new Set(prepared.requirements.flatMap((need) => need.requiredFields)),
    seen = new Set<string>()
  for (const input of record.mockInputs) {
    if (
      !input ||
      !fields.has(input.field) ||
      seen.has(input.field) ||
      typeof input.value !== 'string' ||
      !input.value.trim() ||
      input.value.length > 2000 ||
      input.sourceKind !== 'synthetic_fixture' ||
      input.status !== 'mock_draft'
    )
      throw invalid()
    seen.add(input.field)
  }
  if (record.syntheticDependency !== record.mockInputs.length > 0) throw invalid()
}
export class BrowserCustomerReviewPreparationRepository {
  private readonly storage: () => DemoBrowserStorage
  private readonly lock: DemoBrowserLock
  constructor(options: { storage?: () => DemoBrowserStorage; lock?: DemoBrowserLock } = {}) {
    this.storage = options.storage ?? (() => window.localStorage)
    this.lock = options.lock ?? { run: (name, work) => navigator.locks.request(name, work) }
  }
  async read(): Promise<CustomerReviewPreparationState> {
    const raw = this.storage().getItem(CUSTOMER_PREPARATION_STORAGE_KEY)
    if (raw === null)
      return { format: 'browser-customer-review-preparation', generation: 0, records: [] }
    try {
      const state = JSON.parse(raw) as CustomerReviewPreparationState
      if (
        state.format !== 'browser-customer-review-preparation' ||
        !Number.isSafeInteger(state.generation) ||
        !Array.isArray(state.records) ||
        state.generation !== state.records.length ||
        new Set(state.records.map((x) => x.id)).size !== state.records.length ||
        new Set(state.records.map((x) => x.commandKey)).size !== state.records.length
      )
        throw invalid()
      state.records.forEach(assertRecord)
      return structuredClone(state)
    } catch {
      throw invalid()
    }
  }
  async append(
    expectedGeneration: number,
    record: CustomerReviewPreparationRecord,
  ): Promise<CustomerReviewPreparationState> {
    assertRecord(record)
    return this.lock.run(CUSTOMER_PREPARATION_STORAGE_KEY, async () => {
      const current = await this.read(),
        repeated = current.records.find((x) => x.commandKey === record.commandKey)
      if (repeated) {
        if (canonicalJson(repeated) !== canonicalJson(record))
          throw new Error('같은 준비서 명령의 내용이 다릅니다.')
        return current
      }
      if (current.generation !== expectedGeneration)
        throw new Error('준비서 저장 충돌입니다. 현재 브라우저 기록을 다시 조회합니다.')
      const next: CustomerReviewPreparationState = {
        format: current.format,
        generation: current.generation + 1,
        records: [...current.records, structuredClone(record)],
      }
      this.storage().setItem(CUSTOMER_PREPARATION_STORAGE_KEY, JSON.stringify(next))
      return structuredClone(next)
    })
  }
}
