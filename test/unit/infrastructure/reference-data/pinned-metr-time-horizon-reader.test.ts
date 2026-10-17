import { expect, it } from 'vitest'
import { readPinnedMetrTimeHorizons } from '@/infrastructure/reference-data/pinned-metr-time-horizon-reader'
import pinned from '@/infrastructure/reference-data/model-benchmarks/metr/2026-10-13-pinned.json'

it('실제 고정 YAML과 읽기 투영을 따로 검증하며 공개 이용 권리는 미확인으로 보존합니다', async () => {
  await expect(readPinnedMetrTimeHorizons('TH1.1')).resolves.toMatchObject({
    schemaVersion: 3,
    source: {
      key: 'metr',
      referenceRights: 'unconfirmed',
      rawHash: 'aae31902b0519a4da73e16643915e5e8aca13cd3315c3aac893ce3d6dfe92ad9',
    },
    models: expect.any(Array),
  })
})

it.each(['rawDocument', 'projectionDocument', 'referenceRights'] as const)(
  '%s 변조를 공개 원문이나 허가로 승격하지 않습니다',
  async (field) => {
    const changed = structuredClone(pinned)
    const row = changed.entries.find((entry) => entry.suite === 'TH1.1')!
    row[field] = field === 'referenceRights' ? 'public_reference' : row[field] + '\n'
    await expect(readPinnedMetrTimeHorizons('TH1.1', async () => changed)).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
    })
  },
)
