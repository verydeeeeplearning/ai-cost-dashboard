import { describe, expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { DrizzleDecisionWorkItemReader } from '@/infrastructure/db/repositories/decision-work-item-reader'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import { readReadonlyEvidenceSourceRow } from '@/infrastructure/db/readonly-evidence-source-batch'
import type { LegacyDecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'

// 원천 힌트 수집을 분리해 검사합니다. 전체 그래프 준비는 readonly-decision-graph.test.ts에서 확인합니다.
vi.mock('@/infrastructure/db/readonly-decision-graph', () => ({
  prepareReadonlyDecisionGraph: vi.fn(async () => undefined),
}))

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(201), dataMode: 'demo' as const }
const scopeKey = `org:${scope.organizationId}:demo`
type Revision = Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }>
const revision = (caseRevisionId: string | null) => ({ caseRevisionId }) as Revision
function fixture(bindings: unknown) {
  const queries: { sql: string; params: unknown[] }[] = []
  const execute = vi.fn(async (statement: SQL) => {
    const query = new PgDialect().sqlToQuery(statement)
    queries.push(query)
    return {
      rows: query.sql.includes(' as bindings') ? ([{ bindings }] as Record<string, unknown>[]) : [],
    }
  })
  const database = { execute } as unknown as PlatformDatabase
  return { queries, execute, database, snapshot: createReadonlyQuerySnapshot(database) }
}
const binding = {
  sourceContext: { scope: 'organization', ...scope },
  sourceRevisionId: id(1),
  rightsRevisionId: id(2),
  sourceStateRevisionId: id(3),
}
describe('작업 목록 전체의 근거 힌트 준비', () => {
  it('등록 scenario의 evidence ID를 원천 ID로 바꿔 준비하고 평가 형식·조직 조건을 유지합니다', async () => {
    const f = fixture([])
    f.execute.mockResolvedValueOnce({ rows: [{ scenarios: [id(20), id(20), 'invalid'] }] })
    f.execute.mockResolvedValueOnce({
      rows: [{ source_revision_id: id(30), rights_revision_id: id(31) }],
    })
    const reader = new DrizzleDecisionWorkItemReader(f.snapshot.database)
    await reader.prepareListReferences(scope, [{ ...revision(null), evaluationRunId: id(10) }])
    const first = new PgDialect().sqlToQuery(f.execute.mock.calls[0]![0])
    expect(first.sql).toContain("format='ai-cost-dashboard/token-supply-chain-evaluation'")
    expect(first.params).toEqual([scope.organizationId, scope.dataMode, id(10)])
    const second = new PgDialect().sqlToQuery(f.execute.mock.calls[1]![0])
    expect(second.params).toEqual([scopeKey, id(20)])
    expect(
      readReadonlyEvidenceSourceRow(
        f.snapshot.database,
        'enterprise_evidence_source_revisions',
        scopeKey,
        id(30),
      ),
    ).toBeNull()
    expect(
      readReadonlyEvidenceSourceRow(
        f.snapshot.database,
        'enterprise_evidence_source_revisions',
        scopeKey,
        id(20),
      ),
    ).toBeUndefined()
    expect(
      readReadonlyEvidenceSourceRow(
        f.snapshot.database,
        'enterprise_evidence_rights_revisions',
        scopeKey,
        id(31),
      ),
    ).toBeNull()
    f.snapshot.close()
  })
  it('case chunk와 공유 근거를 중복 제거하고 고정 권리·상태도 일괄 준비합니다', async () => {
    const f = fixture(Array.from({ length: 100 }, () => binding))
    const reader = new DrizzleDecisionWorkItemReader(f.snapshot.database)
    const rows = Array.from({ length: 129 }, (_, n) => revision(id(n + 1000)))
    await reader.prepareListReferences(scope, [...rows, rows[0]!])
    expect(
      f.queries.filter((q) => q.sql.includes(' as bindings')).map((q) => q.params.length),
    ).toEqual([130, 3])
    expect(f.queries).toHaveLength(6)
    for (const query of f.queries.slice(2)) expect(query.params).toHaveLength(2)
    for (const [table, key] of [
      ['enterprise_evidence_source_revisions', id(1)],
      ['enterprise_evidence_source_controls', id(1)],
      ['enterprise_evidence_rights_revisions', id(2)],
      ['enterprise_evidence_source_states', id(3)],
    ])
      expect(readReadonlyEvidenceSourceRow(f.snapshot.database, table!, scopeKey, key!)).toBeNull()
    f.snapshot.close()
  })
  it('다른 조직·모드·손상된 힌트를 미리 해석하지 않고 일반·쓰기 DB와 빈 목록은 조회하지 않습니다', async () => {
    const f = fixture([
      { ...binding, sourceContext: { scope: 'organization', ...scope, organizationId: id(999) } },
      { ...binding, sourceContext: { scope: 'organization', ...scope, dataMode: 'customer' } },
      { ...binding, sourceRevisionId: 'invalid' },
      null,
    ])
    await new DrizzleDecisionWorkItemReader(f.database, true).prepareListReferences(scope, [
      revision(id(10)),
    ])
    expect(f.execute).not.toHaveBeenCalled()
    const reader = new DrizzleDecisionWorkItemReader(f.snapshot.database)
    await reader.prepareListReferences(scope, [revision(null)])
    expect(f.execute).not.toHaveBeenCalled()
    await reader.prepareListReferences(scope, [revision(id(10))])
    expect(f.execute).toHaveBeenCalledTimes(1)
    f.snapshot.close()
  })
})
