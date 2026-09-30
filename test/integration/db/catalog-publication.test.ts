import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChangeInput, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { PublishCatalogRelease } from '@/application/platform/use-cases/publication/publish-catalog-release'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import { ValidateChangeSet } from '@/application/platform/use-cases/publication/validate-change-set'
import { WithdrawCatalogRelease } from '@/application/platform/use-cases/publication/withdraw-catalog-release'
import type { Actor } from '@/domain/platform/access/authorize'
import { warningKeyOf } from '@/domain/platform/publication/change-set'
import { DbCatalogPublicationRepository } from '@/infrastructure/db/repositories/db-catalog-publication-repository'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import {
  changeSetContext,
  createChangeSetFixture,
  EDITOR,
  PUBLISHER,
  type ChangeSetFixture,
} from '../../support/change-set-fixture'
import { SECOND_USER_ID, USER_ID } from '../../support/platform-db'

const BASE = '2026-06-workbook'
const SECOND_PUBLISHER: Actor = { ...EDITOR, platformRoles: ['price_publisher'] }

describe('가격 발행과 철회(UC11~UC12)', () => {
  let fixture: ChangeSetFixture

  beforeEach(async () => {
    fixture = await createChangeSetFixture()
    await fixture.database.client.query(
      `insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment'),($2,'price_publisher','environment')`,
      [USER_ID, SECOND_USER_ID],
    )
  })
  afterEach(async () => fixture.database.close())

  const compilerDeps = () => {
    const source = new DbReleaseDocumentSource(fixture.database.db)
    return {
      compiler: new DocumentReleaseCompiler(source),
      estimator: new EngineImpactEstimator(source, new Sha256Hasher()),
    }
  }
  /** 후보로 변경 세트를 만들고, 검증·검토 요청·승인까지 마친다. */
  async function approvedChangeSet(
    changes: readonly ChangeInput[] = [fixture.candidateInput(0), fixture.candidateInput(1)],
    approver: Actor = PUBLISHER,
  ): Promise<ChangeSetDto> {
    const created = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      baseReleaseId: BASE,
      note: '9월 공식 가격',
      changes,
    })
    const validator = new ValidateChangeSet({ ...fixture.deps(), ...compilerDeps() })
    const validated = await validator.execute(
      changeSetContext(),
      await validator.prepare(changeSetContext(), {
        changeSetId: created.id,
        expectedRevisionId: created.revision.id,
      }),
    )
    expect(validated.revision.validation!.blockingCount).toBe(0)
    const submitted = await new SubmitChangeSet(fixture.deps()).execute(changeSetContext(), {
      changeSetId: created.id,
      expectedRevisionId: validated.revision.id,
    })
    return new ApproveChangeSet({ ...fixture.deps(), requireSeparateApprover: false }).execute(
      changeSetContext(approver),
      {
        changeSetId: submitted.id,
        expectedRevisionId: submitted.revision.id,
        contentHash: submitted.revision.contentHash,
        validationHash: submitted.revision.validation!.validationHash,
        acknowledgedWarnings: submitted.revision.validation!.issues.map(warningKeyOf),
      },
    )
  }
  const publisher = (unitOfWork?: UnitOfWork<CatalogTransactionalPorts>) =>
    new PublishCatalogRelease({
      ...fixture.deps(),
      ...(unitOfWork ? { unitOfWork } : {}),
      compiler: compilerDeps().compiler,
    })
  async function publish(
    approved: ChangeSetDto,
    expectedCurrentReleaseId: string | null = BASE,
    actor: Actor = PUBLISHER,
    unitOfWork?: UnitOfWork<CatalogTransactionalPorts>,
  ) {
    const request = {
      changeSetId: approved.id,
      expectedRevisionId: approved.revision.id,
      expectedCurrentReleaseId,
    }
    const prepared = await publisher(unitOfWork).prepare(changeSetContext(actor), request)
    return publisher(unitOfWork).execute(changeSetContext(actor), prepared)
  }
  const head = async () =>
    (
      await fixture.database.client.query<{ current_release_id: string; generation: number }>(
        "select current_release_id, generation from catalog_release_heads where scope_key='public'",
      )
    ).rows[0]!
  const count = async (table: string) =>
    (
      await fixture.database.client.query<{ count: number }>(
        `select count(*)::int as count from ${table}`,
      )
    ).rows[0]!.count

  it('승인한 변경 세트를 발행하면 항목 개정·릴리스·모델 목록·manifest·포인터를 함께 저장하고, 기존 읽기 검사를 통과한다', async () => {
    // Arrange
    const approved = await approvedChangeSet()

    // Act
    const result = await publish(approved)

    // Assert
    expect(result).toMatchObject({
      previousReleaseId: BASE,
      changeSetId: approved.id,
      itemCount: 3,
      replayed: false,
    })
    expect(await head()).toEqual({ current_release_id: result.releaseId, generation: 2 })
    const defaults = await fixture.database.client.query<{ id: string }>(
      'select id from reference_releases where is_default',
    )
    expect(defaults.rows).toEqual([{ id: result.releaseId }])
    const status = await fixture.database.client.query<{ status: string }>(
      'select status from catalog_change_sets where id=$1',
      [approved.id],
    )
    expect(status.rows[0]!.status).toBe('published')
    const states = await fixture.database.client.query<{ state: string }>(
      'select state from staged_records where id = any($1::uuid[]) order by state',
      [[fixture.candidates[0]!.id, fixture.candidates[1]!.id]],
    )
    expect(states.rows.map((row) => row.state)).toEqual(['included', 'included'])
    const data = await new DbCatalogPublicationRepository(fixture.database.db).readData(
      result.releaseId,
    )
    expect(data.releaseDocument).toMatchObject({
      schemaVersion: 3,
      releaseId: result.releaseId,
      publication: { scope: { kind: 'public' } },
    })
    const audit = await fixture.database.client.query<{ details: object }>(
      "select details from audit_events where action='catalog.published'",
    )
    expect(audit.rows).toEqual([
      { details: { releaseId: result.releaseId, previousReleaseId: BASE, items: 3 } },
    ])
  })

  it('같은 발행 요청을 다시 보내면 새 릴리스를 만들지 않고 같은 결과를 반환한다', async () => {
    // Arrange
    const approved = await approvedChangeSet()
    const first = await publish(approved)

    // Act
    const again = await publish(approved)

    // Assert
    expect(again).toMatchObject({ releaseId: first.releaseId, replayed: true })
    expect(await count('reference_releases')).toBe(2)
  })

  it('두 발행이 같은 기반에서 동시에 요청되면 하나만 성공하고, 다른 하나는 새 기반으로 다시 검토하도록 거부한다', async () => {
    // Arrange
    const first = await approvedChangeSet([fixture.candidateInput(0)])
    const second = await approvedChangeSet([fixture.candidateInput(1)])

    // Act
    const results = await Promise.allSettled([publish(first), publish(second)])

    // Assert
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { code: 'BASE_RELEASE_CHANGED' },
    })
    expect(await count('reference_releases')).toBe(2)
    expect((await head()).generation).toBe(2)
  })

  it('요청이 기대한 현재 버전이 다르면 아무것도 저장하지 않는다', async () => {
    // Arrange
    const approved = await approvedChangeSet()

    // Act and Assert
    await expect(publish(approved, 'other-release')).rejects.toMatchObject({
      code: 'BASE_RELEASE_CHANGED',
    })
    expect(await count('reference_releases')).toBe(1)
  })

  it('승인자의 가격 게시 역할이 회수되면, 오래된 승인으로 발행할 수 없다', async () => {
    // Arrange
    const approved = await approvedChangeSet(undefined, SECOND_PUBLISHER)
    await fixture.database.client.query('delete from platform_roles where user_id=$1', [
      SECOND_USER_ID,
    ])

    // Act and Assert
    await expect(publish(approved)).rejects.toMatchObject({ code: 'APPROVAL_REVOKED' })
  })

  it('저장 중간에 감사 기록이 실패하면 릴리스·포인터·항목을 모두 저장하지 않는다', async () => {
    // Arrange
    const approved = await approvedChangeSet()
    const inner = fixture.deps().unitOfWork
    const failing: UnitOfWork<CatalogTransactionalPorts> = {
      run: (work) =>
        inner.run((tx) => {
          const audit = Object.create(tx.audit) as typeof tx.audit
          audit.append = async () => {
            throw new Error('감사 저장 실패')
          }
          return work({ ...tx, audit })
        }),
    }

    // Act and Assert
    await expect(publish(approved, BASE, PUBLISHER, failing)).rejects.toThrow('감사 저장 실패')
    expect(await count('reference_releases')).toBe(1)
    expect(await head()).toEqual({ current_release_id: BASE, generation: 1 })
    expect(await count("reference_revisions where kind='price'")).toBe(0)
  })

  it('현재 버전을 철회하면 포인터를 대체 버전으로 옮기고, 철회한 버전은 과거 조회에 남긴다', async () => {
    // Arrange
    const published = await publish(await approvedChangeSet())
    const withdraw = (actor: Actor = PUBLISHER, replacementReleaseId = BASE) =>
      new WithdrawCatalogRelease(fixture.deps()).execute(changeSetContext(actor), {
        scope: { kind: 'public' },
        releaseId: published.releaseId,
        replacementReleaseId,
        reason: '공급업체가 가격표를 정정했다.',
      })

    // Act
    const first = await withdraw()
    const again = await withdraw()

    // Assert
    expect(first).toMatchObject({ currentReleaseId: BASE, alreadyWithdrawn: false })
    expect(again).toMatchObject({ currentReleaseId: BASE, alreadyWithdrawn: true })
    expect(await head()).toEqual({ current_release_id: BASE, generation: 3 })
    const defaults = await fixture.database.client.query<{ id: string }>(
      'select id from reference_releases where is_default',
    )
    expect(defaults.rows).toEqual([{ id: BASE }])
    expect(await count('reference_releases')).toBe(2)
    const audit = await fixture.database.client.query<{ details: object }>(
      "select details from audit_events where action='catalog.withdrawn'",
    )
    expect(audit.rows).toEqual([
      {
        details: {
          releaseId: published.releaseId,
          replacementReleaseId: BASE,
          reason: '공급업체가 가격표를 정정했다.',
          movedHead: true,
        },
      },
    ])
  })

  it('철회는 가격 게시 역할과 같은 범위의 다른 대체 버전이 필요하다', async () => {
    // Arrange
    const published = await publish(await approvedChangeSet())
    const withdraw = (actor: Actor, replacementReleaseId: string) =>
      new WithdrawCatalogRelease(fixture.deps()).execute(changeSetContext(actor), {
        scope: { kind: 'public' },
        releaseId: published.releaseId,
        replacementReleaseId,
        reason: '정정',
      })

    // Act and Assert
    await expect(withdraw(EDITOR, BASE)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(withdraw(PUBLISHER, published.releaseId)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    await expect(withdraw(PUBLISHER, 'missing-release')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })
})
