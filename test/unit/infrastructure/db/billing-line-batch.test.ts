import { expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { DrizzleBillingLedgerMaterializationRepository } from '@/infrastructure/db/repositories/billing-ledger-materialization-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { fixture, id } from '../../domain/tca/ledger-fixture'
import { PlatformError } from '@/application/platform/platform-errors'

function setup() {
  const f = fixture()
  const lines = f.ledger.lines.slice(0, 3)
  const rows: Record<string, unknown>[] = []
  const execute = vi.fn(async (_query: SQL) => ({ rows }))
  const repo = new DrizzleBillingLedgerMaterializationRepository({
    execute,
  } as unknown as PlatformDatabase)
  const proof = { marker: 'fixed materialization proof' }
  const load = vi.fn(async () => proof)
  const checkLine = vi.fn(async () => {})
  Object.assign(repo, { load, checkLine })
  return { ...f, lines, rows, execute, repo, proof, load, checkLine }
}
it('같은 조직·모드의 부재 조회를 한 번에 묶고 다음 호출은 다시 조회합니다', async () => {
  const f = setup()
  await f.repo.verifyLines(f.lines)
  expect(f.execute).toHaveBeenCalledTimes(1)
  await f.repo.verifyLines(f.lines)
  expect(f.execute).toHaveBeenCalledTimes(2)
  expect(f.load).not.toHaveBeenCalled()
  const query = new PgDialect().sqlToQuery(f.execute.mock.calls[0]![0])
  expect(query.params).toContain(f.lines[0]!.organizationId)
  expect(query.params).toContain(f.lines[0]!.dataMode)
  for (const line of f.lines)
    expect(query.params).toContain(JSON.stringify([{ costLineRevisionId: line.id }]))
})
it('조회된 각 고정 binding은 기존 load·checkLine과 ancestor 검증에 전달합니다', async () => {
  const f = setup()
  f.rows.push({
    id: id(700),
    organization_id: f.boundary.organizationId,
    data_mode: f.boundary.dataMode,
    bound_lines: [{ costLineRevisionId: f.lines[0]!.id }, { costLineRevisionId: f.lines[1]!.id }],
  })
  const ancestors = new Set([id(699)])
  await f.repo.verifyLines(f.lines, ancestors)
  expect(f.load).toHaveBeenCalledTimes(2)
  expect(f.load).toHaveBeenCalledWith(f.lines[0], id(700), ancestors)
  expect(f.checkLine).toHaveBeenCalledWith(f.proof, f.lines[0])
  expect(f.checkLine).toHaveBeenCalledWith(f.proof, f.lines[1])
  f.checkLine.mockRejectedValueOnce(new PlatformError('INTEGRITY_VIOLATION'))
  await expect(f.repo.verifyLines(f.lines, ancestors)).rejects.toMatchObject({
    code: 'INTEGRITY_VIOLATION',
  })
})
it.each(['prefix', 'tag'] as const)(
  '고정 binding이 없는 billing %s 항목은 거부합니다',
  async (reason) => {
    const f = setup()
    const line =
      reason === 'prefix'
        ? { ...f.lines[0]!, sourceLineKey: 'billing:missing' }
        : { ...f.lines[0]!, tags: ['billing_import'] }
    await expect(f.repo.verifyLines([line])).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  },
)
it('다른 조직의 행은 고정 proof 로드 전에 거부합니다', async () => {
  const f = setup()
  f.rows.push({
    id: id(700),
    organization_id: id(701),
    data_mode: f.boundary.dataMode,
    bound_lines: [{ costLineRevisionId: f.lines[0]!.id }],
  })
  await expect(f.repo.verifyLines(f.lines)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  expect(f.load).not.toHaveBeenCalled()
})
it('서로 다른 조직은 독립된 SQL 범위로 읽습니다', async () => {
  const f = setup()
  await f.repo.verifyLines([f.lines[0]!, { ...f.lines[1]!, organizationId: id(702) }])
  expect(f.execute).toHaveBeenCalledTimes(2)
})

it('고정 청구 원장이 없는 verifyLedger도 단일 항목 루프 대신 batch로 확인합니다', async () => {
  const f = setup()
  await f.repo.verifyLedger(f.ledger)
  expect(f.execute).toHaveBeenCalledTimes(2)
  await f.repo.verifyLedger(f.ledger)
  expect(f.execute).toHaveBeenCalledTimes(4)
})
it('matching 행의 실제 고정 proof가 없으면 거부합니다', async () => {
  const f = setup()
  f.rows.push({
    id: id(700),
    organization_id: f.boundary.organizationId,
    data_mode: f.boundary.dataMode,
    bound_lines: [{ costLineRevisionId: f.lines[0]!.id }],
  })
  Object.assign(f.repo, { load: vi.fn(async () => null) })
  await expect(f.repo.verifyLines(f.lines)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  expect(f.checkLine).not.toHaveBeenCalled()
})
it('여러 matching proof를 임의로 고르지 않고 각각 기존 검증에 전달합니다', async () => {
  const f = setup()
  for (const proofId of [id(700), id(701)])
    f.rows.push({
      id: proofId,
      organization_id: f.boundary.organizationId,
      data_mode: f.boundary.dataMode,
      bound_lines: [{ costLineRevisionId: f.lines[0]!.id }],
    })
  await f.repo.verifyLines(f.lines)
  expect(f.load).toHaveBeenCalledTimes(2)
  expect(f.checkLine).toHaveBeenCalledTimes(2)
})
it('빈 목록은 읽지 않고 501개 고정 line ID는 500개씩 조회합니다', async () => {
  const f = setup()
  await f.repo.verifyLines([])
  expect(f.execute).not.toHaveBeenCalled()
  const lines = Array.from({ length: 501 }, (_, index) => ({
    ...f.lines[0]!,
    id: id(3000 + index),
  }))
  await f.repo.verifyLines(lines)
  expect(f.execute).toHaveBeenCalledTimes(2)
})
