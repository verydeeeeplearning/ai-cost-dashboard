import { createHash, webcrypto } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { revisionInputHash } from '@/application/platform/revision-input-hash'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { syntheticScenario } from '../../../support/application'

const hasher = new Sha256Hasher()

describe('revisionInputHash', () => {
  it('키 순서와 10진 표기만 다른 입력은 같은 해시다', async () => {
    const base = syntheticScenario()
    const reordered = syntheticScenario({
      selection: Object.fromEntries(Object.entries(base.selection).reverse()),
      periods: [{ ...base.periods[0]!, employees: '1000.0' }, base.periods[1]!],
      workloads: [
        { ...base.workloads[0]!, participationRates: { Y1: '0.50', Y2: '0.5' } },
        ...base.workloads.slice(1),
      ],
    })
    expect(await revisionInputHash(base, hasher)).toBe(await revisionInputHash(reordered, hasher))
  })

  it('실험 설정이나 기준정보 릴리스가 다르면 다른 해시다', async () => {
    const base = syntheticScenario()
    const baseline = await revisionInputHash(base, hasher)
    expect(
      await revisionInputHash(
        syntheticScenario({
          experiments: {
            contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' },
          },
        }),
        hasher,
      ),
    ).not.toBe(baseline)
    expect(
      await revisionInputHash(syntheticScenario({ releaseId: 'other-release' }), hasher),
    ).not.toBe(baseline)
  })

  it('버전 1과 2 입력은 변환한 버전 3 입력과 같은 해시다', async () => {
    const current = syntheticScenario({ workloadSetId: 'enterprise' })
    const legacy = Object.fromEntries(
      Object.entries(current).filter(([key]) => key !== 'workloadSetId'),
    )
    for (const version of [1, 2]) {
      const input = scenarioInputSchema.parse({ ...legacy, schemaVersion: version })
      expect(input).toEqual(current)
      expect(await revisionInputHash(input, hasher)).toBe(await revisionInputHash(current, hasher))
    }
  })

  it('브라우저와 서버의 SHA-256 구현에서 같은 해시를 만든다', async () => {
    const input = syntheticScenario()
    const browserHasher = {
      sha256Hex: async (text: string) =>
        [
          ...new Uint8Array(
            await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(text)),
          ),
        ]
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join(''),
    }
    expect(await revisionInputHash(input, browserHasher)).toBe(
      await revisionInputHash(input, hasher),
    )
    expect(await revisionInputHash(input, hasher)).toBe(
      createHash('sha256')
        .update(await revisionInputHash(input, { sha256Hex: async (text) => text }))
        .digest('hex'),
    )
  })
})
