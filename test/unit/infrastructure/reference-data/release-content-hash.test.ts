import { describe, expect, it } from 'vitest'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'

describe('기준정보 내용 해시', () => {
  const hasher = new Sha256Hasher()

  /** 번들 JSON을 수정할 때는 새 릴리스 ID를 부여하고, 두 고정 해시를 새 릴리스의 검증값으로 갱신한다. */
  it('번들 릴리스 2026-06-workbook과 모델 목록의 내용 해시는 고정값과 같다', async () => {
    const releaseHash = await contentHash(workbookRelease, hasher)
    const catalogHash = await contentHash(workbookCatalog, hasher)

    expect([releaseHash, catalogHash]).toEqual([
      '160fe2268ada95add0d961b9fcf052e9c2567d617e1a8b9ccc684dc7fcea32cc',
      '1e89851ec44e7c4095982aa7f68718e4b2589590245f7d97c9575d5214ab750d',
    ])
  })

  it('객체 속성의 순서가 달라도 내용 해시는 같다', async () => {
    const first = await contentHash({ b: 2, a: { d: 4, c: 3 } }, hasher)
    const second = await contentHash({ a: { c: 3, d: 4 }, b: 2 }, hasher)

    expect(first).toBe(second)
  })
})
