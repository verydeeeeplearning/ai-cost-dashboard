import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChangeInput, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import type { RequestContext } from '@/application/platform/request-context'
import { ImportReferenceFile } from '@/application/platform/use-cases/catalog/import-reference-file'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { AutoPublishChangeSet } from '@/application/platform/use-cases/publication/auto-publish-change-set'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { PublishCatalogRelease } from '@/application/platform/use-cases/publication/publish-catalog-release'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import { ValidateChangeSet } from '@/application/platform/use-cases/publication/validate-change-set'
import { WithdrawCatalogRelease } from '@/application/platform/use-cases/publication/withdraw-catalog-release'
import { warningKeyOf } from '@/domain/platform/publication/change-set'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ReferencePriceFileParser } from '@/infrastructure/import/reference-price-file-parser'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import {
  CHANGE_SET_NOW,
  changeSetContext,
  createChangeSetFixture,
  type ChangeSetFixture,
} from '../../../support/change-set-fixture'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

const BASE = '2026-06-workbook'
const HEADER =
  'provider,channel,model_id,dimension,unit_quantity,rate,currency,effective_from,source_ref,region'
/** 리전 10개의 같은 모델 입력 단가다. 대량 변경 규칙(20%)을 넘지 않게 변경할 수 있도록 항목을 10개로 구성한다. */
const csvOf = (rates: readonly string[]) =>
  [
    HEADER,
    ...rates.map(
      (rate, index) =>
        `OpenAI,native_api,gpt-5-4,input_token,1000000,${rate},USD,2026-09-01,https://example.com/p,region-${index}`,
    ),
  ].join('\n')
const BASE_RATES = Array.from({ length: 10 }, () => '2.50')
const SYSTEM: RequestContext = {
  actor: { kind: 'system', source: 'auto_publish_policy' },
  requestId: 'request-auto-publish',
  now: CHANGE_SET_NOW,
}

async function rejected(promise: Promise<unknown>) {
  try {
    await promise
  } catch (cause) {
    return (cause as { code: string }).code
  }
  throw new Error('요청이 거부되지 않았다.')
}

describe('변경 등급 A의 자동 발행(2D 단계 5)', () => {
  let fixture: ChangeSetFixture
  let sourceId: string
  let firstReleaseId: string

  const compilerDeps = () => {
    const source = new DbReleaseDocumentSource(fixture.database.db)
    return {
      compiler: new DocumentReleaseCompiler(source),
      estimator: new EngineImpactEstimator(source, new Sha256Hasher()),
    }
  }
  const autoPublisher = () =>
    new AutoPublishChangeSet({
      ...fixture.deps(),
      ...compilerDeps(),
      requireSeparateApprover: false,
    })

  /** 공개 출처에 가격 파일을 입력하고, 차단 문제가 없는 후보의 변경 입력을 반환한다. */
  async function importRates(rates: readonly string[]): Promise<readonly ChangeInput[]> {
    const importer = new ImportReferenceFile({
      ...fixture.deps(),
      parser: new ReferencePriceFileParser(),
    })
    const prepared = await importer.prepare({
      sourceId,
      format: 'csv',
      fileName: 'prices.csv',
      bytes: new TextEncoder().encode(csvOf(rates)),
    })
    const result = await importer.execute(changeSetContext(), prepared)
    const rows = await fixture.database.client.query<{ id: string; content_hash: string }>(
      `select s.id from staged_records s where s.run_id=$1
        and not (s.issues @> '[{"severity":"blocking"}]')
        order by nullif(regexp_replace(s.row_location,'[^0-9]','','g'),'')::bigint`,
      [result.runId],
    )
    return rows.rows.map((row) => ({ kind: 'candidate', candidateId: row.id }))
  }
  const create = async (changes: readonly ChangeInput[], baseReleaseId: string) =>
    new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      baseReleaseId,
      changes,
    })
  const autoPublish = (changeSet: ChangeSetDto) =>
    autoPublisher().execute(SYSTEM, {
      changeSetId: changeSet.id,
      expectedRevisionId: changeSet.revision.id,
    })
  const head = async () =>
    (
      await fixture.database.client.query<{ current_release_id: string }>(
        "select current_release_id from catalog_release_heads where scope_key='public'",
      )
    ).rows[0]?.current_release_id

  /** 가격 게시자가 리전 10개의 첫 가격을 수동으로 발행한다. */
  async function publishFirst(): Promise<string> {
    const created = await create(await importRates(BASE_RATES), BASE)
    const validator = new ValidateChangeSet({ ...fixture.deps(), ...compilerDeps() })
    const validated = await validator.execute(
      changeSetContext(),
      await validator.prepare(changeSetContext(), {
        changeSetId: created.id,
        expectedRevisionId: created.revision.id,
      }),
    )
    const submitted = await new SubmitChangeSet(fixture.deps()).execute(changeSetContext(), {
      changeSetId: created.id,
      expectedRevisionId: validated.revision.id,
    })
    const approved = await new ApproveChangeSet({
      ...fixture.deps(),
      requireSeparateApprover: false,
    }).execute(changeSetContext(), {
      changeSetId: submitted.id,
      expectedRevisionId: submitted.revision.id,
      contentHash: submitted.revision.contentHash,
      validationHash: submitted.revision.validation!.validationHash,
      acknowledgedWarnings: submitted.revision.validation!.issues.map(warningKeyOf),
    })
    const publisher = new PublishCatalogRelease({ ...fixture.deps(), ...compilerDeps() })
    const request = {
      changeSetId: approved.id,
      expectedRevisionId: approved.revision.id,
      expectedCurrentReleaseId: BASE,
    }
    const published = await publisher.execute(
      changeSetContext(),
      await publisher.prepare(changeSetContext(), request),
    )
    return published.releaseId
  }
  /** 첫 발행 뒤 리전 1개의 단가를 2% 올린 후보다. */
  const smallChange = async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    const inputs = await importRates(rates)
    return create([inputs[0]!], firstReleaseId)
  }

  beforeEach(async () => {
    fixture = await createChangeSetFixture()
    sourceId = randomUUID()
    await fixture.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',true,24)`,
      [sourceId],
    )
    await fixture.database.client.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment')",
      [USER_ID],
    )
    firstReleaseId = await publishFirst()
  })
  afterEach(async () => fixture.database.close())

  it('0010의 검사 조건은 2C의 사용자 승인·발행·감사 자료가 있는 DB에 다시 적용해도 통과한다', async () => {
    // Arrange: 첫 수동 발행으로 사용자 승인, 발행, 가격 개정, 감사 기록이 있다
    const statements = readFileSync('drizzle/0010_auto_publish_policy.sql', 'utf8')
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter((statement) => /^ALTER TABLE "\w+" ADD CONSTRAINT/.test(statement))
    const counts = await fixture.database.client.query<{ approvals: number; manifests: number }>(
      `select (select count(*)::int from catalog_approvals) as approvals,
        (select count(*)::int from catalog_release_manifests where source='publication') as manifests`,
    )

    // Act: 검사 조건을 제거한 뒤 다시 추가하면 PostgreSQL이 기존 행을 모두 검사한다
    for (const statement of statements) {
      const [, table, name] = /^ALTER TABLE "(\w+)" ADD CONSTRAINT "(\w+)"/.exec(statement)!
      await fixture.database.client.exec(
        `ALTER TABLE "${table}" DROP CONSTRAINT "${name}"; ${statement}`,
      )
    }

    // Assert
    expect(statements).toHaveLength(5)
    expect(counts.rows[0]).toEqual({ approvals: 1, manifests: 1 })
  })

  it('출처의 자동 발행 기본값은 꺼져 있고, 허용하지 않은 출처의 A 변경은 발행하지 않는다', async () => {
    // Arrange
    const changeSet = await smallChange()
    const flag = await fixture.database.client.query<{ auto_publish: boolean }>(
      'select auto_publish from catalog_sources where id=$1',
      [sourceId],
    )

    // Act
    const result = await autoPublish(changeSet)

    // Assert
    expect(flag.rows[0]!.auto_publish).toBe(false)
    expect(result).toMatchObject({
      status: 'skipped',
      reason: 'SOURCE_NOT_ALLOWED',
      changeSet: {
        status: 'draft',
        revision: { validation: { classification: { counts: { A: 1 } } } },
      },
    })
    expect(await head()).toBe(firstReleaseId)
  })

  it('허용한 출처의 A 변경은 시스템 정책이 승인·발행하고, 내용 해시가 검증·승인·발행에서 같다', async () => {
    // Arrange
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const changeSet = await smallChange()

    // Act
    const result = await autoPublish(changeSet)

    // Assert
    expect(result).toMatchObject({
      status: 'published',
      publication: { previousReleaseId: firstReleaseId, replayed: false },
    })
    if (result.status !== 'published') throw new Error('발행하지 않았다.')
    expect(await head()).toBe(result.publication.releaseId)
    const approval = await fixture.database.client.query<{
      approver_id: string | null
      approver_source: string
      content_hash: string
      validation_hash: string
    }>(
      'select approver_id, approver_source, content_hash, validation_hash from catalog_approvals where change_set_revision_id=$1',
      [result.changeSet.revision.id],
    )
    expect(approval.rows[0]).toEqual({
      approver_id: null,
      approver_source: 'auto_publish_policy',
      content_hash: changeSet.revision.contentHash,
      validation_hash: result.changeSet.revision.validation!.validationHash,
    })
    expect(result.changeSet.revision.contentHash).toBe(changeSet.revision.contentHash)
    const manifest = await fixture.database.client.query<{
      published_by: string | null
      published_by_source: string
    }>(
      'select published_by, published_by_source from catalog_release_manifests where release_id=$1',
      [result.publication.releaseId],
    )
    expect(manifest.rows[0]).toEqual({
      published_by: null,
      published_by_source: 'auto_publish_policy',
    })
    const audit = await fixture.database.client.query<{
      action: string
      actor_kind: string
      actor_source: string | null
    }>(
      `select action, actor_kind, actor_source from audit_events
        where action in ('catalog.validated','catalog.submitted','catalog.approved','catalog.published')
        order by id desc limit 4`,
    )
    expect(audit.rows.map((row) => [row.action, row.actor_kind, row.actor_source])).toEqual([
      ['catalog.published', 'system', 'auto_publish_policy'],
      ['catalog.approved', 'system', 'auto_publish_policy'],
      ['catalog.submitted', 'system', 'auto_publish_policy'],
      ['catalog.validated', 'system', 'auto_publish_policy'],
    ])
  })

  it('B 변경이 섞이면 발행하지 않고, 사람의 검토를 위해 검증한 초안으로 남긴다', async () => {
    // Arrange
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    rates[1] = '2.80'
    const inputs = await importRates(rates)
    const changeSet = await create([inputs[0]!, inputs[1]!], firstReleaseId)

    // Act
    const result = await autoPublish(changeSet)

    // Assert
    expect(result).toMatchObject({ status: 'skipped', reason: 'NOT_ALL_GRADE_A' })
    expect(await head()).toBe(firstReleaseId)
  })

  it('조직 범위의 변경 세트는 등급과 관계없이 자동 발행하지 않는다', async () => {
    // Arrange
    const orgSource = randomUUID()
    await fixture.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price',$2,$3,'manual_upload','price-file/1',true,24)`,
      [orgSource, 'org:' + ORG_ID.toLowerCase(), ORG_ID],
    )
    const allowOrg = await rejected(
      fixture.database.client.query('update catalog_sources set auto_publish=true where id=$1', [
        orgSource,
      ]),
    )
    const organization = { kind: 'organization', organizationId: ORG_ID } as const
    const created = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: organization,
      baseReleaseId: firstReleaseId,
      contractPolicy: 'contract_then_public',
      changes: [{ kind: 'remove', logicalKey: 'unused', reason: '시험' }],
    })

    // Act
    const code = await rejected(autoPublish(created))

    // Assert
    expect(allowOrg).toBe('23514')
    expect(code).toBe('FORBIDDEN')
  })

  it('두 자동 발행이 같은 기반에서 겹치면 먼저 완료한 발행만 반영하고, 다른 발행은 409 오류(VALIDATION_STALE)다', async () => {
    // Arrange: 두 변경 세트를 같은 현재 버전에서 검증·준비한 뒤 차례로 완료한다
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const first = await smallChange()
    const rates = [...BASE_RATES]
    rates[1] = '2.45'
    const second = await create([(await importRates(rates))[1]!], firstReleaseId)
    const publisher = autoPublisher()
    const preparedFirst = await publisher.prepare(SYSTEM, {
      changeSetId: first.id,
      expectedRevisionId: first.revision.id,
    })
    const preparedSecond = await publisher.prepare(SYSTEM, {
      changeSetId: second.id,
      expectedRevisionId: second.revision.id,
    })

    // Act
    const completed = await publisher.complete(SYSTEM, preparedFirst)
    const code = await rejected(publisher.complete(SYSTEM, preparedSecond))

    // Assert
    expect(completed.status).toBe('published')
    expect(code).toBe('VALIDATION_STALE')
    if (completed.status === 'published') expect(await head()).toBe(completed.publication.releaseId)
  })

  it('자동 발행한 버전을 철회하면 현재 버전이 이전 버전으로 돌아간다', async () => {
    // Arrange
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const result = await autoPublish(await smallChange())
    if (result.status !== 'published') throw new Error('발행하지 않았다.')

    // Act
    const withdrawn = await new WithdrawCatalogRelease(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      releaseId: result.publication.releaseId,
      replacementReleaseId: firstReleaseId,
      reason: '자동 발행 값을 다시 확인한다.',
    })

    // Assert
    expect(withdrawn).toMatchObject({ currentReleaseId: firstReleaseId })
    expect(await head()).toBe(firstReleaseId)
  })

  it('준비한 뒤 출처의 자동 발행 허용을 끄면 시스템 승인이 무효가 되어 발행하지 않고, 검증한 초안으로 남는다', async () => {
    // Arrange
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const changeSet = await smallChange()
    const publisher = autoPublisher()
    const prepared = await publisher.prepare(SYSTEM, {
      changeSetId: changeSet.id,
      expectedRevisionId: changeSet.revision.id,
    })
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=false where id=$1',
      [sourceId],
    )

    // Act
    const code = await rejected(publisher.complete(SYSTEM, prepared))

    // Assert
    expect(code).toBe('APPROVAL_REVOKED')
    expect(await head()).toBe(firstReleaseId)
    const stored = await fixture.database.client.query<{ status: string; approvals: number }>(
      `select s.status, (select count(*)::int from catalog_approvals a
         join catalog_change_set_revisions r on r.id=a.change_set_revision_id
         where r.change_set_id=s.id) as approvals
       from catalog_change_sets s where s.id=$1`,
      [changeSet.id],
    )
    expect(stored.rows[0]).toEqual({ status: 'draft', approvals: 0 })
  })
})
