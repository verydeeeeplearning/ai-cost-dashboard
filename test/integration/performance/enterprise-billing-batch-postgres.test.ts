import { afterEach, it, vi } from 'vitest'
import { createDecisionWorkflowPostgres } from '../../support/decision-workflow-postgres'

const state = vi.hoisted(() => ({
  enabled:
    process.env.ENTERPRISE_BILLING_BATCH_POSTGRES === '1' &&
    !!process.env.ENTERPRISE_TEST_POSTGRES_PORT,
  databases: [] as Awaited<ReturnType<typeof createDecisionWorkflowPostgres>>[],
}))
vi.mock('../../support/db', async (importOriginal) => {
  if (!state.enabled) return await importOriginal()
  return {
    createTestDatabase: async (onQuery?: (query: string) => void) => {
      const database = await createDecisionWorkflowPostgres(onQuery)
      state.databases.push(database)
      return database
    },
  }
})
afterEach(async () => {
  for (const database of state.databases.splice(0)) await database.close()
})
// 원본 HTTP 시험과 정상 fixture를 유지하고 명시한 시험만 실제 PostgreSQL로 재실행합니다.
if (state.enabled) await import('../http/billing-ledger-materialization.test')
else it.skip('실제 PG 청구 batch 회귀는 명시한 환경·시험 이름 필터로 실행합니다', () => {})
