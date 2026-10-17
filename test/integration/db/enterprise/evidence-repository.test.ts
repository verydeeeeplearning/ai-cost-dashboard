import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sql, type SQL } from 'drizzle-orm'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertEnterpriseSourcePublication } from '@/domain/enterprise/source-rights'
import { DrizzleEnterpriseEvidenceRepository } from '@/infrastructure/db/repositories/enterprise-evidence-repository'
import { DrizzleEnterpriseEvidenceAccessReader } from '@/infrastructure/db/repositories/enterprise-evidence-access-reader'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { seedPlatformIdentity, ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import {
  evidenceAvailable,
  evidenceBytes,
  evidenceCapture,
  evidenceContext,
  evidenceIdentity,
  evidenceRevision,
  evidenceRights,
  evidenceSource,
  evidenceId,
  fixedEvidenceRevision,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { Actor } from '@/domain/platform/access/authorize'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import { prepareReadonlyEvidenceSourceBatch } from '@/infrastructure/db/readonly-evidence-source-batch'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import { enterpriseEvidenceSourceSchema } from '@/infrastructure/persistence/enterprise-evidence-schema'

describe('전사 출처·원문·권리의 고정 저장과 현재 제한', () => {
  let db: TestDatabase
  beforeEach(async () => {
    db = await createTestDatabase()
    await seedPlatformIdentity(db)
  })
  afterEach(async () => db?.close())
  const write = <T>(work: (repo: DrizzleEnterpriseEvidenceRepository) => Promise<T>) =>
    db.db.transaction((tx) =>
      work(new DrizzleEnterpriseEvidenceRepository(tx as unknown as PlatformDatabase, true)),
    )
  const seed = () =>
    write(async (repo) => {
      await repo.insertSource(evidenceIdentity)
      await repo.saveSourceRevision(evidenceContext, {
        revision: evidenceSource,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.saveRightsRevision(evidenceContext, {
        revision: evidenceRights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.saveSourceState(evidenceContext, {
        revision: evidenceAvailable,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.insertCapture(evidenceCapture, evidenceBytes)
      await repo.insertEvidence(evidenceRevision)
    })
  it('읽기 snapshot의 일괄 원시 자료를 기존 검증으로 읽으며 새 snapshot은 다시 검사합니다', async () => {
    await seed()
    const read = async (repo: DrizzleEnterpriseEvidenceRepository) => ({
      source: await repo.getSourceRevision(evidenceContext, evidenceSource.id),
      rights: await repo.getRightsRevision(evidenceContext, evidenceRights.id),
      state: await repo.getSourceState(evidenceContext, evidenceAvailable.id),
      control: await repo.getSourceControl(evidenceContext, evidenceSource.id),
    })
    const expected = await read(
      new DrizzleEnterpriseEvidenceRepository(db.db as unknown as PlatformDatabase),
    )
    const parser = vi.spyOn(enterpriseEvidenceSourceSchema, 'safeParse')
    try {
      for (let run = 0; run < 2; run++) {
        await db.db.transaction(async (tx) => {
          await tx.execute(sql`set transaction isolation level repeatable read read only`)
          const execute = vi.fn((statement: SQL) => tx.execute(statement))
          const snapshot = createReadonlyQuerySnapshot({ execute } as unknown as PlatformDatabase)
          try {
            await prepareReadonlyEvidenceSourceBatch(snapshot.database, [
              {
                scopeKey: enterpriseEvidenceScopeKey(evidenceContext),
                sourceRevisionId: evidenceSource.id,
                rightsRevisionId: evidenceRights.id,
                sourceStateRevisionId: evidenceAvailable.id,
              },
            ])
            expect(execute).toHaveBeenCalledTimes(4)
            const repo = new DrizzleEnterpriseEvidenceRepository(snapshot.database)
            expect(await read(repo)).toEqual(expected)
            expect(await read(repo)).toEqual(expected)
            expect(execute).toHaveBeenCalledTimes(4)
          } finally {
            snapshot.close()
          }
        })
        expect(parser).toHaveBeenCalledTimes(run + 1)
      }
    } finally {
      parser.mockRestore()
    }
  })
  it('일괄 준비는 손상된 payload를 먼저 해석하지 않고 실제 소비 때 무결성 오류를 냅니다', async () => {
    await seed()
    const execute = vi.fn(async (statement: SQL) => {
      const result = await db.db.execute(statement)
      return {
        ...result,
        rows: result.rows.map((row) =>
          row.id === evidenceSource.id ? { ...row, payload: { invalid: true } } : row,
        ),
      }
    })
    const snapshot = createReadonlyQuerySnapshot({ execute } as unknown as PlatformDatabase)
    try {
      await expect(
        prepareReadonlyEvidenceSourceBatch(snapshot.database, [
          {
            scopeKey: enterpriseEvidenceScopeKey(evidenceContext),
            sourceRevisionId: evidenceSource.id,
          },
        ]),
      ).resolves.toBeUndefined()
      await expect(
        new DrizzleEnterpriseEvidenceRepository(snapshot.database).getSourceRevision(
          evidenceContext,
          evidenceSource.id,
        ),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    } finally {
      snapshot.close()
    }
  })
  it('기존 공개 원문을 복제하지 않고 실제 원문·정규화 고정 개정에 연결한다', async () => {
    const catalogId = evidenceId(2401),
      runId = evidenceId(2402),
      rawId = evidenceId(2403),
      referenceId = evidenceId(2404),
      context = { scope: 'public' as const },
      location = 'https://fixture.invalid/price'
    const rawHash = createHash('sha256').update(evidenceBytes).digest('hex'),
      price = { rate: '5000000', unitQuantity: '1', currency: 'KRW' }
    await db.client.query(
      "insert into catalog_sources(id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours) values($1,'price','public',null,'fixture','fixture/1',false,24)",
      [catalogId],
    )
    await db.client.query(
      "insert into ingestion_runs(id,source_id,scope_key,trigger,dedup_key,parser_version,status,finished_at,request_id,created_by) values($1,$2,'public','manual_import','evidence-fixture','fixture/1','completed',$3,'fixture',$4)",
      [runId, catalogId, EVIDENCE_TIME, USER_ID],
    )
    await db.client.query(
      "insert into source_evidence(id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version) values($1,$2,$3,'public',$4,0,$5,$6,$7,'text/plain',$8,'fixture/1')",
      [
        rawId,
        catalogId,
        runId,
        location,
        rawHash,
        evidenceBytes,
        evidenceBytes.byteLength,
        EVIDENCE_TIME,
      ],
    )
    await db.client.query(
      "insert into reference_revisions(id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by) values($1,'public','public','price','price:fixture',1,$2::jsonb,$3,array[$4]::uuid[],$5)",
      [
        referenceId,
        JSON.stringify(price),
        createHash('sha256').update(canonicalJson(price)).digest('hex'),
        rawId,
        USER_ID,
      ],
    )
    await db.client.query(
      "insert into reference_revision_evidence(revision_id,evidence_id,scope_key) values($1,$2,'public')",
      [referenceId, rawId],
    )
    const source = fixedEvidenceRevision({
      ...evidenceSource,
      context,
      sourceKind: 'official_price' as const,
      sourceLocation: location,
      accessMethod: 'existing_catalog' as const,
      catalogSourceId: catalogId,
    })
    const rights = fixedEvidenceRevision({ ...evidenceRights, sourceKind: source.sourceKind })
    const available = fixedEvidenceRevision({ ...evidenceAvailable, context })
    if (evidenceCapture.capture.mode !== 'stored') throw new Error('stored fixture')
    const capture = fixedEvidenceRevision({
      ...evidenceCapture,
      context,
      capture: {
        ...evidenceCapture.capture,
        sourceLocation: location,
        storageLocation: `catalog:${rawId}`,
      },
      storage: { kind: 'catalog' as const, evidenceId: rawId },
    })
    const revision = fixedEvidenceRevision({
      ...evidenceRevision,
      context,
      provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
      referenceRevisionId: referenceId,
    })
    await write(async (repo) => {
      await repo.insertSource({ ...evidenceIdentity, context })
      await repo.saveSourceRevision(context, {
        revision: source,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.saveRightsRevision(context, {
        revision: rights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.saveSourceState(context, {
        revision: available,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.insertCapture(capture, null)
      await repo.insertEvidence(revision)
    })
    const repo = new DrizzleEnterpriseEvidenceRepository(db.db as unknown as PlatformDatabase)
    expect(await repo.getEvidence(context, revision.id)).toEqual(revision)
    expect(
      (await db.client.query('select * from enterprise_evidence_raw_blobs')).rows,
    ).toHaveLength(0)
    expect(() => assertEnterpriseSourcePublication(rights, EVIDENCE_TIME)).toThrow()
    const withdrawn = fixedEvidenceRevision({
      ...available,
      id: evidenceId(2405),
      revisionNo: 2,
      parentRevisionId: available.id,
      state: 'withdrawn' as const,
      reasonCode: 'FIXTURE_WITHDRAWN',
    })
    await write((repo) =>
      repo.saveSourceState(context, {
        revision: withdrawn,
        expectedRevisionId: available.id,
        expectedGeneration: 1,
      }),
    )
    await expect(
      repo.requireCurrentRights(context, source.id, ['internal_report'], EVIDENCE_TIME),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(
      (await db.client.query('select payload from reference_revisions where id=$1', [referenceId]))
        .rows[0],
    ).toEqual({ payload: price })
  })
  it('정정은 새 source 개정과 후속 상태를 남기고 이전 근거를 덮어쓰지 않는다', async () => {
    await seed()
    const corrected = fixedEvidenceRevision({
      ...evidenceSource,
      id: evidenceId(2410),
      revisionNo: 2,
      parentRevisionId: evidenceSource.id,
      sourceSchemaVersion: 'fixture/2',
    })
    await write(async (repo) => {
      expect(
        await repo.saveSourceRevision(evidenceContext, {
          revision: corrected,
          expectedRevisionId: evidenceSource.id,
          expectedGeneration: 1,
        }),
      ).toBe(true)
      await repo.saveSourceState(evidenceContext, {
        revision: fixedEvidenceRevision({
          ...evidenceAvailable,
          id: evidenceId(2411),
          revisionNo: 2,
          parentRevisionId: evidenceAvailable.id,
          state: 'superseded',
          replacementRevisionId: corrected.id,
          reasonCode: 'FIXTURE_CORRECTED',
        }),
        expectedRevisionId: evidenceAvailable.id,
        expectedGeneration: 1,
      })
    })
    const repo = new DrizzleEnterpriseEvidenceRepository(db.db as unknown as PlatformDatabase)
    expect(await repo.getSourceRevision(evidenceContext, evidenceSource.id)).toEqual(evidenceSource)
    expect(await repo.getSourceControl(evidenceContext, corrected.id)).toMatchObject({
      state: 'unconfirmed',
      rightsGeneration: 0,
    })
    expect(await repo.getEvidence(evidenceContext, evidenceRevision.id)).toEqual(evidenceRevision)
    await expect(
      repo.requireCurrentRights(evidenceContext, evidenceSource.id, ['read'], EVIDENCE_TIME),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
  })
  it('새 출처는 미확인이며 실제 bytes hash·길이·합성 상태를 왕복한다', async () => {
    await write(async (repo) => {
      await repo.insertSource(evidenceIdentity)
      await repo.saveSourceRevision(evidenceContext, {
        revision: evidenceSource,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    const repo = new DrizzleEnterpriseEvidenceRepository(db.db as unknown as PlatformDatabase)
    expect(await repo.getSourceControl(evidenceContext, evidenceSource.id)).toMatchObject({
      state: 'unconfirmed',
      rightsGeneration: 0,
      currentRightsRevisionId: null,
    })
    await expect(
      repo.requireCurrentRights(evidenceContext, evidenceSource.id, ['read'], EVIDENCE_TIME),
    ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
    await write(async (repo) => {
      await repo.saveRightsRevision(evidenceContext, {
        revision: evidenceRights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.saveSourceState(evidenceContext, {
        revision: evidenceAvailable,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.insertCapture(evidenceCapture, evidenceBytes)
      await repo.insertEvidence(evidenceRevision)
    })
    expect(await repo.getEvidence(evidenceContext, evidenceRevision.id)).toEqual(evidenceRevision)
    expect(await repo.readCaptureBytes(evidenceContext, evidenceCapture.id, EVIDENCE_TIME)).toEqual(
      evidenceBytes,
    )
  })
  it('철회·만료는 새 이용만 막고 고정 원문·근거 hash를 바꾸지 않는다', async () => {
    await seed()
    const repo = new DrizzleEnterpriseEvidenceRepository(db.db as unknown as PlatformDatabase),
      before = await repo.getEvidence(evidenceContext, evidenceRevision.id)
    const withdrawn = fixedEvidenceRevision({
      ...evidenceAvailable,
      id: evidenceId(2111),
      revisionNo: 2,
      parentRevisionId: evidenceAvailable.id,
      state: 'withdrawn' as const,
      reasonCode: 'FIXTURE_WITHDRAWN',
    })
    await write((repo) =>
      repo.saveSourceState(evidenceContext, {
        revision: withdrawn,
        expectedRevisionId: evidenceAvailable.id,
        expectedGeneration: 1,
      }),
    )
    expect(await repo.getEvidence(evidenceContext, evidenceRevision.id)).toEqual(before)
    await expect(
      repo.requireCurrentRights(
        evidenceContext,
        evidenceSource.id,
        ['internal_report'],
        EVIDENCE_TIME,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    await expect(
      repo.readCaptureBytes(evidenceContext, evidenceCapture.id, EVIDENCE_TIME),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
  })
  it('권리 최신 head의 만료·denied를 과거 allowed 라벨로 우회하지 않는다', async () => {
    await seed()
    const repo = new DrizzleEnterpriseEvidenceRepository(db.db as unknown as PlatformDatabase)
    const expired = fixedEvidenceRevision({
      ...evidenceRights,
      id: evidenceId(2112),
      revisionNo: 2,
      parentRevisionId: evidenceRights.id,
      validUntil: '2026-10-08T00:00:00Z',
    })
    expect(
      await write((repo) =>
        repo.saveRightsRevision(evidenceContext, {
          revision: expired,
          expectedRevisionId: evidenceRights.id,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
    await expect(
      repo.requireCurrentRights(
        evidenceContext,
        evidenceSource.id,
        ['process'],
        '2026-10-09T00:00:00Z',
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(await repo.getRightsRevision(evidenceContext, evidenceRights.id)).toEqual(evidenceRights)
  })
  it('권리·source head CAS 실패는 새 개정 INSERT0이다', async () => {
    await seed()
    const next = fixedEvidenceRevision({
      ...evidenceRights,
      id: evidenceId(2113),
      revisionNo: 2,
      parentRevisionId: evidenceRights.id,
    })
    expect(
      await write((repo) =>
        repo.saveRightsRevision(evidenceContext, {
          revision: next,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).toBe(false)
    expect(
      (await db.client.query('select * from enterprise_evidence_rights_revisions')).rows,
    ).toHaveLength(1)
    const source = fixedEvidenceRevision({
      ...evidenceSource,
      id: evidenceId(2114),
      revisionNo: 2,
      parentRevisionId: evidenceSource.id,
    })
    expect(
      await write((repo) =>
        repo.saveSourceRevision(evidenceContext, {
          revision: source,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).toBe(false)
    expect(
      (await db.client.query('select * from enterprise_evidence_source_revisions')).rows,
    ).toHaveLength(1)
  })
  it('같은 scope의 원문은 한 번만 저장하고 다른 조직·mode 읽기를 숨긴다', async () => {
    await seed()
    await write((repo) =>
      repo.insertCapture(
        fixedEvidenceRevision({
          ...evidenceCapture,
          id: evidenceId(2115),
          entityId: evidenceId(2116),
        }),
        evidenceBytes,
      ),
    )
    expect(
      (await db.client.query('select * from enterprise_evidence_raw_blobs')).rows,
    ).toHaveLength(1)
    const repo = new DrizzleEnterpriseEvidenceRepository(db.db as unknown as PlatformDatabase)
    for (const context of [
      {
        scope: 'organization' as const,
        organizationId: SECOND_ORG_ID,
        dataMode: 'customer' as const,
      },
      { scope: 'organization' as const, organizationId: ORG_ID, dataMode: 'demo' as const },
      { scope: 'public' as const },
    ])
      expect(await repo.getEvidence(context, evidenceRevision.id)).toBeNull()
  })
  it('link_only는 미확인 권리로 참고를 남기며 원문 hash를 만들지 않는다', async () => {
    await write(async (repo) => {
      await repo.insertSource(evidenceIdentity)
      await repo.saveSourceRevision(evidenceContext, {
        revision: evidenceSource,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      const permissions = {
        read: 'unconfirmed',
        store: 'unconfirmed',
        process: 'unconfirmed',
        internal_report: 'unconfirmed',
        external_report: 'unconfirmed',
        redistribute: 'unconfirmed',
      } as const
      const rights = fixedEvidenceRevision({
        ...evidenceRights,
        checkedAt: null,
        evidenceLocation: null,
        permissions,
      })
      await repo.saveRightsRevision(evidenceContext, {
        revision: rights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      const link = fixedEvidenceRevision({
        ...evidenceCapture,
        capture: {
          mode: 'link_only' as const,
          sourceLocation: evidenceSource.sourceLocation,
          bodyStored: false as const,
          rawBytesHash: null,
          capturedAt: null,
        },
        storage: { kind: 'none' as const },
      })
      await repo.insertCapture(link, null)
      expect(await repo.getCapture(evidenceContext, link.id)).toEqual(link)
      const reference = fixedEvidenceRevision({
        ...evidenceRevision,
        obtainedBy: 'unknown' as const,
        originalUnit: null,
      })
      await repo.insertEvidence(reference)
      expect(await repo.getEvidence(evidenceContext, reference.id)).toEqual(reference)
    })
    expect(
      (await db.client.query('select * from enterprise_evidence_raw_blobs')).rows,
    ).toHaveLength(0)
  })
  it('가짜 hash·과거 UPDATE·head generation 조작을 거부한다', async () => {
    await seed()
    if (evidenceCapture.capture.mode !== 'stored') throw new Error('stored fixture')
    const wrong = fixedEvidenceRevision({
      ...evidenceCapture,
      id: evidenceId(2117),
      entityId: evidenceId(2118),
      capture: { ...evidenceCapture.capture, rawBytesHash: 'f'.repeat(64) },
    })
    await expect(write((repo) => repo.insertCapture(wrong, evidenceBytes))).rejects.toThrow()
    await expect(
      db.client.query(
        'update enterprise_evidence_revisions set payload=payload||\'{"secret":1}\'::jsonb where id=$1',
        [evidenceRevision.id],
      ),
    ).rejects.toThrow()
    await expect(
      db.client.query(
        'update enterprise_evidence_source_controls set rights_generation=20 where source_revision_id=$1',
        [evidenceSource.id],
      ),
    ).rejects.toThrow()
  })
  it('오래된 actor의 관리자·발행자 라벨은 현재 권리 검토를 허용하지 않는다', async () => {
    const actor: Actor = {
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: null,
      memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
      platformRoles: ['price_publisher'],
    }
    await db.client.query(
      "update memberships set roles=array['editor']::text[] where user_id=$1 and organization_id=$2",
      [USER_ID, ORG_ID],
    )
    await expect(
      db.db.transaction((tx) =>
        new DrizzleEnterpriseEvidenceAccessReader(
          tx as unknown as PlatformDatabase,
          true,
        ).requireEvidenceWrite(actor, evidenceContext),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      db.db.transaction((tx) =>
        new DrizzleEnterpriseEvidenceAccessReader(
          tx as unknown as PlatformDatabase,
          true,
        ).requireEvidenceWrite(actor, { scope: 'public' }),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
