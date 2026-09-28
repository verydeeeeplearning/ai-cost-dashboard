import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleBudgetBaselineRepository } from '@/infrastructure/db/repositories/budget-baseline-repository'
import { withdrawBaseline } from '@/domain/platform/budgets/budget-baseline'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import {
  BASELINE_ID,
  seedBudgetFoundation,
  storedBaseline,
} from '../../../support/platform-budget-db'
import { ORG_ID, PROJECT_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-project-db'

describe('승인 예산 저장소', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await seedBudgetFoundation(database)
  })
  afterEach(async () => database.close())
  it('조직 범위, 현재 승인과 이력을 조회하고, 금액·승인 시각을 보존한다', async () => {
    const repository = new DrizzleBudgetBaselineRepository(database.db),
      baseline = storedBaseline()
    await repository.insert(baseline)
    expect(await repository.findInOrganizations(BASELINE_ID, [])).toBeNull()
    expect(await repository.findInOrganizations(BASELINE_ID, [SECOND_ORG_ID])).toBeNull()
    expect(await repository.findCurrent(SECOND_ORG_ID, PROJECT_ID)).toBeNull()
    expect(await repository.findCurrent(ORG_ID, PROJECT_ID)).toEqual(baseline)
    expect(await repository.listByProject(ORG_ID, PROJECT_ID)).toEqual([baseline])
    expect(await repository.listByProject(SECOND_ORG_ID, PROJECT_ID)).toEqual([])
  })
  it('철회를 저장하면, 현재 승인 예산은 없고, 이력과 불변 금액은 남는다', async () => {
    const repository = new DrizzleBudgetBaselineRepository(database.db),
      baseline = storedBaseline()
    await repository.insert(baseline)
    const withdrawn = {
      ...withdrawBaseline(baseline, USER_ID, new Date('2026-09-28T01:00:00Z'), '예산 조정'),
      organizationId: ORG_ID,
      requestId: baseline.requestId,
    }
    expect(await repository.updateTransition(withdrawn)).toBe(true)
    expect(await repository.updateTransition(withdrawn)).toBe(false)
    expect(await repository.findCurrent(ORG_ID, PROJECT_ID)).toBeNull()
    expect(await repository.findInOrganizations(BASELINE_ID, [ORG_ID])).toEqual(withdrawn)
  })
})
