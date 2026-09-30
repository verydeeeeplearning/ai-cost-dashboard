import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NewFxRevision } from '@/application/platform/ports/fx-revisions'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { DrizzleFxPolicyStore } from '@/infrastructure/db/repositories/fx-policy-store'
import { DrizzleFxRevisionStore } from '@/infrastructure/db/repositories/fx-revision-store'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../support/platform-db'

const PUBLIC: ReferenceScope = { kind: 'public' }
const ORG: ReferenceScope = { kind: 'organization', organizationId: ORG_ID }
const OTHER: ReferenceScope = { kind: 'organization', organizationId: SECOND_ORG_ID }
const T0 = new Date('2026-10-01T00:00:00.000Z')

function fx(scope: ReferenceScope, rate: string, asOf: string, createdAt = T0): NewFxRevision {
  const provider = scope.kind === 'public' ? 'ECB' : 'organization'
  return {
    id: randomUUID(),
    scope,
    logicalKey: 'fx:USD:KRW',
    payload: { from: 'USD', to: 'KRW', rate, asOf, provider },
    contentHash: createHash('sha256')
      .update(`${JSON.stringify(scope)}${rate}${asOf}`)
      .digest('hex'),
    evidenceIds: [],
    createdBy:
      scope.kind === 'public'
        ? { kind: 'system', source: 'catalog_cron' }
        : { kind: 'user', userId: USER_ID },
    createdAt,
  }
}

describe('조직 기본 환율 정책과 fx 개정 조회(2C 6-3)', () => {
  let database: TestDatabase
  let revisions: DrizzleFxRevisionStore
  let policies: DrizzleFxPolicyStore

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    revisions = new DrizzleFxRevisionStore(database.db)
    policies = new DrizzleFxPolicyStore(database.db)
  })
  afterEach(async () => database.close())

  it('정책이 없는 조직은 기본 환율 없음·generation 0이고, 예상 개정이 같을 때만 바꾸며 generation을 1 올린다', async () => {
    // Arrange
    const ecb = fx(PUBLIC, '1355.4', '2026-09-30')
    const manual = fx(ORG, '1400', '2026-09-30')
    await revisions.addVerified([ecb, manual])

    // Act
    const initial = await policies.get(ORG_ID)
    const first = await policies.replace(ORG_ID, null, ecb.id, USER_ID, T0)
    const stale = await policies.replace(ORG_ID, null, manual.id, USER_ID, T0)
    const second = await policies.replace(ORG_ID, ecb.id, manual.id, USER_ID, T0)
    const cleared = await policies.replace(ORG_ID, manual.id, null, USER_ID, T0)

    // Assert
    expect(initial).toEqual({ revisionId: null, generation: 0 })
    expect(first).toEqual({ ok: true, generation: 1 })
    expect(stale).toEqual({ ok: false, currentRevisionId: ecb.id })
    expect(second).toEqual({ ok: true, generation: 2 })
    expect(cleared).toEqual({ ok: true, generation: 3 })
    expect(await policies.get(ORG_ID)).toEqual({ revisionId: null, generation: 3 })
  })

  it('DB는 다른 조직의 fx 개정과 fx가 아닌 개정을 기본 환율로 저장하지 않는다', async () => {
    // Arrange
    const other = fx(OTHER, '1500', '2026-09-30')
    await revisions.addVerified([other])
    const price = await database.client.query<{ id: string }>(
      `select id from reference_revisions where kind <> 'fx' limit 1`,
    )

    // Act
    const otherOrganization = policies.replace(ORG_ID, null, other.id, USER_ID, T0)
    const notFx =
      price.rows[0] === undefined
        ? Promise.reject(new Error('fx가 아닌 개정이 없다'))
        : policies.replace(ORG_ID, null, price.rows[0].id, USER_ID, T0)

    // Assert
    await expect(otherOrganization).rejects.toThrow()
    await expect(notFx).rejects.toThrow()
    expect(await policies.get(ORG_ID)).toEqual({ revisionId: null, generation: 0 })
  })

  it('fx 개정 목록은 요청 범위의 개정만 기준일·저장 시각의 역순으로 반환하고, 기준일 상한과 개수를 적용한다', async () => {
    // Arrange
    const older = fx(PUBLIC, '1353.36', '2026-09-29')
    const latest = fx(PUBLIC, '1355.4', '2026-09-30')
    const corrected = fx(PUBLIC, '1355.5', '2026-09-30', new Date('2026-10-01T01:00:00.000Z'))
    const manual = fx(ORG, '1400', '2026-09-15')
    await revisions.addVerified([older, latest, corrected, manual, fx(OTHER, '1500', '2026-09-30')])

    // Act
    const publicOnly = await revisions.list({
      organizationId: null,
      from: 'USD',
      to: 'KRW',
      limit: 10,
    })
    const withOrganization = await revisions.list({
      organizationId: ORG_ID,
      from: 'USD',
      to: 'KRW',
      limit: 10,
    })
    const until = await revisions.list({
      organizationId: null,
      from: 'USD',
      to: 'KRW',
      asOfUntil: '2026-09-29',
      limit: 10,
    })
    const limited = await revisions.list({ organizationId: null, from: 'USD', to: 'KRW', limit: 1 })

    // Assert
    expect(publicOnly.map(({ rate }) => rate)).toEqual(['1355.5', '1355.4', '1353.36'])
    expect(withOrganization.map(({ rate }) => rate)).toEqual([
      '1355.5',
      '1355.4',
      '1353.36',
      '1400',
    ])
    expect(until.map(({ rate }) => rate)).toEqual(['1353.36'])
    expect(limited).toHaveLength(1)
    expect(publicOnly[0]).toEqual({
      revisionId: corrected.id,
      scope: PUBLIC,
      from: 'USD',
      to: 'KRW',
      rate: '1355.5',
      asOf: '2026-09-30',
      provider: 'ECB',
      createdAt: new Date('2026-10-01T01:00:00.000Z'),
    })
  })

  it('개정 1개를 ID로 찾고, 없는 ID·UUID가 아닌 ID는 null이다', async () => {
    // Arrange
    const manual = fx(ORG, '1400', '2026-09-15')
    await revisions.addVerified([manual])

    // Act
    const found = await revisions.find(manual.id)
    const missing = await revisions.find(randomUUID())
    const malformed = await revisions.find('fx-1')

    // Assert
    expect(found).toMatchObject({ revisionId: manual.id, scope: ORG, provider: 'organization' })
    expect([missing, malformed]).toEqual([null, null])
  })
})
