import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  createDemoReviewDocument,
  createDemoSelectionRecord,
} from '@/application/enterprise/demo-review'
import {
  BrowserDemoReviewRepository,
  demoReviewBrowserKey,
  type DemoBrowserLock,
} from '@/infrastructure/persistence/browser-demo-review-repository'

const uid = (value: number) => `44444444-4444-4444-8444-${String(value).padStart(12, '0')}`
const scope = { dataMode: 'demo' as const, dataset: 'PF-Q4' as const }
const hasher: Hasher = {
  sha256Hex: async (text) => createHash('sha256').update(text).digest('hex'),
}
function setup() {
  const values = new Map<string, string>()
  let tail = Promise.resolve()
  const lock: DemoBrowserLock = {
    run: async (_name, work) => {
      const previous = tail
      let release!: () => void
      tail = new Promise<void>((resolve) => {
        release = resolve
      })
      await previous
      try {
        return await work()
      } finally {
        release()
      }
    },
  }
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    removeItem: (key: string) => {
      values.delete(key)
    },
  }
  return {
    values,
    storage,
    repo: new BrowserDemoReviewRepository({
      storage: () => storage,
      hasher,
      lock,
      createId: () => uid(999),
    }),
  }
}
const review = (id = 1, selected: readonly ('A' | 'B' | 'C' | 'S')[] = ['B', 'C', 'S']) =>
  createDemoReviewDocument(
    { scope, selected, id: uid(id), operationId: uid(id + 100), savedAt: '2026-10-07T08:00:00Z' },
    hasher,
  )
describe('브라우저 전용 시연 검토 저장', () => {
  it('고정 입력과 결과를 저장하고 새 adapter의 조회·초안 변경에도 옛 본문을 보존한다', async () => {
    const { repo, storage } = setup(),
      document = await review()
    await repo.saveReview(document, 0)
    await repo.saveDraft(scope, { selectedCodes: ['A', 'C', 'S'], query: '문서' })
    const fresh = new BrowserDemoReviewRepository({ storage: () => storage, hasher })
    const loaded = await fresh.read(scope)
    expect(loaded.reviews[0]).toEqual(document)
    expect(loaded.reviews[0]!.screen.current.cash.amount).toBe('11000000')
    expect(loaded.draft?.selectedCodes).toEqual(['A', 'C', 'S'])
    expect(loaded.reviews[0]!.evaluation.result.costScope).toBe('direct_only')
  })
  it('같은 명령 재시도는 중복 검토안을 만들지 않으며 다른 입력의 재사용을 거부한다', async () => {
    const { repo } = setup(),
      document = await review()
    await repo.saveReview(document, 0)
    expect((await repo.saveReview(document, 0)).reviews).toHaveLength(1)
    const changed = await review(1, ['A', 'C', 'S'])
    await expect(repo.saveReview(changed, 1)).rejects.toMatchObject({
      code: 'IDEMPOTENCY_MISMATCH',
    })
  })
  it('동시 저장은 같은 기대 세대의 두 번째 동작을 거부한다', async () => {
    const { repo } = setup(),
      a = await review(1),
      b = await review(2, ['A', 'C', 'S'])
    const results = await Promise.allSettled([repo.saveReview(a, 0), repo.saveReview(b, 0)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { code: 'STALE_GENERATION' },
    })
  })
  it('선택 이유와 재검토 조건은 별도 시연 기록이며 투자 승인·고정 금액을 바꾸지 않는다', async () => {
    const { repo } = setup(),
      document = await review()
    await repo.saveReview(document, 0)
    const selection = await createDemoSelectionRecord(
      {
        scope,
        id: uid(3),
        operationId: uid(103),
        review: document,
        reason: '품질 자료를 확인한 뒤 추진합니다.',
        reconsiderConditions: ['품질 기준 변경', '예산 범위 변경'],
        recordedAt: '2026-10-07T09:00:00Z',
      },
      hasher,
    )
    const state = await repo.saveSelection(selection, 1)
    expect(state.reviews[0]).toEqual(document)
    expect(state.selections[0]!.reconsiderConditions).toHaveLength(2)
    expect((await repo.saveSelection(selection, 1)).selections).toHaveLength(1)
    expect(JSON.stringify(state)).not.toContain('approvedAt')
  })
  it('다른 자료 범위에 PF-Q4 기록이 보이지 않으며 고객 모드는 사용할 수 없다', async () => {
    const { repo } = setup()
    await repo.saveReview(await review(), 0)
    expect((await repo.read({ dataMode: 'demo', dataset: 'OPS-MONTH' })).reviews).toHaveLength(0)
    await expect(
      repo.read({ dataMode: 'customer', dataset: 'PF-Q4' } as never),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCOPE' })
  })
  it('형식 오류와 금액 훼손을 거부하고 원문을 별도 보관한 후 명시적으로 복구한다', async () => {
    const { repo, values } = setup()
    await repo.saveReview(await review(), 0)
    const key = demoReviewBrowserKey(scope),
      raw = values.get(key)!
    const bad = JSON.parse(raw)
    bad.reviews[0].screen.current.cash.amount = '0'
    values.set(key, JSON.stringify(bad))
    await expect(repo.read(scope)).rejects.toMatchObject({ code: 'CORRUPT_FORMAT' })
    const corrupted = values.get(key)
    expect((await repo.recover(scope)).reviews).toHaveLength(0)
    expect(values.get(`${key}:backup:${uid(999)}`)).toBe(corrupted)
    values.set(key, '{broken')
    await expect(repo.read(scope)).rejects.toMatchObject({ code: 'CORRUPT_FORMAT' })
  })
  it.each(['future-version', 'generation', 'nested-type', 'screen-rehashed'])(
    '%s 손상은 해시 문자열만 존재해도 복구 대상으로 거부한다',
    async (mutation) => {
      const { repo, values } = setup()
      await repo.saveReview(await review(), 0)
      const key = demoReviewBrowserKey(scope),
        bad = JSON.parse(values.get(key)!)
      if (mutation === 'future-version') bad.version = 2
      if (mutation === 'generation') bad.generation = 0
      if (mutation === 'nested-type') bad.reviews[0].input.alternatives = [null]
      if (mutation === 'screen-rehashed') {
        const item = bad.reviews[0]
        // 독립 SHA 구현으로 화면의 미확인을 제거한 뒤 해시까지 바꿔도 계산·DTO 검증은 통과하지 않습니다.
        item.screen.current.qualityStatus = 'feasible'
        item.fingerprint = createHash('sha256')
          .update(
            canonicalJson({
              scope: item.scope,
              input: item.input,
              evaluation: item.evaluation,
              screen: item.screen,
            }),
          )
          .digest('hex')
        const body = Object.fromEntries(
          Object.entries(item).filter(([name]) => name !== 'documentHash'),
        )
        item.documentHash = createHash('sha256').update(canonicalJson(body)).digest('hex')
      }
      values.set(key, JSON.stringify(bad))
      await expect(repo.read(scope)).rejects.toMatchObject({ code: 'CORRUPT_FORMAT' })
    },
  )
  it('잠금 기능 또는 저장 공간이 없으면 입력을 기록한 것처럼 성공을 반환하지 않는다', async () => {
    const document = await review(),
      { storage } = setup()
    const unavailable = new BrowserDemoReviewRepository({
      hasher,
      storage: () => storage,
      lock: {
        run: async () => {
          throw new Error('잠금 불가')
        },
      },
    })
    await expect(unavailable.saveReview(document, 0)).rejects.toThrow('잠금 불가')
    const full = new BrowserDemoReviewRepository({
      hasher,
      lock: { run: async (_key, work) => work() },
      storage: () => ({
        ...storage,
        setItem: () => {
          throw new Error('용량 한도')
        },
      }),
    })
    await expect(full.saveReview(document, 0)).rejects.toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
    })
    expect((await full.read(scope)).reviews).toHaveLength(0)
  })
  it('저장 크기 지원 상한을 넘은 자료는 실행하지 않으며 다른 저장 키를 보존한다', async () => {
    const { repo, values } = setup()
    values.set('existing-scenario', '다른 기능 자료')
    values.set(demoReviewBrowserKey(scope), 'x'.repeat(1000001))
    await expect(repo.read(scope)).rejects.toMatchObject({ code: 'CORRUPT_FORMAT' })
    expect(values.get('existing-scenario')).toBe('다른 기능 자료')
  })
})
