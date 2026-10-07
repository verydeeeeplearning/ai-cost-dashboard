import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { createProjectHttpFixture } from '../../../support/project-http'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
import { measurementDefinition } from '../../../support/enterprise-measurements'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'

const passphrase = 'enterprise-local-synthetic-backup-test-only'
describe('전사 추가 스키마의 격리 백업 복원', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f.database.close())
  async function createService() {
    return new BusinessServices({
      unitOfWork: new DrizzleEnterpriseUnitOfWork(f.database.db),
      hasher: new Sha256Hasher(),
      ids: { next: randomUUID },
      capabilities: enterpriseCapabilities({ services: true }),
    }).create(
      {
        actor: {
          kind: 'user',
          userId: USER_ID,
          verifiedEmail: null,
          memberships: [],
          platformRoles: [],
        },
        requestId: 'enterprise-backup',
        now: new Date('2026-10-07T01:00:00Z'),
      },
      {
        scope: { organizationId: ORG_ID, dataMode: 'demo' },
        fields: {
          name: '백업 업무',
          purpose: '불변 개정 복원',
          ownerRole: '운영',
          consumerScope: '합성 시연',
          organizationalUnitId: null,
          effectivePeriod: {
            start: '2026-10-01T00:00:00Z',
            end: '2027-01-01T00:00:00Z',
            timeZone: 'Asia/Seoul',
          },
        },
      },
    )
  }
  it('구형 계산과 새 업무 개정·head·감사·제약을 함께 복원한다', async () => {
    const project = await f.project()
    await f.scenario(project.id)
    await createService()
    const archive = await createPgliteBackup(f.database.client, passphrase)
    const restored = await restoreBackup(archive, passphrase)
    expect(restored).toEqual(decryptBackup(archive, passphrase).snapshot)
    for (const name of ['business_services', 'business_service_revisions', 'calculation_runs'])
      expect(restored.tables.find((table) => table.name === name)?.count).toBe(1)
  })
  it('암호화와 행 해시가 맞아도 새 개정 본문의 내부 해시가 다르면 복원을 거부한다', async () => {
    const created = await createService()
    await f.database.client.exec('alter table business_service_revisions disable trigger user')
    await f.database.client.query(
      "update business_service_revisions set payload=jsonb_set(payload,'{name}','\"변조 본문\"'::jsonb) where id=$1",
      [created.revision.id],
    )
    await f.database.client.exec('alter table business_service_revisions enable trigger user')
    const archive = await createPgliteBackup(f.database.client, passphrase)
    await expect(restoreBackup(archive, passphrase)).rejects.toThrow()
  })
  it.each([false, true])('결과 정의의 내부 변조 여부(%s)를 확인해 복원한다', async (tampered) => {
    const service = await createService()
    const definition = {
      ...measurementDefinition,
      organizationId: ORG_ID,
      dataMode: 'demo' as const,
      serviceId: service.revision.entityId,
    }
    definition.payloadHash = enterpriseMeasurementRevisionHash(definition)
    await new DrizzleEnterpriseUnitOfWork(f.database.db).writeSnapshot((tx) =>
      tx.measurements.insertOutcomeDefinition(definition),
    )
    if (tampered) {
      await f.database.client.exec('alter table outcome_definition_revisions disable trigger user')
      await f.database.client.query(
        "update outcome_definition_revisions set payload=jsonb_set(payload,'{qualityRule}','\"변조된 품질 기준\"'::jsonb) where id=$1",
        [definition.id],
      )
      await f.database.client.exec('alter table outcome_definition_revisions enable trigger user')
    }
    const changed = await createPgliteBackup(f.database.client, passphrase)
    if (tampered) await expect(restoreBackup(changed, passphrase)).rejects.toThrow()
    else
      await expect(restoreBackup(changed, passphrase)).resolves.toEqual(
        decryptBackup(changed, passphrase).snapshot,
      )
  })
})
