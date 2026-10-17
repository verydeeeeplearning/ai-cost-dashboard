import { describe, expect, it, vi } from 'vitest'
import { sql, type SQL } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import {
  prepareReadonlyEvidenceSourceBatch,
  readReadonlyEvidenceSourceRow,
} from '@/infrastructure/db/readonly-evidence-source-batch'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scopeKey = 'org:00000000-0000-4000-8000-000000000201:demo'
const sourceTable = 'enterprise_evidence_source_revisions'
function fixture() {
  const sources = [1, 2].map((n) => ({
    id: id(n),
    scope_key: scopeKey,
    payload: { label: `source-${n}` },
  }))
  const rows: Record<string, Record<string, unknown>[]> = {
    [sourceTable]: sources,
    enterprise_evidence_source_controls: [1, 2].map((n) => ({
      source_revision_id: id(n),
      scope_key: scopeKey,
      current_rights_revision_id: id(n + 10),
      current_state_revision_id: id(n + 20),
    })),
    enterprise_evidence_rights_revisions: [11, 12].map((n) => ({ id: id(n), scope_key: scopeKey })),
    enterprise_evidence_source_states: [21, 22].map((n) => ({ id: id(n), scope_key: scopeKey })),
  }
  const execute = vi.fn(async (statement: SQL) => {
    const query = new PgDialect().sqlToQuery(statement)
    const table = Object.keys(rows).find((name) => query.sql.includes(name))
    return {
      rows: table
        ? rows[table]!.filter(
            (row) =>
              row.scope_key === query.params[0] &&
              query.params
                .slice(1)
                .includes(row[table.endsWith('_controls') ? 'source_revision_id' : 'id']),
          )
        : [],
    }
  })
  const database = { execute } as unknown as PlatformDatabase
  return {
    sources,
    rows,
    execute,
    database,
    snapshot: createReadonlyQuerySnapshot(database),
    refs: [1, 2, 3].map((n) => ({ scopeKey, sourceRevisionId: id(n) })),
  }
}

describe('같은 읽기 snapshot의 근거 원천 일괄 로딩', () => {
  it('reset 전에 시작한 일괄 읽기가 늦게 끝나도 새 상태를 채우지 않습니다', async () => {
    const f = fixture()
    let finish!: (value: { rows: typeof f.sources }) => void
    f.execute.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const pending = prepareReadonlyEvidenceSourceBatch(f.snapshot.database, f.refs)
    await f.snapshot.database.execute(sql`select set_config('app.scope','changed',true)`)
    finish({ rows: f.sources })
    await pending
    expect(
      readReadonlyEvidenceSourceRow(f.snapshot.database, sourceTable, scopeKey, id(1)),
    ).toBeUndefined()
    await prepareReadonlyEvidenceSourceBatch(f.snapshot.database, f.refs)
    expect(
      readReadonlyEvidenceSourceRow(f.snapshot.database, sourceTable, scopeKey, id(1))?.payload,
    ).toEqual({ label: 'source-1' })
    f.snapshot.close()
  })
  it('각 테이블에서 빠진 요청 ID를 null로 보존하고 준비하지 않은 ID와 구분합니다', async () => {
    const f = fixture()
    f.rows.enterprise_evidence_rights_revisions = []
    f.rows.enterprise_evidence_source_states = []
    await prepareReadonlyEvidenceSourceBatch(f.snapshot.database, f.refs)
    for (const [table, missing] of [
      [sourceTable, id(3)],
      ['enterprise_evidence_source_controls', id(3)],
      ['enterprise_evidence_rights_revisions', id(11)],
      ['enterprise_evidence_source_states', id(21)],
    ]) {
      expect(
        readReadonlyEvidenceSourceRow(f.snapshot.database, table!, scopeKey, missing!),
      ).toBeNull()
      expect(
        readReadonlyEvidenceSourceRow(f.snapshot.database, table!, scopeKey, id(999)),
      ).toBeUndefined()
    }
    f.snapshot.close()
  })
  it('원천·현재 통제·권리·상태를 일괄 읽고 정상 부재와 반환 객체를 분리합니다', async () => {
    const f = fixture()
    await prepareReadonlyEvidenceSourceBatch(f.snapshot.database, [...f.refs, f.refs[0]!])
    expect(f.execute).toHaveBeenCalledTimes(4)
    const first = readReadonlyEvidenceSourceRow(f.snapshot.database, sourceTable, scopeKey, id(1))!
    ;(first.payload as { label: string }).label = 'mutated'
    expect(
      readReadonlyEvidenceSourceRow(f.snapshot.database, sourceTable, scopeKey, id(1))?.payload,
    ).toEqual({ label: 'source-1' })
    expect(
      readReadonlyEvidenceSourceRow(f.snapshot.database, sourceTable, scopeKey, id(3)),
    ).toBeNull()
    expect(
      readReadonlyEvidenceSourceRow(f.snapshot.database, sourceTable, scopeKey, id(4)),
    ).toBeUndefined()
    await prepareReadonlyEvidenceSourceBatch(f.snapshot.database, f.refs)
    expect(f.execute).toHaveBeenCalledTimes(4)
    f.snapshot.close()
    const next = createReadonlyQuerySnapshot(f.database)
    await prepareReadonlyEvidenceSourceBatch(next.database, f.refs)
    expect(f.execute).toHaveBeenCalledTimes(8)
    next.close()
  })
  it.each(['extra', 'duplicate', 'scope'] as const)(
    '일괄 응답의 %s 행을 정상 부재로 숨기지 않습니다',
    async (kind) => {
      const f = fixture()
      const first = f.sources[0]!
      f.execute.mockResolvedValueOnce({
        rows:
          kind === 'extra'
            ? [...f.sources, { ...first, id: id(99) }]
            : kind === 'duplicate'
              ? [first, first]
              : [{ ...first, scope_key: 'public' }],
      })
      await expect(
        prepareReadonlyEvidenceSourceBatch(f.snapshot.database, f.refs),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      f.snapshot.close()
    },
  )
  it('chunk 경계의 정상 부재와 같은 ID의 다른 scope를 구분합니다', async () => {
    const f = fixture()
    const refs = Array.from({ length: 129 }, (_, n) => ({ scopeKey, sourceRevisionId: id(n + 1) }))
    await prepareReadonlyEvidenceSourceBatch(f.snapshot.database, refs)
    expect(
      readReadonlyEvidenceSourceRow(f.snapshot.database, sourceTable, scopeKey, id(129)),
    ).toBeNull()
    await prepareReadonlyEvidenceSourceBatch(f.snapshot.database, [
      { scopeKey: 'public', sourceRevisionId: id(1) },
    ])
    expect(
      readReadonlyEvidenceSourceRow(f.snapshot.database, sourceTable, 'public', id(1)),
    ).toBeNull()
    expect(
      readReadonlyEvidenceSourceRow(f.snapshot.database, sourceTable, scopeKey, id(1))?.payload,
    ).toEqual({ label: 'source-1' })
    f.snapshot.close()
  })
  it('실패·세션 reset은 재조회하고 쓰기 원본에는 결과를 등록하지 않습니다', async () => {
    const f = fixture()
    await prepareReadonlyEvidenceSourceBatch(f.database, f.refs)
    expect(f.execute).not.toHaveBeenCalled()
    f.execute.mockRejectedValueOnce(new Error('failed'))
    await expect(prepareReadonlyEvidenceSourceBatch(f.snapshot.database, f.refs)).rejects.toThrow(
      'failed',
    )
    await prepareReadonlyEvidenceSourceBatch(f.snapshot.database, f.refs)
    expect(f.execute).toHaveBeenCalledTimes(5)
    await f.snapshot.database.execute(sql`select set_config('app.scope','changed',true)`)
    await prepareReadonlyEvidenceSourceBatch(f.snapshot.database, f.refs)
    expect(f.execute).toHaveBeenCalledTimes(10)
    f.snapshot.close()
  })
  it('종료 뒤 늦은 일괄 응답을 공유 상태에 등록하지 않습니다', async () => {
    const f = fixture()
    let finish!: (value: { rows: typeof f.sources }) => void
    f.execute.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const pending = prepareReadonlyEvidenceSourceBatch(f.snapshot.database, f.refs)
    const rejected = expect(pending).rejects.toThrow('Readonly snapshot closed')
    f.snapshot.close()
    finish({ rows: f.sources })
    await rejected
  })
})
