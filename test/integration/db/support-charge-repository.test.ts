import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { readFile } from 'node:fs/promises'
import { expectedMigrations } from '@/infrastructure/db/migrate'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { projectSupportCharge } from '@/application/tca/project-support-charge'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { DrizzleCostLedgerRepository } from '@/infrastructure/db/repositories/tca-ledger-repository'
import { DrizzleSupportChargeRepository } from '@/infrastructure/db/repositories/support-charge-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import {
  supportChargeRevisionHash,
  serializeSupportChargeCalculation,
} from '@/infrastructure/persistence/support-charge-revision-schema'
import type { SupportChargePolicyRevision } from '@/domain/tca/support-charge-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { readTcaSupportBindings } from '@/application/tca/fixed-support-charges'
import { DrizzleTcaEvaluationRepository } from '@/infrastructure/db/repositories/tca-evaluation-repository'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { syntheticScenario } from '../../support/application'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { seedProjectFoundation, PROJECT_ID } from '../../support/platform-project-db'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import { fixture, id, money } from '../../unit/domain/tca/ledger-fixture'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const hasher = new Sha256Hasher()

describe('support charge fixed policy, ledger and output persistence', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedProjectFoundation(database)
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await database?.close()
  })
  const write = <T>(
    work: (
      ledgers: DrizzleCostLedgerRepository,
      support: DrizzleSupportChargeRepository,
    ) => Promise<T>,
  ) =>
    database.db.transaction((tx) => {
      const db = tx as unknown as PlatformDatabase
      return work(
        new DrizzleCostLedgerRepository(db, true),
        new DrizzleSupportChargeRepository(db, true),
      )
    })
  const reader = () =>
    new DrizzleSupportChargeRepository(database.db as unknown as PlatformDatabase)

  async function seed() {
    const sample = fixture()
    const rawBoundary = {
      ...sample.boundary,
      ...scope,
      createdBy: USER_ID,
      target: { type: 'project' as const, projectId: PROJECT_ID, workloadIds: [] },
      categoryScope: sample.boundary.categoryScope.map((entry) =>
        entry.categoryId === 'maintenance_support'
          ? { ...entry, status: 'included' as const, reason: null }
          : entry,
      ),
    }
    const boundary = { ...rawBoundary, payloadHash: computeTcaRevisionHash(rawBoundary) }
    const lines = sample.ledger.lines.map((line) => {
      const value = { ...line, ...scope, createdBy: USER_ID }
      return { ...value, payloadHash: computeTcaRevisionHash(value) }
    })
    const rawLedger = { ...sample.ledger, ...scope, createdBy: USER_ID, lines }
    const ledger = { ...rawLedger, payloadHash: computeTcaRevisionHash(rawLedger) }
    const rawPolicy: SupportChargePolicyRevision = {
      ...scope,
      id: id(810),
      entityId: id(811),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdBy: USER_ID,
      createdAt: '2026-10-08T00:00:00Z',
      boundaryRevisionId: boundary.id,
      name: 'Synthetic monthly support rate',
      policy: {
        version: 1,
        currency: 'KRW',
        rateBasis: 'declared_assumption',
        kind: 'rate',
        rate: '0.1',
        minimumAmount: null,
        maximumAmount: null,
      },
      evidence: [],
      assumptions: ['Synthetic demo rate; no customer contract or approval'],
    }
    const policy = { ...rawPolicy, payloadHash: await enterpriseRevisionHash(rawPolicy, hasher) }
    await write(async (ledgers, support) => {
      await ledgers.insertLedger({
        ...scope,
        id: ledger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: ledger.createdAt,
        updatedAt: ledger.createdAt,
        createdBy: USER_ID,
      })
      await ledgers.insertBoundaryRevision(boundary)
      for (const line of lines) await ledgers.insertCostLineRevision(line)
      expect(
        await ledgers.saveLedgerRevision(scope, {
          revision: ledger,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      await support.insertPolicy({
        ...scope,
        id: policy.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: policy.createdAt,
        updatedAt: policy.createdAt,
        createdBy: USER_ID,
      })
      expect(
        await support.savePolicyRevision({
          revision: policy,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    return { boundary, ledger, policy }
  }
  async function projection(value: Awaited<ReturnType<typeof seed>>) {
    return projectSupportCharge(
      {
        ...value,
        baseLineRevisionIds: [value.ledger.lines[8]!.id],
        dependencies: [],
        metadata: {
          calculationId: id(910),
          lineId: id(911),
          entityId: id(912),
          economicEventId: id(913),
          createdBy: USER_ID,
          createdAt: '2026-10-08T00:01:00Z',
          cashDate: value.boundary.period.start,
        },
      },
      hasher,
    )
  }
  async function adopt(value: Awaited<ReturnType<typeof seed>>) {
    const projected = await projection(value)
    const raw: CostLedgerRevision = {
      ...value.ledger,
      id: id(920),
      revisionNo: 2,
      parentRevisionId: value.ledger.id,
      createdAt: projected.line.createdAt,
      lines: [...value.ledger.lines, projected.line],
    }
    const revision = { ...raw, payloadHash: computeTcaRevisionHash(raw) }
    await write(async (ledgers, support) => {
      await support.insertCalculation(projected.calculation, projected.line)
      await ledgers.insertCostLineRevision(projected.line)
      expect(
        await ledgers.saveLedgerRevision(scope, {
          revision,
          expectedRevisionId: value.ledger.id,
          expectedGeneration: 1,
        }),
      ).toBe(true)
    })
    return { ...projected, revision }
  }

  it('formal migrations store a monthly 200k support line and restore all fixed references', async () => {
    const value = await seed()
    const stored = await adopt(value)
    const result = await reader().getCalculation(scope, stored.calculation.id)
    expect(result).toEqual(stored.calculation)
    expect(await reader().findByOutputLine(scope, stored.line.id)).toEqual(result)
    const ledgers = new DrizzleCostLedgerRepository(database.db as unknown as PlatformDatabase)
    expect(await ledgers.getLedgerRevision(scope, value.ledger.id)).toEqual(value.ledger)
    expect(await ledgers.getLedgerRevision(scope, stored.revision.id)).toEqual(stored.revision)
    expect(evaluateCostLedger(value.boundary, stored.revision).total).toMatchObject({
      status: 'calculated',
      value: money('54700000'),
    })
    expect(await reader().getPolicy(scope, value.policy.entityId)).toMatchObject({
      generation: 1,
      currentRevisionId: value.policy.id,
    })
    for (const other of [
      { ...scope, organizationId: SECOND_ORG_ID },
      { ...scope, dataMode: 'customer' as const },
    ]) {
      expect(await reader().getCalculation(other, stored.calculation.id)).toBeNull()
      expect(await reader().getPolicyRevision(other, value.policy.id)).toBeNull()
    }
    const tables = await database.client.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'",
    )
    const latest = expectedMigrations().at(-1)!
    const snapshot = JSON.parse(
      await readFile(`drizzle/meta/${latest.tag.slice(0, 4)}_snapshot.json`, 'utf8'),
    ) as { tables: Record<string, { name: string; schema: string }> }
    expect(tables.rows.map((row) => row.table_name).sort()).toEqual(
      Object.values(snapshot.tables)
        .filter((table) => !table.schema || table.schema === 'public')
        .map((table) => table.name)
        .sort(),
    )
  })

  it('policy corrections preserve old calculations and stale CAS leaves no orphan revision', async () => {
    const value = await seed()
    const stored = await adopt(value)
    const before = await database.client.query(
      'select payload::text from tca_support_charge_calculations where id=$1',
      [stored.calculation.id],
    )
    const raw = {
      ...value.policy,
      id: id(821),
      revisionNo: 2,
      parentRevisionId: value.policy.id,
      createdAt: '2026-10-08T01:00:00Z',
      policy: { ...value.policy.policy, rate: '0.2' },
    }
    const revision = { ...raw, payloadHash: supportChargeRevisionHash(raw) }
    expect(
      await write((_ledgers, support) =>
        support.savePolicyRevision({ revision, expectedRevisionId: null, expectedGeneration: 0 }),
      ),
    ).toBe(false)
    expect(
      (await database.client.query('select id from tca_support_charge_policy_revisions')).rows,
    ).toHaveLength(1)
    expect(
      await write((_ledgers, support) =>
        support.savePolicyRevision({
          revision,
          expectedRevisionId: value.policy.id,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
    expect(await reader().getCalculation(scope, stored.calculation.id)).toEqual(stored.calculation)
    expect(
      await database.client.query(
        'select payload::text from tca_support_charge_calculations where id=$1',
        [stored.calculation.id],
      ),
    ).toEqual(before)
    expect(await reader().getPolicy(scope, value.policy.entityId)).toMatchObject({
      generation: 2,
      currentRevisionId: revision.id,
    })
  })

  it('TC pins the calculation, policy, source ledger and every base hash, and restores them after a policy correction', async () => {
    const value = await seed()
    const stored = await adopt(value)
    const ledgers = new DrizzleCostLedgerRepository(database.db as unknown as PlatformDatabase)
    const supportBindings = await readTcaSupportBindings(reader(), ledgers, stored.revision.lines)
    const scenario = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...scope,
        boundaryRevisionId: value.boundary.id,
        boundaryHash: value.boundary.payloadHash,
        ledgerRevisionId: stored.revision.id,
        ledgerHash: stored.revision.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
      },
    })
    await expect(
      evaluateTca({ input: scenario, boundary: value.boundary, ledger: stored.revision }, hasher),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    const document = await evaluateTca(
      { input: scenario, boundary: value.boundary, ledger: stored.revision, supportBindings },
      hasher,
    )
    expect(document.inputManifest.supportBindings).toEqual([
      {
        lineRevisionId: stored.line.id,
        calculation: { id: stored.calculation.id, hash: stored.calculation.payloadHash },
        formulaVersion: 'support-charge/1',
        boundary: stored.calculation.boundary,
        policy: stored.calculation.policy,
        sourceLedger: stored.calculation.sourceLedger,
        baseLineRevisions: stored.calculation.baseLines,
        dependencyCalculations: [],
        sourceCostLineRevisions: value.ledger.lines.map((line) => ({
          id: line.id,
          hash: line.payloadHash,
        })),
        sourceEvidenceBindings: [],
        sourceProjectionBindings: [],
      },
    ])
    const record = {
      ...scope,
      id: id(930),
      createdBy: USER_ID,
      createdAt: '2026-10-08T00:02:00Z',
      document,
    }
    await database.db.transaction((tx) =>
      new DrizzleTcaEvaluationRepository(tx as unknown as PlatformDatabase, true).insert(record),
    )
    const raw = {
      ...value.policy,
      id: id(831),
      revisionNo: 2,
      parentRevisionId: value.policy.id,
      createdAt: '2026-10-08T01:00:00Z',
      policy: { ...value.policy.policy, rate: '0.5' },
    }
    const correction = { ...raw, payloadHash: supportChargeRevisionHash(raw) }
    expect(
      await write((_ledgers, support) =>
        support.savePolicyRevision({
          revision: correction,
          expectedRevisionId: value.policy.id,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
    const restored = await new DrizzleTcaEvaluationRepository(
      database.db as unknown as PlatformDatabase,
    ).getById(scope, record.id)
    expect(restored?.document).toEqual(document)
    expect(restored?.document.result.total).toEqual({
      status: 'calculated',
      value: { amount: '54700000', currency: 'KRW' },
    })
    const pin = document.inputManifest.supportBindings![0]!
    const alteredManifest = {
      ...document.inputManifest,
      supportBindings: [{ ...pin, policy: { id: correction.id, hash: correction.payloadHash } }],
    }
    const inputHash = await hasher.sha256Hex(canonicalJson(alteredManifest))
    const fingerprint = await hasher.sha256Hex(
      canonicalJson({
        engineVersion: document.engineVersion,
        engineArtifactHash: document.engineArtifactHash,
        policyVersion: document.policyVersion,
        inputHash,
        resultHash: document.resultHash,
      }),
    )
    await expect(
      database.db.transaction((tx) =>
        new DrizzleTcaEvaluationRepository(tx as unknown as PlatformDatabase, true).insert({
          ...record,
          id: id(931),
          document: { ...document, inputManifest: alteredManifest, inputHash, fingerprint },
        }),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })

  it('a tagged output without its fixed proof fails at commit and leaves the original ledger intact', async () => {
    const value = await seed()
    const projected = await projection(value)
    await expect(
      write((ledgers) => ledgers.insertCostLineRevision(projected.line)),
    ).rejects.toThrow()
    expect(
      (
        await database.client.query('select id from tca_cost_line_revisions where id=$1', [
          projected.line.id,
        ])
      ).rows,
    ).toHaveLength(0)
    expect(
      (await database.client.query('select id from tca_support_charge_calculations')).rows,
    ).toHaveLength(0)
    expect(
      await new DrizzleCostLedgerRepository(database.db as unknown as PlatformDatabase).getLedger(
        scope,
        value.ledger.entityId,
      ),
    ).toMatchObject({ generation: 1 })
  })

  it('a self-consistent hash with a different result or foreign boundary cannot be stored', async () => {
    const value = await seed()
    const projected = await projection(value)
    const changed = {
      ...projected.calculation,
      sourceLedger: { ...projected.calculation.sourceLedger, hash: 'f'.repeat(64) },
    }
    changed.payloadHash = supportChargeRevisionHash(changed)
    await expect(
      write((_ledgers, support) => support.insertCalculation(changed, projected.line)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      (await database.client.query('select id from tca_support_charge_calculations')).rows,
    ).toHaveLength(0)
    expect(await reader().getCalculation(scope, projected.calculation.id)).toBeNull()
  })

  it('immutable rows and no-truncate guards protect every support table', async () => {
    const value = await seed()
    const stored = await adopt(value)
    await expect(
      database.client.query(
        'update tca_support_charge_calculations set payload=payload where id=$1',
        [stored.calculation.id],
      ),
    ).rejects.toThrow()
    await expect(
      database.client.query('delete from tca_support_charge_policy_revisions where id=$1', [
        value.policy.id,
      ]),
    ).rejects.toThrow()
    for (const table of [
      'tca_support_charge_policies',
      'tca_support_charge_policy_revisions',
      'tca_support_charge_calculations',
      'tca_support_charge_base_lines',
      'tca_support_charge_dependencies',
    ])
      await expect(database.client.query(`truncate ${table} cascade`)).rejects.toThrow()
  })

  it('strict restore rejects unknown fields even if the stored hash is recomputed consistently', async () => {
    const value = await seed()
    const stored = await adopt(value)
    const raw = { ...serializeSupportChargeCalculation(stored.calculation), hiddenRate: '0.5' }
    const { payloadHash: _oldHash, ...document } = raw
    void _oldHash
    const payloadHash = await hasher.sha256Hex(canonicalJson(document))
    await database.client.query('alter table tca_support_charge_calculations disable trigger user')
    await database.client.query(
      'update tca_support_charge_calculations set payload=$1::jsonb,payload_hash=$2 where id=$3',
      [JSON.stringify({ ...raw, payloadHash }), payloadHash, stored.calculation.id],
    )
    await expect(reader().getCalculation(scope, stored.calculation.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    const ledgers = new DrizzleCostLedgerRepository(database.db as unknown as PlatformDatabase)
    await expect(ledgers.getCostLineRevision(scope, stored.line.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    await expect(ledgers.getLedgerRevision(scope, stored.revision.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })

  it('encrypted backup restores all five support families through actual strict readers', async () => {
    const value = await seed()
    await adopt(value)
    const calculation = vi.spyOn(DrizzleSupportChargeRepository.prototype, 'getCalculation')
    const policy = vi.spyOn(DrizzleSupportChargeRepository.prototype, 'getPolicyRevision')
    const identity = vi.spyOn(DrizzleSupportChargeRepository.prototype, 'getPolicy')
    const passphrase = 'synthetic-local-support-charge-backup-2026'
    const encrypted = await createPgliteBackup(database.client, passphrase)
    const payload = decryptBackup(encrypted, passphrase)
    expect(await restoreBackup(encrypted, passphrase)).toEqual(payload.snapshot)
    expect(calculation).toHaveBeenCalled()
    expect(policy).toHaveBeenCalled()
    expect(identity).toHaveBeenCalled()
    expect(
      payload.snapshot.tables.filter((table) => table.name.startsWith('tca_support_charge_')),
    ).toHaveLength(5)
  })

  it('a backup with self-consistent unknown policy fields is rejected by the strict restore family', async () => {
    const value = await seed()
    await adopt(value)
    const raw = { ...value.policy, hiddenRate: '0.5' }
    const { payloadHash: _oldHash, ...document } = raw
    void _oldHash
    const payloadHash = await hasher.sha256Hex(canonicalJson(document))
    await database.client.query(
      'alter table tca_support_charge_policy_revisions disable trigger user',
    )
    await database.client.query(
      'update tca_support_charge_policy_revisions set payload=$1::jsonb,payload_hash=$2 where id=$3',
      [JSON.stringify({ ...raw, payloadHash }), payloadHash, value.policy.id],
    )
    const passphrase = 'synthetic-local-support-charge-backup-2026'
    const encrypted = await createPgliteBackup(database.client, passphrase)
    await expect(restoreBackup(encrypted, passphrase)).rejects.toThrow()
  })

  it('strict policy restore rejects a changed noncanonical wire value even when normalization would recover the old hash', async () => {
    const value = await seed()
    await database.client.query(
      'alter table tca_support_charge_policy_revisions disable trigger user',
    )
    await database.client.query(
      "update tca_support_charge_policy_revisions set payload=jsonb_set(payload,'{policy,rate}','\"0.100\"'::jsonb) where id=$1",
      [value.policy.id],
    )
    await expect(reader().getPolicyRevision(scope, value.policy.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
})
