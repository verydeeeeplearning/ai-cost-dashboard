import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import {
  previewDemoActuals,
  DEMO_ACTUALS_FIXTURE,
} from '@/application/enterprise/demo-observations'
import { BrowserDemoWorkspaceRepository } from '@/infrastructure/persistence/browser-demo-workspace-repository'
const hasher = {
  sha256Hex: async (text: string) => createHash('sha256').update(text).digest('hex'),
}
function repository() {
  const data = new Map<string, string>()
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
    removeItem: (key: string) => {
      data.delete(key)
    },
  }
  const lock = { run: async <T>(_name: string, work: () => Promise<T>) => work() }
  return {
    repo: new BrowserDemoWorkspaceRepository({ storage: () => storage, hasher, lock }),
    data,
  }
}
describe('합성 실적 미리보기와 브라우저 개정', () => {
  it('중복 원천과 형식 오류는 행 오류이며 부분 청구를 전체 TCA 절감으로 승격하지 않는다', () => {
    const preview = previewDemoActuals('billing', DEMO_ACTUALS_FIXTURE.billing)
    expect(preview.total).toBe('2000000')
    expect(preview.claim).toBe('partial')
    expect(preview.errors).toEqual([])
    const invalid = previewDemoActuals('billing', 'sourceRecordKey,value\nrow,10\nrow,20\nother,-1')
    expect(invalid.errors).toHaveLength(2)
  })
  it('확정·정정은 새 불변 개정이고 반복 요청은 한번만 저장되며 stale 입력은 보존한다', async () => {
    const { repo } = repository()
    const command = {
      kind: 'actuals' as const,
      data: previewDemoActuals('billing', DEMO_ACTUALS_FIXTURE.billing),
      supersedesId: null,
      reason: '합성 자료 확정',
    }
    const first = await repo.append('B-CASH', command, 'first', 0)
    expect((await repo.append('B-CASH', command, 'first', 0)).documents).toHaveLength(1)
    await expect(
      repo.append('B-CASH', { ...command, reason: '다른 요청' }, 'first', 1),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_MISMATCH' })
    const correction = {
      ...command,
      data: previewDemoActuals('billing', 'sourceRecordKey,value\ndemo-api-oct,2100000'),
      supersedesId: first.documents[0]!.id,
      reason: '합성 청구 금액 정정',
    }
    await expect(repo.append('B-CASH', correction, 'second', 0)).rejects.toMatchObject({
      code: 'STALE_GENERATION',
    })
    const second = await repo.append('B-CASH', correction, 'second', 1)
    expect(second.documents).toHaveLength(2)
    expect(second.documents[0]!.command).toEqual(command)
    expect(second.documents[1]!.command).toEqual(correction)
    expect((await repo.read('B-CASH')).generation).toBe(2)
  })
  it('고객/상품 범위 혼합과 중복 확정, 손상 저장 자료를 거부한다', async () => {
    const { repo, data } = repository()
    const command = {
      kind: 'actuals' as const,
      data: previewDemoActuals('billing', DEMO_ACTUALS_FIXTURE.billing),
      supersedesId: null,
      reason: '합성 확정',
    }
    await expect(repo.append('P-PRODUCT', command, 'wrong', 0)).rejects.toMatchObject({
      code: 'UNSUPPORTED_SCOPE',
    })
    await repo.append('B-CASH', command, 'first', 0)
    await expect(repo.append('B-CASH', command, 'duplicate', 1)).rejects.toMatchObject({
      code: 'DUPLICATE_SOURCE',
    })
    const key = [...data.keys()][0]!
    data.set(key, data.get(key)!.replace('2000000', '2999999'))
    await expect(repo.read('B-CASH')).rejects.toMatchObject({ code: 'CORRUPT_FORMAT' })
  })
})
