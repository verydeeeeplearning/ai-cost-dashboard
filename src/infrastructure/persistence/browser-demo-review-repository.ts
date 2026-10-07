import type { Hasher } from '@/application/ports/hasher'
import type {
  DemoReviewRepository,
  DemoReviewScope,
  DemoReviewState,
  DemoReviewDocument,
  DemoSelectionRecord,
  DemoEditorDraft,
} from '@/application/enterprise/ports/demo-review-repository'
import { DemoStoreError } from '@/application/enterprise/ports/demo-review-repository'
import {
  assertDemoReviewScope,
  emptyDemoReviewState,
  validateDemoReviewState,
} from '@/application/enterprise/demo-review'

export interface DemoBrowserStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}
export interface DemoBrowserLock {
  run<T>(name: string, work: () => Promise<T>): Promise<T>
}
export const DEMO_REVIEW_BROWSER_LIMITS = {
  maxSerializedCharacters: 1000000,
  maxReviews: 50,
  maxSelections: 100,
} as const
export class BrowserDemoHasher implements Hasher {
  async sha256Hex(text: string): Promise<string> {
    if (!globalThis.crypto?.subtle)
      throw new DemoStoreError(
        'STORAGE_UNAVAILABLE',
        '이 브라우저에서 시연 기록의 해시 기능을 사용할 수 없습니다.',
      )
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return [...new Uint8Array(bytes)].map((value) => value.toString(16).padStart(2, '0')).join('')
  }
}
const browserLock: DemoBrowserLock = {
  async run<T>(name: string, work: () => Promise<T>) {
    if (typeof navigator === 'undefined' || !navigator.locks)
      throw new DemoStoreError(
        'STORAGE_UNAVAILABLE',
        '이 브라우저의 동시 저장 잠금 기능을 사용할 수 없습니다.',
      )
    return navigator.locks.request(name, work)
  },
}
export function demoReviewBrowserKey(scope: DemoReviewScope): string {
  assertDemoReviewScope(scope)
  return `ai-cost-dashboard:browser-demo-review:v1:${scope.dataset}`
}

/** 브라우저 저장만 수행합니다. 조직 API·고객 자료·기존 시나리오 저장 키는 사용하지 않습니다. */
export class BrowserDemoReviewRepository implements DemoReviewRepository {
  private readonly hasher: Hasher
  private readonly storage: () => DemoBrowserStorage
  private readonly lock: DemoBrowserLock
  private readonly createId: () => string
  constructor(
    options: {
      readonly storage?: () => DemoBrowserStorage
      readonly hasher?: Hasher
      readonly lock?: DemoBrowserLock
      readonly createId?: () => string
    } = {},
  ) {
    this.hasher = options.hasher ?? new BrowserDemoHasher()
    this.storage = options.storage ?? (() => window.localStorage)
    this.lock = options.lock ?? browserLock
    this.createId = options.createId ?? (() => crypto.randomUUID())
  }
  private unavailable(error: unknown): never {
    if (error instanceof DemoStoreError) throw error
    throw new DemoStoreError(
      'STORAGE_UNAVAILABLE',
      '브라우저 시연 자료를 저장하거나 읽지 못했습니다. 현재 입력은 유지됩니다.',
    )
  }
  async read(scope: DemoReviewScope): Promise<DemoReviewState> {
    const key = demoReviewBrowserKey(scope)
    let raw: string | null
    try {
      raw = this.storage().getItem(key)
    } catch (error) {
      return this.unavailable(error)
    }
    if (raw === null) return emptyDemoReviewState(scope)
    if (raw.length > DEMO_REVIEW_BROWSER_LIMITS.maxSerializedCharacters)
      throw new DemoStoreError(
        'CORRUPT_FORMAT',
        '브라우저 시연 자료가 지원 크기를 넘었습니다. 오류 자료를 보관한 뒤 복구해 주세요.',
      )
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new DemoStoreError(
        'CORRUPT_FORMAT',
        '브라우저 시연 자료의 JSON 형식이 올바르지 않습니다. 오류 자료를 보관한 뒤 복구할 수 있습니다.',
      )
    }
    return validateDemoReviewState(parsed, scope, this.hasher)
  }
  private async write(state: DemoReviewState): Promise<DemoReviewState> {
    const checked = await validateDemoReviewState(state, state.scope, this.hasher),
      raw = JSON.stringify(checked)
    if (raw.length > DEMO_REVIEW_BROWSER_LIMITS.maxSerializedCharacters)
      throw new DemoStoreError(
        'LIMIT_EXCEEDED',
        '브라우저 시연 저장의 지원 크기 1,000,000자를 넘었습니다.',
      )
    try {
      this.storage().setItem(demoReviewBrowserKey(state.scope), raw)
    } catch (error) {
      return this.unavailable(error)
    }
    return checked
  }
  async saveDraft(scope: DemoReviewScope, draft: DemoEditorDraft): Promise<DemoReviewState> {
    return this.lock.run(demoReviewBrowserKey(scope), async () => {
      const current = await this.read(scope)
      return this.write({ ...current, draft: structuredClone(draft) })
    })
  }
  async saveReview(
    document: DemoReviewDocument,
    expectedGeneration: number,
  ): Promise<DemoReviewState> {
    return this.lock.run(demoReviewBrowserKey(document.scope), async () => {
      const current = await this.read(document.scope),
        existing = current.reviews.find((item) => item.operationId === document.operationId)
      if (existing) {
        if (existing.fingerprint !== document.fingerprint)
          throw new DemoStoreError(
            'IDEMPOTENCY_MISMATCH',
            '같은 시연 저장 요청의 입력·결과가 달라졌습니다. 새 동작으로 저장해 주세요.',
          )
        return current
      }
      if (current.selections.some((item) => item.operationId === document.operationId))
        throw new DemoStoreError('IDEMPOTENCY_MISMATCH', '이미 다른 시연 동작에 사용한 요청입니다.')
      if (current.generation !== expectedGeneration)
        throw new DemoStoreError(
          'STALE_GENERATION',
          '다른 시연 기록이 먼저 저장됐습니다. 현재 초안을 보존하고 최신 기록을 다시 조회해 주세요.',
        )
      if (current.reviews.length >= DEMO_REVIEW_BROWSER_LIMITS.maxReviews)
        throw new DemoStoreError('LIMIT_EXCEEDED', '시연 검토안은 자료 범위별 50개까지 보관합니다.')
      return this.write({
        ...current,
        generation: current.generation + 1,
        reviews: [...current.reviews, structuredClone(document)],
      })
    })
  }
  async saveSelection(
    record: DemoSelectionRecord,
    expectedGeneration: number,
  ): Promise<DemoReviewState> {
    return this.lock.run(demoReviewBrowserKey(record.scope), async () => {
      const current = await this.read(record.scope),
        existing = current.selections.find((item) => item.operationId === record.operationId)
      if (existing) {
        if (existing.fingerprint !== record.fingerprint)
          throw new DemoStoreError(
            'IDEMPOTENCY_MISMATCH',
            '같은 시연 선택 요청의 이유·조건이 달라졌습니다. 새 동작으로 기록해 주세요.',
          )
        return current
      }
      if (current.reviews.some((item) => item.operationId === record.operationId))
        throw new DemoStoreError('IDEMPOTENCY_MISMATCH', '이미 다른 시연 동작에 사용한 요청입니다.')
      if (current.generation !== expectedGeneration)
        throw new DemoStoreError(
          'STALE_GENERATION',
          '시연 기록이 변경됐습니다. 입력을 보존하고 최신 기록을 다시 조회해 주세요.',
        )
      if (current.selections.length >= DEMO_REVIEW_BROWSER_LIMITS.maxSelections)
        throw new DemoStoreError(
          'LIMIT_EXCEEDED',
          '시연 선택 기록은 자료 범위별 100개까지 보관합니다.',
        )
      return this.write({
        ...current,
        generation: current.generation + 1,
        selections: [...current.selections, structuredClone(record)],
      })
    })
  }
  async recover(scope: DemoReviewScope): Promise<DemoReviewState> {
    const key = demoReviewBrowserKey(scope)
    return this.lock.run(key, async () => {
      try {
        const storage = this.storage(),
          raw = storage.getItem(key)
        if (raw !== null) storage.setItem(`${key}:backup:${this.createId()}`, raw)
        return await this.write(emptyDemoReviewState(scope))
      } catch (error) {
        return this.unavailable(error)
      }
    })
  }
}
