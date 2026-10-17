import { expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { DrizzleCostLedgerStore } from '@/infrastructure/db/repositories/tca-ledger-store'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import {
  computeTcaRevisionHash,
  toTcaRevisionPayload,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { knownLineAmount } from '@/domain/tca/cost-line'
import { PlatformError } from '@/application/platform/platform-errors'
import { fixture } from '../../domain/tca/ledger-fixture'

function setup() {
  const f = fixture()
  const lines = f.ledger.lines.map((line) => ({
    ...line,
    payloadHash: computeTcaRevisionHash(line),
  }))
  const unhashed = { ...f.ledger, lines }
  const ledger = { ...unhashed, payloadHash: computeTcaRevisionHash(unhashed) }
  const meta = (value: typeof ledger | (typeof lines)[number]) => ({
    id: value.id,
    entity_id: value.entityId,
    organization_id: value.organizationId,
    data_mode: value.dataMode,
    revision_no: value.revisionNo,
    parent_revision_id: value.parentRevisionId,
    schema_version: value.schemaVersion,
    payload_hash: value.payloadHash,
    created_by: value.createdBy,
    created_at: new Date(value.createdAt),
    payload: toTcaRevisionPayload(value),
  })
  const stored = { ...meta(ledger), boundary_revision_id: ledger.boundaryRevisionId }
  const members = lines.map((line, index) => {
    const known = knownLineAmount(line.originalAmount)
    return {
      ...meta(line),
      boundary_revision_id: line.boundaryRevisionId,
      economic_event_id: line.economicEventId,
      source_line_key: line.sourceLineKey,
      category_id: line.categoryId,
      inclusion: line.inclusion,
      included_in_line_id: line.includedInLineId,
      amount_state: line.originalAmount.status,
      original_amount: known?.amount.toString() ?? null,
      original_currency: known?.currency ?? null,
      projection_id: null,
      projection_row_key: null,
      link_workload_id: null,
      position: index,
      line_entity_id: line.entityId,
      parent_line_entity_id: line.includedInLineId,
      member_source: line.sourceLineKey,
      member_event: line.economicEventId,
      member_inclusion: line.inclusion,
    }
  })
  const execute = vi.fn(async (statement: SQL) => ({
    rows: new PgDialect().sqlToQuery(statement).sql.includes('from tca_ledger_revisions')
      ? [stored]
      : members,
  }))
  const repo = new DrizzleCostLedgerStore({ execute } as unknown as PlatformDatabase)
  vi.spyOn(repo, 'getBoundaryRevision').mockResolvedValue(f.boundary)
  const validate = vi.spyOn(repo, 'validateDecisionFactInputs').mockResolvedValue([])
  return { ...f, ledger, stored, members, repo, validate }
}
it('한 원장 조회의 모든 고정 항목을 한 번에 검증하고 다음 조회는 다시 검증합니다', async () => {
  const f = setup()
  expect((await f.repo.getLedgerRevision(f.boundary, f.ledger.id))?.lines).toHaveLength(
    f.ledger.lines.length,
  )
  expect(f.validate).toHaveBeenCalledTimes(1)
  expect(f.validate.mock.calls[0]![1]).toHaveLength(f.ledger.lines.length)
  await f.repo.getLedgerRevision(f.boundary, f.ledger.id)
  expect(f.validate).toHaveBeenCalledTimes(2)
})
it.each(['line', 'boundary', 'source', 'hash'] as const)(
  'batch 검증 후 %s가 달라지면 단일 항목을 다시 검증합니다',
  async (reason) => {
    const f = setup()
    f.validate.mockImplementation(async (boundary, lines) => {
      if (lines.length === 1) throw new PlatformError('INTEGRITY_VIOLATION')
      if (reason === 'line') Object.assign(lines[0]!, { sourceLineKey: 'changed' })
      if (reason === 'boundary') Object.assign(boundary, { id: lines[0]!.id })
      if (reason === 'source')
        Object.assign(lines[0]!, { sourceDecisionFact: { unexpected: true } })
      if (reason === 'hash') Object.assign(lines[0]!, { payloadHash: 'f'.repeat(64) })
      return []
    })
    await expect(f.repo.getLedgerRevision(f.boundary, f.ledger.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    expect(f.validate).toHaveBeenCalledTimes(2)
  },
)
it.each(['missing', 'raw'] as const)(
  '저장 항목의 %s 위반은 batch 검증 전에 거부합니다',
  async (reason) => {
    const f = setup()
    if (reason === 'missing') f.members.pop()
    else f.members[0]!.source_line_key = 'changed'
    await expect(f.repo.getLedgerRevision(f.boundary, f.ledger.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    expect(f.validate).not.toHaveBeenCalled()
  },
)
