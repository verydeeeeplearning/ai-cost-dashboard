import 'server-only'
import { SQL } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { PlatformDatabase } from './repositories/platform-database'
import { installReadonlyEvidenceSourceBatch } from './readonly-evidence-source-batch'
import { PlatformError } from '@/application/platform/platform-errors'

const dialect = new PgDialect()
export const readonlyQuerySnapshotDiagnostics: {
  report?: (value: {
    hits: number
    misses: number
    fixedProofHits: number
    fixedProofMisses: number
    resets: { sql: string; count: number }[]
  }) => void
} = {}
function key(statement: unknown, trustedTablesOnly = true): string | null {
  if (!(statement instanceof SQL)) return null
  const query = dialect.sqlToQuery(statement)
  // 저장소가 생성한 일반 SELECT만 재사용합니다. 함수·잠금·세션 값과 복수 문장은 제외합니다.
  const text = query.sql.replace(/'(?:''|[^'])*'/g, "''").replace(/"([a-z_][a-z_0-9]*)"/g, '$1')
  if (
    !/^\s*select\b/i.test(text) ||
    /;|--|\/\*|\b(for|into|with|current_timestamp|current_time|current_date|localtimestamp|localtime)\b/i.test(
      text,
    )
  )
    return null
  if (
    [...text.matchAll(/\b([a-z_][a-z_0-9]*)\s*\(/gi)].some(
      (m) => !/^(in|exists|and|or)$/i.test(m[1]!),
    )
  )
    return null
  const tables = [...text.matchAll(/\b(?:from|join)\s+([a-z_][a-z_0-9]*)/gi)].map((m) => m[1]!)
  if (
    !tables.length ||
    (trustedTablesOnly &&
      tables.some(
        (table) =>
          !/^(enterprise_[a-z_0-9]+|users|organizations|memberships|reference_revisions|reference_revision_evidence|catalog_sources|provider_offering_revisions|provider_offerings|business_services|business_service_revisions|business_service_outcome_definitions|business_service_requirements|observation_entities|observation_revisions|outcome_definition_revisions|measurement_imports|measurement_dataset_revisions|tca_boundary_revisions|tca_boundary_workloads|tca_evaluations|tca_ledgers|tca_ledger_revisions|tca_ledger_lines|tca_cost_line_revisions|tca_cost_line_workloads|provider_price_revisions|provider_application_revisions|workload_requirement_revisions|provider_frozen_inputs|billing_ledger_materializations)$/.test(
            table,
          ),
      ))
  )
    return null
  try {
    return JSON.stringify([query.sql, query.params.map(parameterKey)])
  } catch {
    return null
  }
}
function parameterKey(value: unknown): unknown {
  if (value === null) return ['null']
  if (value === undefined) return ['undefined']
  if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'bigint')
    return [typeof value, String(value)]
  if (typeof value === 'number') return ['number', Object.is(value, -0) ? '-0' : String(value)]
  if (value instanceof Date) return ['date', value.toISOString()]
  if (value instanceof Uint8Array) return ['bytes', Buffer.from(value).toString('base64')]
  if (Array.isArray(value)) return ['array', value.map(parameterKey)]
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype)
    return [
      'object',
      Object.keys(value)
        .sort()
        .map((name) => [name, parameterKey((value as Record<string, unknown>)[name])]),
    ]
  throw new Error('unsupported parameter')
}
function clone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Date) return new Date(value.getTime()) as T
  if (Buffer.isBuffer(value)) return Buffer.from(value) as T
  if (value instanceof Uint8Array) return new Uint8Array(value) as T
  if (Array.isArray(value)) return value.map(clone) as T
  const prototype = Object.getPrototypeOf(value)
  const result = Object.create(prototype)
  const plain = prototype === Object.prototype || prototype === null
  for (const name of Object.keys(value)) {
    const copied = clone((value as Record<string, unknown>)[name])
    // 재귀 복제 중 setter가 생길 수도 있으므로 값을 복제한 뒤 검사합니다.
    if (plain && (prototype === null || !Object.hasOwn(Object.prototype, name)))
      result[name] = copied
    else
      Object.defineProperty(result, name, {
        value: copied,
        writable: true,
        enumerable: true,
        configurable: true,
      })
  }
  return result
}

interface FixedProofSnapshot {
  active: boolean
  values: Map<string, Promise<unknown>>
  hits: number
  misses: number
}
export interface ReadonlyQuerySeed {
  statement: SQL
  rows: readonly Record<string, unknown>[]
}
interface QueryPrimer {
  backend: PlatformDatabase
  active(): boolean
  epoch(): number
  cache: Map<string, Promise<unknown>>
}
const queryPrimers = new WeakMap<PlatformDatabase, QueryPrimer>()

/** 저장소의 정확한 SELECT 결과만 준비합니다. 현재 권한이나 검증 결과를 대신하지 않습니다. */
export async function primeReadonlyQueries(
  database: PlatformDatabase,
  prepare: (
    read: (statement: SQL) => Promise<{ rows: Record<string, unknown>[] }>,
  ) => Promise<readonly ReadonlyQuerySeed[]>,
): Promise<boolean> {
  const primer = queryPrimers.get(database)
  if (!primer) return false
  if (!primer.active()) throw new Error('Readonly snapshot closed')
  const epoch = primer.epoch()
  const seeds = await prepare(async (statement) => {
    if (!primer.active()) throw new Error('Readonly snapshot closed')
    if (!key(statement)) throw new PlatformError('INTEGRITY_VIOLATION')
    const result = await primer.backend.execute(statement)
    if (!primer.active()) throw new Error('Readonly snapshot closed')
    return result
  })
  const prepared = new Map<string, unknown>()
  for (const seed of seeds) {
    const identity = key(seed.statement)
    if (!identity || prepared.has(identity)) throw new PlatformError('INTEGRITY_VIOLATION')
    prepared.set(identity, clone({ rows: seed.rows }))
  }
  if (!primer.active()) throw new Error('Readonly snapshot closed')
  if (primer.epoch() !== epoch) return false
  for (const [identity, result] of prepared)
    if (!primer.cache.has(identity)) primer.cache.set(identity, Promise.resolve(result))
  return true
}
const fixedProofSnapshots = new WeakMap<PlatformDatabase, FixedProofSnapshot>()

/** 고정 평가 본문·참조의 무결성만 재사용합니다. 현재 권리·목적·retention 판단은 호출자가 매번 수행합니다. */
export async function memoReadonlyFixedProof<T>(
  database: PlatformDatabase,
  namespace:
    | 'workflow'
    | 'supply_chain'
    | 'decision_case'
    | 'alternative'
    | 'observation'
    | 'tca'
    | 'provider'
    | 'measurement'
    | 'evidence'
    | 'service'
    | 'analysis_result'
    | 'fact',
  exactRow: unknown,
  load: () => Promise<T>,
): Promise<T> {
  const snapshot = fixedProofSnapshots.get(database)
  // 쓰기 트랜잭션과 일반 저장소에는 명시 RO token이 없으므로 기존 검증을 그대로 실행합니다.
  if (!snapshot) return load()
  if (!snapshot.active) throw new Error('Readonly snapshot closed')
  let identity: string
  try {
    identity = JSON.stringify([namespace, parameterKey(exactRow)])
  } catch {
    return load()
  }
  let result = snapshot.values.get(identity)
  if (!result) {
    snapshot.misses++
    result = Promise.resolve().then(load).then(clone)
    snapshot.values.set(identity, result)
    result.catch(() => {
      if (snapshot.values.get(identity) === result) snapshot.values.delete(identity)
    })
  } else snapshot.hits++
  const value = await result
  if (!snapshot.active) throw new Error('Readonly snapshot closed')
  return clone(value) as T
}

/** READ ONLY 설정 뒤에만 생성하며 한 snapshot 콜백에서만 사용합니다. */
export function createReadonlyQuerySnapshot(database: PlatformDatabase) {
  let active = true
  let epoch = 0
  let hits = 0,
    misses = 0
  const resets = new Map<string, number>()
  const cache = new Map<string, Promise<unknown>>()
  const wrapped = new Proxy(database, {
    get(target, name) {
      if (name === 'execute')
        return async (statement: unknown) => {
          if (!active) throw new Error('Readonly snapshot closed')
          const cacheKey = key(statement)
          if (!cacheKey) {
            if (!key(statement, false)) {
              cache.clear()
              epoch++
              proofSnapshot.values.clear()
              evidenceBatch.clear()
              if (statement instanceof SQL) {
                const signature = dialect.sqlToQuery(statement).sql
                resets.set(signature, (resets.get(signature) ?? 0) + 1)
              }
            }
            const value = await target.execute(statement as SQL)
            if (!active) throw new Error('Readonly snapshot closed')
            return value
          }
          let result = cache.get(cacheKey)
          if (!result) {
            misses++
            result = Promise.resolve(target.execute(statement as SQL)).then(clone)
            cache.set(cacheKey, result)
            result.catch(() => {
              if (cache.get(cacheKey) === result) cache.delete(cacheKey)
            })
          } else hits++
          const value = await result
          if (!active) throw new Error('Readonly snapshot closed')
          return clone(value)
        }
      const value = Reflect.get(target, name, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  const proofSnapshot: FixedProofSnapshot = { active: true, values: new Map(), hits: 0, misses: 0 }
  fixedProofSnapshots.set(wrapped, proofSnapshot)
  const evidenceBatch = installReadonlyEvidenceSourceBatch(wrapped, database)
  queryPrimers.set(wrapped, { backend: database, active: () => active, epoch: () => epoch, cache })
  return {
    database: wrapped,
    close() {
      active = false
      proofSnapshot.active = false
      proofSnapshot.values.clear()
      evidenceBatch.close()
      cache.clear()
      readonlyQuerySnapshotDiagnostics.report?.({
        hits,
        misses,
        fixedProofHits: proofSnapshot.hits,
        fixedProofMisses: proofSnapshot.misses,
        resets: [...resets]
          .map(([sql, count]) => ({ sql, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5),
      })
    },
  }
}
