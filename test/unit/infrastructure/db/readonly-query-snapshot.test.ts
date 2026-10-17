import { describe, expect, it, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'

describe('읽기 전용 snapshot 질의 재사용', () => {
  it('정확한 외부 대상 스키마 조회는 같은 범위에서 공유하고 다른 함수와 세션 변경은 초기화합니다', async () => {
    const execute = vi.fn(async () => ({ rows: [{ roles: ['viewer'] }] }))
    const db = { execute } as unknown as PlatformDatabase
    const snapshot = createReadonlyQuerySnapshot(db)
    const roles = sql`select * from memberships where user_id=${'actor'}`
    const schema = sql`select to_regclass('enterprise_decision_case_external_targets') as cases, to_regclass('enterprise_decision_component_external_targets') as components`
    await snapshot.database.execute(roles)
    await snapshot.database.execute(schema)
    await snapshot.database.execute(roles)
    await snapshot.database.execute(schema)
    expect(execute).toHaveBeenCalledTimes(2)
    await snapshot.database.execute(sql`select to_regclass('unlisted_table')`)
    await snapshot.database.execute(roles)
    expect(execute).toHaveBeenCalledTimes(4)
    await snapshot.database.execute(sql`set search_path = public`)
    await snapshot.database.execute(schema)
    await snapshot.database.execute(roles)
    expect(execute).toHaveBeenCalledTimes(7)
    snapshot.close()
    const next = createReadonlyQuerySnapshot(db)
    await next.database.execute(schema)
    await next.database.execute(roles)
    expect(execute).toHaveBeenCalledTimes(9)
    next.close()
  })
  it('측정 수입의 동일 조회만 공유하고 다른 범위·잠금·새 snapshot은 다시 읽습니다', async () => {
    const execute = vi.fn(async () => ({ rows: [{ state: 'preview', generation: 0 }] }))
    const db = { execute } as unknown as PlatformDatabase
    const snapshot = createReadonlyQuerySnapshot(db)
    const query = sql`select * from measurement_imports where id=${'import'} and organization_id=${'org'} and data_mode=${'demo'}`
    await Promise.all([snapshot.database.execute(query), snapshot.database.execute(query)])
    expect(execute).toHaveBeenCalledTimes(1)
    await snapshot.database.execute(
      sql`select * from measurement_imports where id=${'import'} and organization_id=${'other'} and data_mode=${'demo'}`,
    )
    await snapshot.database.execute(
      sql`select * from measurement_imports where id=${'import'} and organization_id=${'org'} and data_mode=${'customer'}`,
    )
    expect(execute).toHaveBeenCalledTimes(3)
    snapshot.close()
    const next = createReadonlyQuerySnapshot(db)
    await next.database.execute(query)
    expect(execute).toHaveBeenCalledTimes(4)
    await next.database.execute(
      sql`select * from measurement_imports where id=${'import'} for update`,
    )
    await next.database.execute(
      sql`select * from measurement_imports where id=${'import'} for update`,
    )
    expect(execute).toHaveBeenCalledTimes(6)
    next.close()
    await db.execute(query)
    await db.execute(query)
    expect(execute).toHaveBeenCalledTimes(8)
  })
  it('업무 원천과 서비스의 같은 고정 SELECT를 한 RO snapshot에서만 공유합니다', async () => {
    const execute = vi.fn(async () => ({ rows: [{ payload: { value: 'fixed' } }] }))
    const db = { execute } as unknown as PlatformDatabase
    const first = createReadonlyQuerySnapshot(db)
    const queries = [
      sql`select * from observation_revisions where organization_id=${'org-a'} and data_mode=${'demo'} and record_kind=${'review_signal'} and id=${'fixed'}`,
      sql`select * from observation_entities where organization_id=${'org-a'} and data_mode=${'demo'} and id=${'fixed'}`,
      sql`select * from business_services where organization_id=${'org-a'} and data_mode=${'demo'} and id=${'fixed'}`,
    ]
    for (const query of queries)
      await Promise.all([
        first.database.execute(query),
        first.database.execute(query),
        first.database.execute(query),
      ])
    expect(execute).toHaveBeenCalledTimes(3)
    await first.database.execute(
      sql`select * from observation_revisions where organization_id=${'org-b'} and data_mode=${'demo'} and record_kind=${'review_signal'} and id=${'fixed'}`,
    )
    await first.database.execute(
      sql`select * from observation_revisions where organization_id=${'org-a'} and data_mode=${'customer'} and record_kind=${'review_signal'} and id=${'fixed'}`,
    )
    expect(execute).toHaveBeenCalledTimes(5)
    first.close()
    const next = createReadonlyQuerySnapshot(db)
    for (const query of queries) await next.database.execute(query)
    expect(execute).toHaveBeenCalledTimes(8)
    next.close()
    await db.execute(queries[0]!)
    await db.execute(queries[0]!)
    expect(execute).toHaveBeenCalledTimes(10)
  })

  it('같은 RO snapshot의 actor raw행만 공유하며 action 판단과 새 snapshot 재조회는 유지한다', async () => {
    const execute = vi.fn(async () => ({ rows: [{ roles: ['viewer'] }] }))
    const db = { execute } as unknown as PlatformDatabase
    const snapshot = createReadonlyQuerySnapshot(db)
    const query = sql`select u.id,u.deleted_at,m.roles from users u left join organizations o on o.id=${'org'} left join memberships m on m.organization_id=o.id and m.user_id=u.id where u.id=${'actor'}`
    const guard = vi.fn((roles: unknown, action: string) => {
      expect(roles).toEqual(['viewer'])
      if (action === 'approve') throw new Error('forbidden')
    })
    const read = async (action: string) => {
      const result = await snapshot.database.execute(query)
      guard(result.rows[0]?.roles, action)
    }
    await read('read')
    await expect(read('approve')).rejects.toThrow('forbidden')
    expect(guard).toHaveBeenCalledTimes(2)
    expect(execute).toHaveBeenCalledTimes(1)
    snapshot.close()
    await createReadonlyQuerySnapshot(db).database.execute(query)
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('고정 TCA 평가·원장·비용 항목의 동일 SELECT는 RO snapshot 안에서만 재사용한다', async () => {
    const execute = vi.fn(async () => ({ rows: [{ payload: { amount: '100' } }] }))
    const db = { execute } as unknown as PlatformDatabase
    const snapshot = createReadonlyQuerySnapshot(db)
    const queries = [
      sql`select * from tca_evaluations where id=${'fixed'}`,
      sql`select * from tca_ledger_revisions where id=${'fixed'}`,
      sql`select l.*,m.position from tca_ledger_lines m join tca_cost_line_revisions l on l.id=m.line_revision_id left join tca_cost_line_workloads w on w.line_revision_id=l.id where m.ledger_revision_id=${'fixed'}`,
    ]
    for (const query of queries) {
      await snapshot.database.execute(query)
      await snapshot.database.execute(query)
    }
    expect(execute).toHaveBeenCalledTimes(3)
    snapshot.close()
    const next = createReadonlyQuerySnapshot(db)
    for (const query of queries) await next.database.execute(query)
    expect(execute).toHaveBeenCalledTimes(6)
    // 쓰기 저장소가 사용하는 원본 DB는 snapshot wrapper와 실행 경로를 공유하지 않습니다.
    await db.execute(queries[0]!)
    await db.execute(queries[0]!)
    expect(execute).toHaveBeenCalledTimes(8)
  })

  it('캐시 대상 밖의 단순 권한 SELECT는 기존 값을 지우지 않으며 함수 호출은 지운다', async () => {
    const execute = vi.fn(async () => ({ rows: [] }))
    const snapshot = createReadonlyQuerySnapshot({ execute } as unknown as PlatformDatabase)
    const query = sql`select * from enterprise_evidence_sources`
    await snapshot.database.execute(query)
    await snapshot.database.execute(sql`select * from organization_memberships`)
    await snapshot.database.execute(query)
    expect(execute).toHaveBeenCalledTimes(2)
    await snapshot.database.execute(sql`select nextval('sequence')`)
    await snapshot.database.execute(query)
    expect(execute).toHaveBeenCalledTimes(4)
  })
  it('매개변수 타입을 구분하고 동시 질의는 하나의 실행을 공유한다', async () => {
    const execute = vi.fn(async () => ({ rows: [] }))
    const snapshot = createReadonlyQuerySnapshot({ execute } as unknown as PlatformDatabase)
    await Promise.all(
      [1, '1', null, undefined, new Date(0), Buffer.from('a'), [1], { a: 1 }].map((value) =>
        snapshot.database.execute(sql`select * from enterprise_evidence_sources where id=${value}`),
      ),
    )
    expect(execute).toHaveBeenCalledTimes(8)
    await Promise.all([
      snapshot.database.execute(sql`select * from enterprise_evidence_sources where id=${1}`),
      snapshot.database.execute(sql`select * from enterprise_evidence_sources where id=${1}`),
    ])
    expect(execute).toHaveBeenCalledTimes(8)
  })
  it('같은 SQL과 매개변수만 재사용하고 반환 자료는 분리한다', async () => {
    const execute = vi.fn(async () => ({ rows: [{ value: new Date(0), bytes: Buffer.from('a') }] }))
    const snapshot = createReadonlyQuerySnapshot({ execute } as unknown as PlatformDatabase)
    const first = await snapshot.database.execute(
      sql`select * from enterprise_evidence_sources where id=${'a'}`,
    )
    first.rows.length = 0
    const second = await snapshot.database.execute(
      sql`select * from enterprise_evidence_sources where id=${'a'}`,
    )
    expect(second.rows).toHaveLength(1)
    expect(second.rows[0]!.value).toEqual(new Date(0))
    expect(Buffer.isBuffer(second.rows[0]!.bytes)).toBe(true)
    ;(second.rows[0]!.bytes as Buffer)[0] = 98
    const third = await snapshot.database.execute(
      sql`select * from enterprise_evidence_sources where id=${'a'}`,
    )
    expect((third.rows[0]!.bytes as Buffer).toString()).toBe('a')
    expect(execute).toHaveBeenCalledTimes(1)
    await snapshot.database.execute(sql`select * from enterprise_evidence_sources where id=${'b'}`)
    expect(execute).toHaveBeenCalledTimes(2)
  })
  it('snapshot 종료 뒤 접근을 거부하며 새 snapshot은 다시 읽는다', async () => {
    const execute = vi.fn(async () => ({ rows: [] }))
    const db = { execute } as unknown as PlatformDatabase
    const first = createReadonlyQuerySnapshot(db)
    await first.database.execute(sql`select * from enterprise_evidence_sources`)
    first.close()
    await expect(
      first.database.execute(sql`select * from enterprise_evidence_sources`),
    ).rejects.toThrow()
    await createReadonlyQuerySnapshot(db).database.execute(
      sql`select * from enterprise_evidence_sources`,
    )
    expect(execute).toHaveBeenCalledTimes(2)
  })
  it('실패 결과와 함수·잠금·복수 문장은 재사용하지 않는다', async () => {
    const execute = vi
      .fn()
      .mockRejectedValueOnce(new Error('temporary'))
      .mockResolvedValue({ rows: [] })
    const snapshot = createReadonlyQuerySnapshot({ execute } as unknown as PlatformDatabase)
    const query = sql`select * from enterprise_evidence_sources`
    await expect(snapshot.database.execute(query)).rejects.toThrow('temporary')
    await snapshot.database.execute(query)
    await snapshot.database.execute(query)
    expect(execute).toHaveBeenCalledTimes(2)
    for (const unsafe of [
      sql`select nextval('sequence')`,
      sql`select * from enterprise_evidence_sources for update`,
      sql`select 1; select 2`,
    ]) {
      await snapshot.database.execute(unsafe)
      await snapshot.database.execute(unsafe)
    }
    expect(execute).toHaveBeenCalledTimes(8)
  })
})
it.each(['cached', 'uncached'] as const)(
  '진행 중 %s 질의는 snapshot 종료 뒤 늦은 자료를 반환하지 않습니다',
  async (kind) => {
    let finish!: (value: { rows: { value: string }[] }) => void
    const execute = vi.fn(
      () =>
        new Promise<{ rows: { value: string }[] }>((resolve) => {
          finish = resolve
        }),
    )
    const snapshot = createReadonlyQuerySnapshot({ execute } as unknown as PlatformDatabase)
    const query =
      kind === 'cached'
        ? sql`select * from enterprise_evidence_sources`
        : sql`select * from unlisted_plain_table`
    const pending = snapshot.database.execute(query)
    const rejected = expect(pending).rejects.toThrow('Readonly snapshot closed')
    snapshot.close()
    finish({ rows: [{ value: 'late-result' }] })
    await rejected
    expect(execute).toHaveBeenCalledOnce()
  },
)
