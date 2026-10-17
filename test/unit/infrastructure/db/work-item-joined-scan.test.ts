import { expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { DrizzleDecisionWorkItemReader } from '@/infrastructure/db/repositories/decision-work-item-reader'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { workflowFixture } from '../../../support/decision-workflow'

const dialect = new PgDialect()
function fixture() {
  const values = Array.from({ length: 4 }, () => {
    const f = workflowFixture()
    return {
      identity: { ...f.identity, currentRevisionId: f.revision.id, generation: 1 },
      revision: f.revision,
    }
  }).sort((a, b) => a.identity.id.localeCompare(b.identity.id))
  const rows = values.map(({ identity: i, revision: r }) => ({
    identity: {
      id: i.id,
      organization_id: i.organizationId,
      data_mode: i.dataMode,
      kind: i.kind,
      natural_key: i.naturalKey,
      current_revision_id: i.currentRevisionId,
      generation: i.generation,
      created_by: i.createdBy,
      created_at: i.createdAt,
      updated_at: i.updatedAt,
    },
    revision: {
      id: r.id,
      organization_id: r.organizationId,
      data_mode: r.dataMode,
      entity_id: r.entityId,
      kind: r.kind,
      state: r.fields.state,
      revision_no: r.revisionNo,
      parent_revision_id: r.parentRevisionId,
      schema_version: r.schemaVersion,
      payload_hash: r.payloadHash,
      case_revision_id: r.caseRevisionId,
      evaluation_run_id: r.evaluationRunId,
      decision_record_id: r.decisionRecordId,
      created_by: r.createdBy,
      created_at: r.createdAt,
      payload: r,
    },
  }))
  let selected = rows
  const execute = vi.fn(async (statement: SQL) => {
    const query = dialect.sqlToQuery(statement)
    if (/\bjoin\s+enterprise_workflow_revisions\b/.test(query.sql)) return { rows: selected }
    if (query.sql.includes("kind='work_item'"))
      return { rows: selected.map((row) => ({ id: row.identity.id })) }
    const match = selected.find(
      (row) => query.params.includes(row.identity.id) || query.params.includes(row.revision.id),
    )
    if (!match) return { rows: [] }
    return {
      rows: [
        query.sql.includes('from enterprise_workflow_revisions') ? match.revision : match.identity,
      ],
    }
  })
  const scope = {
    organizationId: values[0]!.identity.organizationId,
    dataMode: values[0]!.identity.dataMode,
  }
  const database = { execute } as unknown as PlatformDatabase
  return {
    values,
    rows,
    scope,
    execute,
    reader: new DrizzleDecisionWorkItemReader(database),
    select: (next: typeof rows) => {
      selected = next
    },
  }
}

it('최대500 작업의 실제 identity·current revision을 한 join으로 읽고 같은 순서·고정 원문을 반환합니다', async () => {
  const f = fixture()
  const before = JSON.stringify(f.values)
  expect(await f.reader.scan(f.scope)).toEqual(f.values)
  expect(f.execute).toHaveBeenCalledTimes(1)
  const query = dialect.sqlToQuery(f.execute.mock.calls[0]![0])
  expect(query.sql).toMatch(/join\s+enterprise_workflow_revisions/)
  expect(query.sql).toContain('limit 501')
  expect(query.params).toContain(f.scope.organizationId)
  expect(query.params).toContain(f.scope.dataMode)
  expect(JSON.stringify(f.values)).toBe(before)
})

it('current identity의 generation과 고정 revision 번호가 다르면 혼합 결과를 반환하지 않습니다', async () => {
  const f = fixture()
  f.rows[0]!.identity.generation = 2
  await expect(f.reader.scan(f.scope)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})

it('join에 담긴 payload 변조와 column·원문 hash 불일치를 계속 거부합니다', async () => {
  const f = fixture()
  f.rows[0]!.revision.payload = {
    ...f.rows[0]!.revision.payload,
    fields: {
      ...f.rows[0]!.revision.payload.fields,
      state: 'dismissed',
    },
  }
  await expect(f.reader.scan(f.scope)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})

it('501개 결과는 조용히500개로 줄이지 않고 기존 WORK_ITEM_LIST_LIMIT으로 거부합니다', async () => {
  const f = fixture()
  f.select(Array.from({ length: 501 }, () => f.rows[0]!))
  await expect(f.reader.scan(f.scope)).rejects.toMatchObject({
    code: 'VALIDATION_REQUIRED',
    publicMessage: 'WORK_ITEM_LIST_LIMIT',
  })
  expect(f.execute).toHaveBeenCalledTimes(1)
})
