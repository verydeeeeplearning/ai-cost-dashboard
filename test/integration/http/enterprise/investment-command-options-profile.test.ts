import { readonlyQuerySnapshotDiagnostics } from '@/infrastructure/db/readonly-query-snapshot'
import { expect, it } from 'vitest'
import { createInvestmentCommandOptionsFixture } from '../../../support/investment-command-options'

it('합성 고정 평가의 승인 옵션 GET 한 번을 계측합니다', async () => {
  const fixture = await createInvestmentCommandOptionsFixture()
  readonlyQuerySnapshotDiagnostics.report = (value) =>
    process.stdout.write(JSON.stringify({ readonlySnapshot: value }) + '\n')
  try {
    const result = await fixture.readOptions()
    expect(result.status).toBe(200)
    process.stdout.write(JSON.stringify({ syntheticStepTimings: fixture.timings }) + '\n')
  } finally {
    readonlyQuerySnapshotDiagnostics.report = undefined
    await fixture.f.database.close()
  }
}, 120_000)
