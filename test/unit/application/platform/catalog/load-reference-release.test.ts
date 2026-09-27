import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import type { ReferenceReleaseParser } from '@/application/platform/ports/reference-release-parser'
import type {
  NewReferenceRelease,
  NewModelCatalog,
  ReferenceReleaseStore,
  ReferenceReleaseTransaction,
  StoredReferenceRelease,
} from '@/application/platform/ports/reference-release-store'
import { FakeHasher } from '../../../../support/application'

interface TestRelease {
  readonly releaseId: string
  readonly title: string
  readonly currency: string
  readonly priceAsOf: string
  readonly verification: 'unverified'
  readonly valid?: boolean
  readonly version?: number
}

class FakeParser implements ReferenceReleaseParser {
  parseRelease(raw: unknown) {
    const release = raw as TestRelease
    if (release.valid === false) {
      throw new ApplicationError('REFERENCE_DATA_INVALID', '기준정보 형식이 잘못되었다.')
    }
    const { releaseId, title, currency, priceAsOf, verification } = release
    return { releaseId, title, currency, priceAsOf, verification }
  }

  async parseCatalog(releaseId: string, raw: unknown): Promise<void> {
    if ((raw as { releaseId?: string }).releaseId !== releaseId) {
      throw new ApplicationError('REFERENCE_DATA_INVALID', '모델 목록의 릴리스 ID가 다르다.')
    }
  }
}

class FakeStore implements ReferenceReleaseStore, ReferenceReleaseTransaction {
  private rows = new Map<string, StoredReferenceRelease>()
  inserts = 0
  defaultChanges = 0
  transactions = 0

  async transaction<T>(work: (store: ReferenceReleaseTransaction) => Promise<T>): Promise<T> {
    this.transactions += 1
    const before = new Map(this.rows)
    try {
      return await work(this)
    } catch (error) {
      this.rows = before
      throw error
    }
  }

  async find(releaseId: string): Promise<StoredReferenceRelease | null> {
    return this.rows.get(releaseId) ?? null
  }

  async insert(release: NewReferenceRelease, catalog: NewModelCatalog): Promise<boolean> {
    if (this.rows.has(release.releaseId)) {
      return false
    }
    this.rows.set(release.releaseId, {
      releaseId: release.releaseId,
      releaseHash: release.contentHash,
      catalogHash: catalog.contentHash,
      isDefault: false,
    })
    this.inserts += 1
    return true
  }

  async setDefault(releaseId: string): Promise<void> {
    this.rows = new Map(
      [...this.rows].map(([id, row]) => [id, { ...row, isDefault: id === releaseId }]),
    )
    this.defaultChanges += 1
  }

  snapshot(): readonly StoredReferenceRelease[] {
    return [...this.rows.values()]
  }
}

function input(releaseId = '2026-06-workbook', version = 1) {
  return {
    releaseDocument: {
      releaseId,
      title: '워크북 기준정보',
      currency: 'USD',
      priceAsOf: '2026-06',
      verification: 'unverified' as const,
      version,
    },
    catalogDocument: { releaseId, models: [] },
    isDefault: true,
  }
}

function setup() {
  const store = new FakeStore()
  const useCase = new LoadReferenceRelease({
    store,
    parser: new FakeParser(),
    hasher: new FakeHasher(),
  })
  return { store, useCase }
}

describe('LoadReferenceRelease', () => {
  it('없는 릴리스를 추가하고, added를 반환한다', async () => {
    const { store, useCase } = setup()

    const result = await useCase.execute(input())

    expect(result).toMatchObject({
      ok: true,
      value: { status: 'added', auditAction: 'reference_release.loaded' },
    })
    expect(store.snapshot()).toMatchObject([{ releaseId: '2026-06-workbook', isDefault: true }])
    expect(store.inserts).toBe(1)
  })

  it('같은 내용 해시이면, unchanged를 반환하고, 쓰지 않는다', async () => {
    const { store, useCase } = setup()
    await useCase.execute(input())
    const before = {
      rows: store.snapshot(),
      inserts: store.inserts,
      defaults: store.defaultChanges,
    }

    const result = await useCase.execute(input())

    expect(result).toMatchObject({ ok: true, value: { status: 'unchanged', auditAction: null } })
    expect(store.snapshot()).toEqual(before.rows)
    expect(store.inserts).toBe(before.inserts)
    expect(store.defaultChanges).toBe(before.defaults)
  })

  it('다른 내용 해시이면, REFERENCE_DATA_CONFLICT로 중단하고, 아무것도 바꾸지 않는다', async () => {
    const { store, useCase } = setup()
    await useCase.execute(input())
    const before = store.snapshot()

    const result = await useCase.execute(input('2026-06-workbook', 2))

    expect(result).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_CONFLICT' } })
    expect(store.snapshot()).toEqual(before)
    expect(store.inserts).toBe(1)
    expect(store.defaultChanges).toBe(1)
  })

  it('2A 스키마 검증에 실패하면, REFERENCE_DATA_INVALID를 반환한다', async () => {
    const { store, useCase } = setup()
    const invalid = { ...input(), releaseDocument: { ...input().releaseDocument, valid: false } }

    const result = await useCase.execute(invalid)

    expect(result).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_INVALID' } })
    expect(store.transactions).toBe(0)
    expect(store.snapshot()).toEqual([])
  })

  it('기본 릴리스 표시를 지정한 릴리스 1개로 옮긴다', async () => {
    const { store, useCase } = setup()
    await useCase.execute(input('release-1'))

    const result = await useCase.execute(input('release-2'))

    expect(result).toMatchObject({ ok: true, value: { status: 'added' } })
    expect(store.snapshot()).toMatchObject([
      { releaseId: 'release-1', isDefault: false },
      { releaseId: 'release-2', isDefault: true },
    ])
  })

  it('기존 릴리스를 새 기본 릴리스로 지정할 때 원문을 다시 쓰지 않는다', async () => {
    const { store, useCase } = setup()
    await useCase.execute(input('release-1'))
    await useCase.execute({ ...input('release-2'), isDefault: false })

    const result = await useCase.execute(input('release-2'))

    expect(result).toMatchObject({ ok: true, value: { status: 'unchanged' } })
    expect(store.snapshot()).toMatchObject([
      { releaseId: 'release-1', isDefault: false },
      { releaseId: 'release-2', isDefault: true },
    ])
    expect(store.inserts).toBe(2)
  })
})
