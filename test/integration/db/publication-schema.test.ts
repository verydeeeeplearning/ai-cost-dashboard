import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const hash = (text: string) => createHash('sha256').update(text).digest('hex')
const ORG_SCOPE = 'org:' + ORG_ID

describe('0008 수집·근거·후보·검토 스키마', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  const query = (sql: string, params: unknown[] = []) => f.database.client.query(sql, params)

  async function source(scopeKey = 'public', organizationId: string | null = null) {
    const id = randomUUID()
    await query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,freshness_hours)
       values ($1,'price',$2,$3,'manual_upload','price-file/1',24)`,
      [id, scopeKey, organizationId],
    )
    return id
  }
  async function run(sourceId: string, scopeKey = 'public', organizationId: string | null = null) {
    const id = randomUUID()
    await query(
      `insert into ingestion_runs (id,source_id,scope_key,organization_id,trigger,dedup_key,parser_version,status,request_id,created_by)
       values ($1,$2,$3,$4,'manual_import',$5,'price-file/1','pending','request-1',$6)`,
      [id, sourceId, scopeKey, organizationId, 'dedup-' + id, USER_ID],
    )
    return id
  }
  async function evidence(
    sourceId: string,
    runId: string,
    bytes = new TextEncoder().encode('provider,rate\nA,1\n'),
    scopeKey = 'public',
    organizationId: string | null = null,
  ) {
    const id = randomUUID()
    await query(
      `insert into source_evidence (id,source_id,run_id,scope_key,organization_id,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
       values ($1,$2,$3,$4,$5,'upload:prices.csv',0,$6,$7,$8,'text/csv',now(),'price-file/1')`,
      [id, sourceId, runId, scopeKey, organizationId, sha256(bytes), bytes, bytes.byteLength],
    )
    return id
  }
  async function candidate(
    sourceId: string,
    runId: string,
    evidenceId: string,
    logicalKey = 'openai:gpt-5:input',
    scopeKey = 'public',
  ) {
    const id = randomUUID()
    await query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,row_location)
       values ($1,$2,$3,$4,$5,'price',$6,$7,'{"rate":"1"}'::jsonb,'행 2')`,
      [id, sourceId, runId, evidenceId, scopeKey, logicalKey, hash(logicalKey)],
    )
    return id
  }
  async function changeSet(candidateIds: string[] = [], validated = true) {
    const setId = randomUUID()
    const revisionId = randomUUID()
    await f.database.client.transaction(async (tx) => {
      await tx.query(
        `insert into catalog_change_sets (id,scope_key,base_release_id,current_revision_id,status,created_by)
         values ($1,'public','2026-06-workbook',$2,'draft',$3)`,
        [setId, revisionId, USER_ID],
      )
      await tx.query(
        `insert into catalog_change_set_revisions (id,change_set_id,scope_key,revision_number,normalized_changes,candidate_ids,content_hash,validation,validation_hash,created_by)
         values ($1,$2,'public',1,'[]'::jsonb,$3::uuid[],$4,$5::jsonb,$6,$7)`,
        [
          revisionId,
          setId,
          candidateIds,
          hash('changes'),
          validated ? '{"blockingIssues":[]}' : null,
          validated ? hash('validation') : null,
          USER_ID,
        ],
      )
      for (const candidateId of candidateIds)
        await tx.query(
          `insert into catalog_change_set_candidates (change_set_revision_id,candidate_id,scope_key) values ($1,$2,'public')`,
          [revisionId, candidateId],
        )
    })
    return { setId, revisionId }
  }

  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f?.database.close())

  it('원문 근거는 바이트 수와 SHA-256이 원문과 같아야 한다', async () => {
    // Arrange
    const sourceId = await source()
    const runId = await run(sourceId)
    const bytes = new TextEncoder().encode('a,b\n1,2\n')
    const insert = (rawHash: string, length: number) =>
      query(
        `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
         values ($1,$2,$3,'public','upload:a.csv',0,$4,$5,$6,'text/csv',now(),'price-file/1')`,
        [randomUUID(), sourceId, runId, rawHash, bytes, length],
      )

    // Act and Assert
    await expect(insert(sha256(bytes), bytes.byteLength + 1)).rejects.toMatchObject({
      code: '23514',
    })
    await expect(insert('b'.repeat(64), bytes.byteLength)).rejects.toMatchObject({
      code: '23514',
    })
    await expect(insert(sha256(bytes), bytes.byteLength)).resolves.toBeDefined()
    const stored = await query('select raw_bytes from source_evidence where run_id=$1', [runId])
    expect(Buffer.from((stored.rows[0] as { raw_bytes: Uint8Array }).raw_bytes)).toEqual(
      Buffer.from(bytes),
    )
  })

  it('원문 위치에는 인증 쿼리나 사용자 정보가 있는 주소를 저장하지 않는다', async () => {
    // Arrange
    const sourceId = await source()
    const runId = await run(sourceId)
    const bytes = new TextEncoder().encode('{}')
    const insert = (url: string) =>
      query(
        `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
         values ($1,$2,$3,'public',$4,0,$5,$6,2,'application/json',now(),'price-file/1')`,
        [randomUUID(), sourceId, runId, url, sha256(bytes), bytes],
      )

    // Act and Assert
    await expect(insert('https://api.example.com/prices?api_key=secret')).rejects.toMatchObject({
      code: '23514',
    })
    await expect(insert('https://user:pass@example.com/prices')).rejects.toMatchObject({
      code: '23514',
    })
    await expect(insert('https://example.com/prices')).resolves.toBeDefined()
  })

  it('조직 범위의 실행·근거는 조직 ID와 범위 키가 일치해야 하고, 다른 조직의 출처를 사용할 수 없다', async () => {
    // Arrange
    const sourceId = await source(ORG_SCOPE, ORG_ID)

    // Act and Assert
    await expect(run(sourceId, 'org:' + SECOND_ORG_ID, SECOND_ORG_ID)).rejects.toMatchObject({
      code: '23503',
    })
    await expect(run(sourceId, ORG_SCOPE, SECOND_ORG_ID)).rejects.toMatchObject({
      code: '23514',
    })
    await expect(run(sourceId, 'public', null)).rejects.toMatchObject({ code: '23503' })
    await expect(run(sourceId, ORG_SCOPE, ORG_ID)).resolves.toMatch(/^[0-9a-f-]{36}$/)
  })

  it('같은 실행의 같은 종류·논리 키·내용의 후보는 중복 저장하지 않고, 후보는 상태만 바꿀 수 있다', async () => {
    // Arrange
    const sourceId = await source()
    const runId = await run(sourceId)
    const evidenceId = await evidence(sourceId, runId)
    const candidateId = await candidate(sourceId, runId, evidenceId)
    const otherRun = await run(sourceId)
    const otherEvidence = await evidence(sourceId, otherRun)

    // Act and Assert
    await expect(candidate(sourceId, runId, evidenceId)).rejects.toMatchObject({ code: '23505' })
    // 다른 실행의 같은 행은 그 실행의 원문 근거를 가진 새 후보다.
    await expect(candidate(sourceId, otherRun, otherEvidence)).resolves.toMatch(/^[0-9a-f-]{36}$/)
    await expect(
      query(`update staged_records set payload='{"rate":"2"}'::jsonb where id=$1`, [candidateId]),
    ).rejects.toMatchObject({ code: 'P0001' })
    await expect(
      query(`update staged_records set state='included' where id=$1`, [candidateId]),
    ).resolves.toBeDefined()
    await expect(query('delete from staged_records')).rejects.toMatchObject({ code: 'P0001' })
  })

  it('후보의 근거는 같은 수집 실행에 속해야 한다', async () => {
    // Arrange
    const sourceId = await source()
    const firstRun = await run(sourceId)
    const secondRun = await run(sourceId)
    const evidenceId = await evidence(sourceId, firstRun)

    // Act and Assert
    await expect(candidate(sourceId, secondRun, evidenceId)).rejects.toMatchObject({
      code: '23514',
    })
  })

  it.each([
    ['source_evidence', "content_type='text/plain'"],
    ['catalog_change_set_revisions', "normalized_changes='[1]'::jsonb"],
    ['catalog_approvals', "comment='변경'"],
  ])('%s의 수정·삭제·전체 삭제를 거부한다', async (table, assignment) => {
    // Arrange
    const sourceId = await source()
    const runId = await run(sourceId)
    await evidence(sourceId, runId)
    const { revisionId } = await changeSet()
    await query(
      `insert into catalog_approvals (id,change_set_revision_id,scope_key,approver_id,content_hash,validation_hash)
       values ($1,$2,'public',$3,$4,$5)`,
      [randomUUID(), revisionId, USER_ID, hash('changes'), hash('validation')],
    )

    // Act and Assert
    await expect(query(`update ${table} set ${assignment}`)).rejects.toMatchObject({
      code: 'P0001',
    })
    await expect(query(`delete from ${table}`)).rejects.toMatchObject({ code: 'P0001' })
    await expect(query(`truncate ${table} cascade`)).rejects.toMatchObject({ code: 'P0001' })
  })

  it('수집 실행은 진행 열만 바꾸고, 완료한 실행을 다시 진행 상태로 되돌리지 않는다', async () => {
    // Arrange
    const runId = await run(await source())

    // Act and Assert
    await expect(
      query(`update ingestion_runs set dedup_key='changed' where id=$1`, [runId]),
    ).rejects.toMatchObject({ code: 'P0001' })
    await query(
      `update ingestion_runs set status='completed', finished_at=now(), record_count=3 where id=$1`,
      [runId],
    )
    await expect(
      query(`update ingestion_runs set status='running', finished_at=null where id=$1`, [runId]),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      query(`update ingestion_runs set status='completed' , finished_at=null where id=$1`, [runId]),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('변경 개정의 후보 목록과 연결 행이 다르면 트랜잭션을 확정하지 못한다', async () => {
    // Arrange
    const sourceId = await source()
    const runId = await run(sourceId)
    const evidenceId = await evidence(sourceId, runId)
    const first = await candidate(sourceId, runId, evidenceId, 'a:input')
    const second = await candidate(sourceId, runId, evidenceId, 'b:input')

    // Act and Assert
    await expect(
      f.database.client.transaction(async (tx) => {
        const setId = randomUUID()
        const revisionId = randomUUID()
        await tx.query(
          `insert into catalog_change_sets (id,scope_key,base_release_id,current_revision_id,status,created_by)
           values ($1,'public','2026-06-workbook',$2,'draft',$3)`,
          [setId, revisionId, USER_ID],
        )
        await tx.query(
          `insert into catalog_change_set_revisions (id,change_set_id,scope_key,revision_number,normalized_changes,candidate_ids,content_hash,created_by)
           values ($1,$2,'public',1,'[]'::jsonb,$3::uuid[],$4,$5)`,
          [revisionId, setId, [first, second], hash('changes'), USER_ID],
        )
        await tx.query(
          `insert into catalog_change_set_candidates (change_set_revision_id,candidate_id,scope_key) values ($1,$2,'public')`,
          [revisionId, first],
        )
      }),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(changeSet([first, second])).resolves.toBeDefined()
  })

  it('변경 세트의 현재 개정은 같은 변경 세트의 개정이어야 하고, 헤더는 상태·현재 개정만 바꿀 수 있다', async () => {
    // Arrange
    const first = await changeSet()
    const second = await changeSet()

    // Act and Assert
    await expect(
      query(`update catalog_change_sets set current_revision_id=$1 where id=$2`, [
        second.revisionId,
        first.setId,
      ]),
    ).rejects.toMatchObject({ code: '23503' })
    await expect(
      query(
        `update catalog_change_sets set base_release_id='2026-06-workbook', note='변경' where id=$1`,
        [first.setId],
      ),
    ).rejects.toMatchObject({ code: 'P0001' })
    await expect(
      query(`update catalog_change_sets set status='in_review', updated_at=now() where id=$1`, [
        first.setId,
      ]),
    ).resolves.toBeDefined()
    await expect(query('delete from catalog_change_sets')).rejects.toMatchObject({
      code: 'P0001',
    })
  })

  it('조직 변경 세트는 공개 기반과 계약 정책이 필요하고, 다른 조직의 계약을 기반으로 사용할 수 없다', async () => {
    // Arrange
    const insert = (scopeKey: string, organizationId: string | null, policy: string | null) =>
      f.database.client.transaction(async (tx) => {
        const setId = randomUUID()
        await tx.query(
          `insert into catalog_change_sets (id,scope_key,organization_id,base_release_id,base_public_release_id,contract_policy,status,created_by)
           values ($1,$2,$3,'2026-06-workbook',$4,$5,'draft',$6)`,
          [
            setId,
            scopeKey,
            organizationId,
            policy === null ? null : '2026-06-workbook',
            policy,
            USER_ID,
          ],
        )
      })

    // Act and Assert
    await expect(insert(ORG_SCOPE, ORG_ID, null)).rejects.toMatchObject({ code: '23514' })
    await expect(insert('public', null, 'contract_required')).rejects.toMatchObject({
      code: '23514',
    })
    await expect(insert(ORG_SCOPE, ORG_ID, 'contract_required')).resolves.toBeUndefined()
  })

  it('승인은 검증한 개정의 내용·검증 해시와 같아야 하고, 같은 개정·해시의 승인은 1개다', async () => {
    // Arrange
    const unvalidated = await changeSet([], false)
    const validated = await changeSet()
    const approve = (revisionId: string, contentHash: string, validationHash: string) =>
      query(
        `insert into catalog_approvals (id,change_set_revision_id,scope_key,approver_id,content_hash,validation_hash)
         values ($1,$2,'public',$3,$4,$5)`,
        [randomUUID(), revisionId, USER_ID, contentHash, validationHash],
      )

    // Act and Assert
    await expect(
      approve(unvalidated.revisionId, hash('changes'), hash('validation')),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      approve(validated.revisionId, hash('other'), hash('validation')),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      approve(validated.revisionId, hash('changes'), hash('validation')),
    ).resolves.toBeDefined()
    await expect(
      approve(validated.revisionId, hash('changes'), hash('validation')),
    ).rejects.toMatchObject({ code: '23505' })
  })

  it('조직 근거는 공개 개정에 연결할 수 없고, 개정이 기록한 근거만 연결한다', async () => {
    // Arrange
    const orgSource = await source(ORG_SCOPE, ORG_ID)
    const orgRun = await run(orgSource, ORG_SCOPE, ORG_ID)
    const orgEvidence = await evidence(
      orgSource,
      orgRun,
      new TextEncoder().encode('org'),
      ORG_SCOPE,
      ORG_ID,
    )
    const publicSource = await source()
    const publicRun = await run(publicSource)
    const publicEvidence = await evidence(publicSource, publicRun)
    const revision = async (scopeKey: string, evidenceIds: string[]) => {
      const id = randomUUID()
      await query(
        `insert into reference_revisions (id,scope,organization_id,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
         values ($1,$2,$3,$4,'infrastructure',$5,1,'{}'::jsonb,$6,$7::uuid[],$8)`,
        [
          id,
          scopeKey === 'public' ? 'public' : 'organization',
          scopeKey === 'public' ? null : ORG_ID,
          scopeKey,
          'key-' + id,
          hash(id),
          evidenceIds,
          USER_ID,
        ],
      )
      return id
    }
    const link = (revisionId: string, evidenceId: string, scopeKey: string) =>
      query(
        `insert into reference_revision_evidence (revision_id,evidence_id,scope_key,organization_id) values ($1,$2,$3,$4)`,
        [revisionId, evidenceId, scopeKey, scopeKey === 'public' ? null : ORG_ID],
      )
    const publicRevision = await revision('public', [orgEvidence, publicEvidence])
    const orgRevision = await revision(ORG_SCOPE, [publicEvidence])

    // Act and Assert
    await expect(link(publicRevision, orgEvidence, 'public')).rejects.toMatchObject({
      code: '23514',
    })
    await expect(link(orgRevision, orgEvidence, ORG_SCOPE)).rejects.toMatchObject({
      code: '23514',
    })
    await expect(link(publicRevision, publicEvidence, 'public')).resolves.toBeDefined()
    await expect(link(orgRevision, publicEvidence, ORG_SCOPE)).resolves.toBeDefined()
  })

  it('정상 발행 manifest는 존재하는 승인과 변경 개정을 참조해야 한다', async () => {
    // Act and Assert
    await expect(
      f.database.client.transaction(async (tx) => {
        await tx.query(
          `insert into reference_releases (id,scope,title,currency,price_as_of,verification,content,content_hash,loaded_by_source)
           values ('manifest-fk','public','확인','USD','2026-09','unverified','{}',$1,'publication')`,
          ['a'.repeat(64)],
        )
        await tx.query(
          `insert into catalog_release_manifests (release_id,scope_key,source,change_set_revision_id,approval_id,manifest,content_hash,published_by)
           values ('manifest-fk','public','publication',$1,$2,$3::jsonb,$4,$5)`,
          [
            randomUUID(),
            randomUUID(),
            JSON.stringify({
              schemaVersion: 1,
              releaseHash: 'a'.repeat(64),
              catalogHash: 'a'.repeat(64),
              referenceRevisionIds: [],
            }),
            'a'.repeat(64),
            USER_ID,
          ],
        )
      }),
    ).rejects.toMatchObject({ code: '23503' })
  })
})
