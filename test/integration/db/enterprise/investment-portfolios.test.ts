import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleEnterprisePortfolioRepository } from '@/infrastructure/db/repositories/enterprise-portfolio-repository'
import { createPresentationReadUnitOfWork } from '../../../support/presentation-read-unit-of-work'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { USER_ID, SECOND_ORG_ID } from '../../../support/platform-db'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { investmentDigest } from '@/infrastructure/persistence/enterprise-investment-schema'

describe('조합 고정 평가·선택·승인 DB', () => {
  let fixture: Awaited<ReturnType<typeof createInvestmentFixture>>
  beforeEach(async () => {
    fixture = await createInvestmentFixture()
  })
  afterEach(async () => fixture?.database.close())
  const write = <T>(work: (repository: DrizzleEnterprisePortfolioRepository) => Promise<T>) =>
    fixture.database.db.transaction((tx) =>
      work(new DrizzleEnterprisePortfolioRepository(tx as unknown as PlatformDatabase, true)),
    )
  async function saved() {
    const value = {
      ...fixture.scope,
      id: randomUUID(),
      portfolioRevisionId: fixture.portfolio.id,
      createdAt: fixture.time,
      createdBy: USER_ID,
      document: fixture.document,
    }
    await write(async (repository) => {
      await repository.insert(fixture.identity)
      expect(
        await repository.saveRevision(fixture.scope, {
          revision: fixture.portfolio,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      await repository.insertEvaluation(value)
    })
    return value
  }
  it('RO 범위의 조합 복제는 분리하며 다음 범위에서는 선택 행의 훼손을 다시 검사합니다', async () => {
    await saved()
    const uow = createPresentationReadUnitOfWork(fixture.database.db)
    const options = { queryPlanKey: 'b'.repeat(64) }
    await uow.readGroup(
      (group) =>
        group.readSnapshot(async (tx) => {
          const first = await tx.portfolios.getRevision(fixture.scope, fixture.portfolio.id)
          expect(first).not.toBeNull()
          ;(first!.choices as unknown[]).length = 0
          const second = await tx.portfolios.getRevision(fixture.scope, fixture.portfolio.id)
          expect(second!.choices.length).toBe(fixture.portfolio.choices.length)
        }),
      options,
    )
    await uow.readGroup(
      (group) =>
        group.readSnapshot(async (tx) => {
          expect(
            (await tx.portfolios.getRevision(fixture.scope, fixture.portfolio.id))!.choices.length,
          ).toBe(fixture.portfolio.choices.length)
        }),
      options,
    )
    await fixture.database.client.exec(
      'ALTER TABLE enterprise_portfolio_choices DISABLE TRIGGER USER',
    )
    await fixture.database.client.query(
      'UPDATE enterprise_portfolio_choices SET selected=NOT selected WHERE portfolio_revision_id=$1',
      [fixture.portfolio.id],
    )
    await expect(
      uow.readGroup(
        (group) =>
          group.readSnapshot((tx) =>
            tx.portfolios.getRevision(fixture.scope, fixture.portfolio.id),
          ),
        options,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('고정 원본을 검증해 평가를 저장하고 선택·승인은 독립 append 사건으로 보존한다', async () => {
    const evaluation = await saved(),
      repository = new DrizzleEnterprisePortfolioRepository(fixture.database.db)
    expect((await repository.getRevision(fixture.scope, fixture.portfolio.id))?.payloadHash).toBe(
      fixture.portfolio.payloadHash,
    )
    expect(
      await repository.getEvaluation(
        { ...fixture.scope, organizationId: SECOND_ORG_ID },
        evaluation.id,
      ),
    ).toBeNull()
    expect(await repository.getCurrentAuthorization(fixture.scope, fixture.identity.id)).toBeNull()
    const decision = {
      ...fixture.scope,
      id: randomUUID(),
      portfolioRevisionId: fixture.portfolio.id,
      evaluationRunId: evaluation.id,
      fingerprint: fixture.document.fingerprint,
      selectedChoiceIds: [fixture.choice.id],
      reason: '근거 확보 조건으로 선택',
      recordedAt: fixture.time,
      recordedBy: USER_ID,
      supersedesRecordId: null,
    }
    await write((repo) => repo.insertDecision(decision))
    expect(await repository.getDecision(fixture.scope, decision.id)).toEqual(decision)
    expect(await repository.getCurrentAuthorization(fixture.scope, fixture.identity.id)).toBeNull()
    const authorization = {
      ...fixture.scope,
      id: randomUUID(),
      portfolioRevisionId: fixture.portfolio.id,
      evaluationRunId: evaluation.id,
      fingerprint: fixture.document.fingerprint,
      period: fixture.period,
      budgetBasis: 'period_cost' as const,
      limit: Money.of(Decimal.parse('10000000'), 'KRW'),
      reason: '조건부 한도 승인',
      conditions: ['TCA 근거 확보'],
      approvedAt: fixture.time,
      approvedBy: USER_ID,
      supersedesAuthorizationId: null,
    }
    expect(
      await write((repo) =>
        repo.insertAuthorization(authorization, { expectedCurrentAuthorizationId: null }),
      ),
    ).toBe(true)
    expect((await repository.getCurrentAuthorization(fixture.scope, fixture.identity.id))?.id).toBe(
      authorization.id,
    )
    expect(
      await write((repo) =>
        repo.insertAuthorization(
          { ...authorization, id: randomUUID() },
          { expectedCurrentAuthorizationId: null },
        ),
      ),
    ).toBe(false)
    await expect(
      fixture.database.client.query(
        'update enterprise_portfolio_evaluations set result_hash=$1 where id=$2',
        ['f'.repeat(64), evaluation.id],
      ),
    ).rejects.toThrow()
    await expect(
      fixture.database.client.query('delete from enterprise_portfolio_authorizations'),
    ).rejects.toThrow()
  })
  it('해시를 고친 위조 평가도 실제 원본 재계산과 다르면 저장하지 않는다', async () => {
    await saved()
    const changed = {
      ...fixture.document,
      result: { ...fixture.document.result, humanMinutesByRole: { operator: '0' } },
    }
    const resultHash = investmentDigest(changed.result),
      fingerprint = investmentDigest({
        engineVersion: changed.engineVersion,
        ...(changed.version === 2 ? { engineArtifactHash: changed.engineArtifactHash } : {}),
        inputManifestHash: changed.inputManifestHash,
        resultHash,
      })
    await expect(
      write((repo) =>
        repo.insertEvaluation({
          ...fixture.scope,
          id: randomUUID(),
          portfolioRevisionId: fixture.portfolio.id,
          createdAt: fixture.time,
          createdBy: USER_ID,
          document: { ...changed, resultHash, fingerprint },
        }),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      (await fixture.database.client.query('select id from enterprise_portfolio_evaluations')).rows,
    ).toHaveLength(1)
  })
})
