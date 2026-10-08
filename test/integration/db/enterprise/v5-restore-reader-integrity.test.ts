import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { restoreBackup, decryptBackup } from '@/infrastructure/db/backup'
import { DrizzleEnterpriseResourceRepository } from '@/infrastructure/db/repositories/enterprise-resource-repository'
import { DrizzleEnterpriseCommercialContractRepository } from '@/infrastructure/db/repositories/enterprise-commercial-contract-repository'
import { DrizzleEnterprisePortfolioRepository } from '@/infrastructure/db/repositories/enterprise-portfolio-repository'
import { SECOND_ORG_ID } from '../../../support/platform-db'
import {
  createV5FixedFixture,
  createV5Archive,
  v5Hash,
  V5_BACKUP_PASSPHRASE,
} from '../../../support/v5-fixed-format-fixture'
import { seedV5InvestmentFamilies } from '../../../support/v5-investment-family-fixture'

const directory = 'docs/operations/enterprise-ai-economics/v5-restore-reader-fix'
type Row = Record<string, unknown> & { payload: Record<string, unknown> }
type Family = 'resource' | 'contract' | 'portfolio'
type Axis = 'format' | 'version' | 'organization' | 'mode' | 'reference'
const cases: { family: Family; axis: Axis }[] = ['resource', 'contract', 'portfolio'].flatMap(
  (family) =>
    ['format', 'version', 'organization', 'mode', 'reference'].map((axis) => ({
      family: family as Family,
      axis: axis as Axis,
    })),
)
const results: Record<string, unknown>[] = []

/** outer snapshot와 내부 hash를 갱신한 위조도 scope·strict schema·고정 parent/ref로 거부해야 한다. */
describe('V5 최소 reader 등록의 format/version/org/mode/ref 복원 거부', () => {
  let f: Awaited<ReturnType<typeof createV5FixedFixture>>
  let families: Awaited<ReturnType<typeof seedV5InvestmentFamilies>>
  beforeAll(async () => {
    f = await createV5FixedFixture()
    families = await seedV5InvestmentFamilies(f)
    await mkdir(directory, { recursive: true })
  }, 180000)
  afterAll(async () => f?.database.close())

  for (const { family, axis } of cases) {
    it(
      family + ':' + axis + ' 내부 hash 자기일치 위조를 거부하고 원본 DB를 변경하지 않는다',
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
        const sourceRow = async () =>
          (await f.database.client.query<Row>('select * from ' + table + ' where id=$1', [id]))
            .rows[0]!
        const original = await sourceRow()
        const forged = structuredClone(original)
        const payload = forged.payload

        if (family === 'portfolio') {
          const result = payload.result as Record<string, unknown>
          if (axis === 'format') payload.format = 'ai-cost-dashboard/economic-evaluation'
          if (axis === 'version') payload.version = 99
          if (axis === 'organization') result.organizationId = SECOND_ORG_ID
          if (axis === 'mode') result.dataMode = 'customer'
          if (axis === 'reference')
            (result.inputManifest as Record<string, unknown>).portfolioRevisionId = randomUUID()
          const inputManifestHash = v5Hash(canonicalJson(result.inputManifest)),
            resultHash = v5Hash(canonicalJson(result))
          const fingerprint = v5Hash(
            canonicalJson({ engineVersion: payload.engineVersion, inputManifestHash, resultHash }),
          )
          Object.assign(payload, { inputManifestHash, resultHash, fingerprint })
          Object.assign(forged, {
            input_manifest_hash: inputManifestHash,
            result_hash: resultHash,
            fingerprint,
          })
        } else {
          if (axis === 'format') payload.format = 'ai-cost-dashboard/unsupported-revision'
          if (axis === 'version') payload.schemaVersion = 99
          if (axis === 'organization') payload.organizationId = SECOND_ORG_ID
          if (axis === 'mode') payload.dataMode = 'customer'
          if (axis === 'reference') {
            if (family === 'resource') payload.entityId = randomUUID()
            else (payload.evidence as Record<string, unknown>[])[0]!.revisionId = randomUUID()
          }
          const body = Object.fromEntries(
            Object.entries(payload).filter(([key]) => key !== 'payloadHash'),
          )
          const hash = v5Hash(canonicalJson(body))
          payload.payloadHash = hash
          forged.payload_hash = hash
        }
        async function set(row: Row) {
          await f.database.client.exec('alter table ' + table + ' disable trigger user')
          try {
            if (family === 'portfolio')
              await f.database.client.query(
                'update ' +
                  table +
                  ' set payload=$1::jsonb,input_manifest_hash=$2,result_hash=$3,fingerprint=$4 where id=$5',
                [
                  JSON.stringify(row.payload),
                  row.input_manifest_hash,
                  row.result_hash,
                  row.fingerprint,
                  id,
                ],
              )
            else
              await f.database.client.query(
                'update ' + table + ' set payload=$1::jsonb,payload_hash=$2 where id=$3',
                [JSON.stringify(row.payload), row.payload_hash, id],
              )
          } finally {
            await f.database.client.exec('alter table ' + table + ' enable trigger user')
          }
        }
        await set(forged)
        try {
          await expect(read()).rejects.toThrow()
          const changed = await sourceRow()
          const counts = await f.database.client.query(
            'select (select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_review_export_receipts) receipts',
          )
          const archive = await createV5Archive(f.database.client)
          const snapshot = decryptBackup(archive, V5_BACKUP_PASSPHRASE).snapshot
          let error: unknown = null,
            accepted = false
          try {
            await restoreBackup(archive, V5_BACKUP_PASSPHRASE)
            accepted = true
          } catch (caught) {
            error = caught
          }
          expect(await sourceRow()).toEqual(changed)
          expect(
            (
              await f.database.client.query(
                'select (select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_review_export_receipts) receipts',
              )
            ).rows,
          ).toEqual(counts.rows)
          results.push({
            family,
            axis,
            ordinaryReader: 'reject',
            restoreAccepted: accepted,
            status: accepted ? 'FAIL' : 'PASS',
            outerSnapshot: snapshot.tables.find((row) => row.name === table),
            internalHashes:
              'recomputed; persisted hash columns updated; structural FK columns remain valid',
            sourceUnchanged: true,
            error: error instanceof Error ? error.message : null,
            archiveHash: v5Hash(archive),
          })
          await writeFile(
            directory + '/integrity-vectors.json',
            JSON.stringify(
              {
                data: 'synthetic demo',
                storage: 'actual own PGlite and production create/restore',
                results,
              },
              null,
              2,
            ) + '\n',
          )
          expect(accepted, 'restoreBackup must reject ' + family + ':' + axis).toBe(false)
        } finally {
          await set(original)
          expect(await sourceRow()).toEqual(original)
        }
      },
      60000,
    )
  }
})
