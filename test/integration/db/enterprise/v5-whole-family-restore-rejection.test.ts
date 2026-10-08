import { mkdir, writeFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { DrizzleEnterpriseResourceRepository } from '@/infrastructure/db/repositories/enterprise-resource-repository'
import { DrizzleEnterpriseCommercialContractRepository } from '@/infrastructure/db/repositories/enterprise-commercial-contract-repository'
import { DrizzleEnterprisePortfolioRepository } from '@/infrastructure/db/repositories/enterprise-portfolio-repository'
import {
  createV5FixedFixture,
  createV5Archive,
  V5_BACKUP_PASSPHRASE,
  v5Hash,
} from '../../../support/v5-fixed-format-fixture'
import { seedV5InvestmentFamilies } from '../../../support/v5-investment-family-fixture'

/** 원래 oracle는 신규 가족 전체의 strict 복원이다. 알려진 누락을 기대값으로 바꾸지 않는다. */
describe('V5 신규 저장 가족 strict 복원 거부 회귀', () => {
  let f: Awaited<ReturnType<typeof createV5FixedFixture>>
  let families: Awaited<ReturnType<typeof seedV5InvestmentFamilies>>
  beforeAll(async () => {
    f = await createV5FixedFixture()
    families = await seedV5InvestmentFamilies(f)
  }, 180000)
  afterAll(async () => f?.database.close())

  for (const family of ['resource', 'contract', 'portfolio'] as const) {
    it(
      family + ': 일반 strict reader가 거부한 추가 필드는 self-consistent archive 복원도 거부한다',
      async () => {
        const table = {
          resource: 'enterprise_resource_pool_revisions',
          contract: 'enterprise_commercial_contract_revisions',
          portfolio: 'enterprise_portfolio_evaluations',
        }[family]
        const id = {
          resource: families.pool.id,
          contract: families.contract.revision.id,
          portfolio: f.frozen.id,
        }[family]
        const read = () =>
          family === 'resource'
            ? new DrizzleEnterpriseResourceRepository(f.database.db).getRevision(f.scope, id)
            : family === 'contract'
              ? new DrizzleEnterpriseCommercialContractRepository(f.database.db).getRevision(
                  f.scope,
                  id,
                )
              : new DrizzleEnterprisePortfolioRepository(f.database.db).getEvaluation(f.scope, id)
        expect(await read()).not.toBeNull()
        const rows = await f.database.client.query<{ payload: Record<string, unknown> }>(
          'select payload from ' + table + ' where id=$1',
          [id],
        )
        const original = rows.rows[0]!.payload
        // 운영 DB·보안 설정을 건드리지 않는다. 자체 합성 fixture의 불변 trigger만 변조 반례 생성 중 잠시 해제한다.
        async function setPayload(payload: Record<string, unknown>) {
          await f.database.client.exec('alter table ' + table + ' disable trigger user')
          try {
            await f.database.client.query(
              'update ' + table + ' set payload=$1::jsonb where id=$2',
              [JSON.stringify(payload), id],
            )
          } finally {
            await f.database.client.exec('alter table ' + table + ' enable trigger user')
          }
        }
        await setPayload({ ...original, v5UnexpectedField: '합성 strict 복원 반례' })
        try {
          await expect(read()).rejects.toThrow()
          // 새 백업을 만들므로 외부 행 대사 hash·제약·암호화는 정확히 일치한다. 내부 strict reader의 누락만 검사한다.
          const archive = await createV5Archive(f.database.client)
          const payload = decryptBackup(archive, V5_BACKUP_PASSPHRASE)
          let error: unknown = null
          let accepted = false
          try {
            await restoreBackup(archive, V5_BACKUP_PASSPHRASE)
            accepted = true
          } catch (caught) {
            error = caught
          }
          const directory = 'docs/operations/enterprise-ai-economics/v5-format-restore'
          await mkdir(directory, { recursive: true })
          await writeFile(
            directory + '/restore-canary-' + family + '.json',
            JSON.stringify(
              {
                family,
                table,
                data: 'synthetic demo',
                ordinaryReader: 'reject',
                oracle: 'restore must reject strict invalid payload',
                restoreAccepted: accepted,
                status: accepted ? 'FAIL' : 'PASS',
                error: error instanceof Error ? error.message : null,
                outerSnapshot: payload.snapshot.tables.find((row) => row.name === table),
                archiveHash: v5Hash(archive),
                boundary: 'own in-memory PGlite; no product SQL or common backup code changes',
              },
              null,
              2,
            ) + '\n',
          )
          expect(
            accepted,
            '일반 strict reader가 거부한 ' + table + ' payload를 실제 restoreBackup이 수용했다.',
          ).toBe(false)
        } finally {
          await setPayload(original)
        }
      },
      60000,
    )
  }
})
