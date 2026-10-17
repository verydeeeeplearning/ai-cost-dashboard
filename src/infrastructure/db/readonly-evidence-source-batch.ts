import 'server-only'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PlatformDatabase } from './repositories/platform-database'

type Row = Record<string, unknown>
const tables = [
  'enterprise_evidence_source_revisions',
  'enterprise_evidence_source_controls',
  'enterprise_evidence_rights_revisions',
  'enterprise_evidence_source_states',
] as const
type Table = (typeof tables)[number]
export interface ReadonlyEvidenceSourceReference {
  scopeKey: string
  sourceRevisionId: string
  rightsRevisionId?: string
  sourceStateRevisionId?: string
}
interface Snapshot {
  backend: PlatformDatabase
  active: boolean
  epoch: number
  rows: Map<string, Row | null>
}
const snapshots = new WeakMap<PlatformDatabase, Snapshot>()
const key = (table: string, scopeKey: string, id: string) =>
  JSON.stringify([table, scopeKey, id.toLowerCase()])
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)

/** 명시 RO token의 수명 안에서만 공유하며 일반 DB·쓰기에는 등록하지 않습니다. */
export function installReadonlyEvidenceSourceBatch(
  database: PlatformDatabase,
  backend: PlatformDatabase,
) {
  const snapshot: Snapshot = { backend, active: true, epoch: 0, rows: new Map() }
  snapshots.set(database, snapshot)
  return {
    clear() {
      snapshot.epoch++
      snapshot.rows.clear()
    },
    close() {
      snapshot.active = false
      snapshot.epoch++
      snapshot.rows.clear()
    },
  }
}
export function hasReadonlyEvidenceSourceBatch(database: PlatformDatabase): boolean {
  return snapshots.get(database)?.active === true
}
export function readReadonlyEvidenceSourceRow(
  database: PlatformDatabase,
  table: string,
  scopeKey: string,
  id: string,
): Row | null | undefined {
  const snapshot = snapshots.get(database)
  if (!snapshot) return undefined
  if (!snapshot.active) throw new Error('Readonly snapshot closed')
  const row = snapshot.rows.get(key(table, scopeKey, id))
  return row === undefined ? undefined : structuredClone(row)
}

/** 원시 행만 준비하고 payload·관계·현재 권리 검증은 기존 읽기 위치에 남깁니다. */
export async function prepareReadonlyEvidenceSourceBatch(
  database: PlatformDatabase,
  references: readonly ReadonlyEvidenceSourceReference[],
): Promise<void> {
  const snapshot = snapshots.get(database)
  if (!snapshot) return
  if (!snapshot.active) throw new Error('Readonly snapshot closed')
  const epoch = snapshot.epoch
  const pending = new Map<string, Row | null>()
  async function load(table: Table, scopeKey: string, identifiers: readonly string[]) {
    const ids = [...new Set(identifiers.filter(uuid).map((id) => id.toLowerCase()))].filter(
      (id) => !snapshot!.rows.has(key(table, scopeKey, id)),
    )
    const column = table === 'enterprise_evidence_source_controls' ? 'source_revision_id' : 'id'
    for (let start = 0; start < ids.length; start += 128) {
      const chunk = ids.slice(start, start + 128)
      const requested = new Set(chunk)
      const result = await snapshot!.backend.execute(
        sql`select * from ${sql.identifier(table)} where scope_key=${scopeKey} and ${sql.identifier(column)} in (${sql.join(
          chunk.map((id) => sql`${id}::uuid`),
          sql`,`,
        )})`,
      )
      if (!snapshot!.active) throw new Error('Readonly snapshot closed')
      const found = new Set<string>()
      for (const row of result.rows) {
        const id = row[column]
        if (
          row.scope_key !== scopeKey ||
          !uuid(id) ||
          !requested.has(id.toLowerCase()) ||
          found.has(id.toLowerCase())
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        found.add(id.toLowerCase())
        pending.set(key(table, scopeKey, id), structuredClone(row))
      }
      for (const id of chunk) if (!found.has(id)) pending.set(key(table, scopeKey, id), null)
    }
  }
  const scopes = new Map<
    string,
    { sources: Set<string>; rights: Set<string>; states: Set<string> }
  >()
  for (const ref of references) {
    const group = scopes.get(ref.scopeKey) ?? {
      sources: new Set<string>(),
      rights: new Set<string>(),
      states: new Set<string>(),
    }
    if (uuid(ref.sourceRevisionId)) group.sources.add(ref.sourceRevisionId.toLowerCase())
    if (uuid(ref.rightsRevisionId)) group.rights.add(ref.rightsRevisionId.toLowerCase())
    if (uuid(ref.sourceStateRevisionId)) group.states.add(ref.sourceStateRevisionId.toLowerCase())
    scopes.set(ref.scopeKey, group)
  }
  for (const [scopeKey, group] of scopes) {
    const sources = [...group.sources]
    await load(tables[0], scopeKey, sources)
    await load(tables[1], scopeKey, sources)
    for (const id of sources) {
      const identity = key(tables[1], scopeKey, id)
      const row = pending.has(identity) ? pending.get(identity) : snapshot.rows.get(identity)
      if (uuid(row?.current_rights_revision_id))
        group.rights.add(row.current_rights_revision_id.toLowerCase())
      if (uuid(row?.current_state_revision_id))
        group.states.add(row.current_state_revision_id.toLowerCase())
    }
    await load(tables[2], scopeKey, [...group.rights])
    await load(tables[3], scopeKey, [...group.states])
  }
  if (!snapshot.active) throw new Error('Readonly snapshot closed')
  if (snapshot.epoch === epoch)
    for (const [identity, row] of pending) snapshot.rows.set(identity, row)
}
