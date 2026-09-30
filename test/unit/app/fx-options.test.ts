import { describe, expect, it, vi } from 'vitest'
import type { FxRevisionDto, OrganizationFxDto } from '@/application/platform/dtos/exchange-rates'
import { fxOptionsLoader } from '@/app/fx-options'

function revision(overrides: Partial<FxRevisionDto> = {}): FxRevisionDto {
  return {
    revisionId: '00000000-0000-4000-8000-00000000f001',
    from: 'USD',
    to: 'KRW',
    rate: '1355.4',
    asOf: '2026-09-30',
    provider: 'ECB',
    scope: 'public',
    createdAt: '2026-10-01T00:05:00.000Z',
    stale: false,
    ...overrides,
  }
}
const ECB = revision()
const OLD_ECB = revision({ revisionId: '00000000-0000-4000-8000-00000000f002', asOf: '2026-09-18' })
const MANUAL = revision({
  revisionId: '00000000-0000-4000-8000-00000000f003',
  rate: '1400',
  asOf: '2026-09-27',
  provider: 'organization',
  scope: 'organization',
})
const ORGANIZATION: OrganizationFxDto = {
  policy: { revisionId: MANUAL.revisionId, generation: 1 },
  defaultRevision: MANUAL,
  items: [MANUAL],
}

describe('문맥 막대의 환율 선택지 조회(2C 6-5)', () => {
  it('로그인 기능이 없으면 공개 ECB 개정만 반환하고 조직 기본 환율은 없다', async () => {
    // Arrange
    const load = fxOptionsLoader({ publicList: async () => [ECB, OLD_ECB] })

    // Act
    const options = await load()

    // Assert
    expect(options).toEqual({ items: [ECB, OLD_ECB], organizationDefault: null })
  })

  it('현재 조직이 있으면 조직 수동 기준을 기준일 순서로 합치고, 조직 기본 환율을 함께 반환한다', async () => {
    // Arrange
    const read = vi.fn(async () => ORGANIZATION)
    const load = fxOptionsLoader({
      publicList: async () => [ECB, OLD_ECB],
      organization: { currentId: () => 'org-1', read },
    })

    // Act
    const options = await load()

    // Assert
    expect(read).toHaveBeenCalledWith('org-1')
    expect(options).toEqual({ items: [ECB, MANUAL, OLD_ECB], organizationDefault: MANUAL })
  })

  it('현재 조직이 없거나 조직 환율 조회가 실패하면 공개 ECB 개정만 반환한다', async () => {
    // Arrange
    const read = vi.fn(async (): Promise<OrganizationFxDto> => {
      throw new Error('권한이 없다.')
    })
    const noOrganization = fxOptionsLoader({
      publicList: async () => [ECB],
      organization: { currentId: () => null, read },
    })
    const failing = fxOptionsLoader({
      publicList: async () => [ECB],
      organization: { currentId: () => 'org-1', read },
    })

    // Act
    const [first, second] = [await noOrganization(), await failing()]

    // Assert
    expect(first).toEqual({ items: [ECB], organizationDefault: null })
    expect(second).toEqual({ items: [ECB], organizationDefault: null })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('공개 환율 조회가 실패하면 선택지 조회 전체가 실패한다', async () => {
    // Arrange
    const load = fxOptionsLoader({
      publicList: async () => {
        throw new Error('환율 조회가 실패했다(503).')
      },
      organization: { currentId: () => 'org-1', read: async () => ORGANIZATION },
    })

    // Act and Assert
    await expect(load()).rejects.toThrow('환율 조회가 실패했다(503).')
  })
})
