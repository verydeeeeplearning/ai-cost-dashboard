import 'server-only'
import { createHash } from 'node:crypto'
import { serialize, deserialize } from 'node:v8'
import { sql } from 'drizzle-orm'
import { readReadonlyQueryFingerprints, type ReadonlyQueryRecipe } from './readonly-query-batch'
import { SQL, Param, Name, StringChunk } from 'drizzle-orm'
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
    batchQueries?: number
    batchFallbacks?: number
    proofsReused?: boolean
    queryPlanComplete?: boolean
    queryPlanMismatches?: { sql: string }[]
  }) => void
} = {}
function key(statement: unknown, trustedTablesOnly = true): string | null {
  if (!(statement instanceof SQL)) return null
  const query = dialect.sqlToQuery(statement)
  // 이 고정 스키마 조회는 상태를 변경하지 않습니다. SET·DDL·다른 함수는 아래에서 계속 초기화합니다.
  if (
    query.params.length === 0 &&
    query.sql.trim().replace(/\s+/g, ' ') ===
      "select to_regclass('enterprise_decision_case_external_targets') as cases, to_regclass('enterprise_decision_component_external_targets') as components"
  )
    return JSON.stringify(['decision-target-schema', query.sql])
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

const nativeQueryCopies = new WeakMap<object, Buffer | null>()
function nativeQueryValue(value: unknown): boolean {
  if (value === null || typeof value !== 'object')
    return typeof value !== 'function' && typeof value !== 'symbol'
  const prototype = Object.getPrototypeOf(value)
  if ([Date.prototype, Buffer.prototype, Uint8Array.prototype].includes(prototype)) return true
  if (Array.isArray(value)) {
    if (prototype !== Array.prototype) return false
    if (
      Object.keys(value).some(
        (key) => String(Number(key)) !== key || Number(key) < 0 || Number(key) >= value.length,
      )
    )
      return false
  } else if (prototype !== Object.prototype) return false
  return Object.values(Object.getOwnPropertyDescriptors(value)).every(
    (descriptor) => 'value' in descriptor && nativeQueryValue(descriptor.value),
  )
}
/** 네이티브 DB 값만 V8로 복제하고 사용자 타입·prototype은 기존 복제를 유지합니다. */
function cloneQuery<T>(value: T): T {
  if (!value || typeof value !== 'object') return clone(value)
  let bytes = nativeQueryCopies.get(value)
  if (bytes === undefined) {
    bytes = nativeQueryValue(value) ? serialize(value) : null
    nativeQueryCopies.set(value, bytes)
  }
  // Buffer pool까지 공유하지 않는 독립 입력에서 복원합니다.
  return bytes === null ? clone(value) : (deserialize(new Uint8Array(bytes)) as T)
}

/** 이전 요청의 Date·배열·SQL 조각을 나중에 바꿔도 재조회 계획은 같은 매개변수를 사용합니다. */
function fixedQuery(statement: SQL): SQL {
  function chunk(value: unknown): unknown {
    if (value instanceof SQL) {
      const chunks = value.queryChunks.map(chunk)
      return Object.assign(new SQL(chunks as SQL['queryChunks']), value, { queryChunks: chunks })
    }
    if (value instanceof Param) return new Param(clone(value.value), value.encoder)
    if (value instanceof Name) return new Name(value.value)
    if (value instanceof StringChunk) return new StringChunk([...value.value])
    if (Array.isArray(value)) return value.map(chunk)
    parameterKey(value)
    return clone(value)
  }
  return chunk(statement) as SQL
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
  derived?: Set<string>
  read?: (statement: SQL) => Promise<{ rows: Record<string, unknown>[] }>
  markUntracked?: () => void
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
  let reads = 0
  const seeds = await prepare(async (statement) => {
    if (!primer.active()) throw new Error('Readonly snapshot closed')
    if (!key(statement)) throw new PlatformError('INTEGRITY_VIOLATION')
    reads++
    const result = await (primer.read ? primer.read(statement) : primer.backend.execute(statement))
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
  if (prepared.size && reads === 0) primer.markUntracked?.()
  for (const [identity, result] of prepared)
    if (!primer.cache.has(identity)) {
      primer.cache.set(identity, Promise.resolve(result))
      primer.derived?.add(identity)
    }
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
    | 'tca_ledger'
    | 'portfolio'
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
export interface ReadonlyQueryPlan {
  readonly queries: readonly CapturedQueryRecipe[]
  readonly fingerprint: string
  readonly proofs: ReadonlyMap<string, Promise<unknown>>
}
// 원래 드라이버 값을 보관하며, 새 snapshot의 DB 지문이 같을 때만 복제해 사용합니다.
const queryPlanValues = new WeakMap<
  ReadonlyQueryPlan,
  ReadonlyMap<string, { readonly fingerprint: string; readonly value: unknown }>
>()
type CapturedQueryRecipe = ReadonlyQueryRecipe & {
  readonly fingerprint: string
}
const planHash = (queries: readonly CapturedQueryRecipe[]) => {
  const hash = createHash('sha256')
  for (const query of [...queries].sort((a, b) => a.key.localeCompare(b.key)))
    hash.update(query.key).update('\0').update(query.fingerprint).update('\0')
  return hash.digest('hex')
}
export function createReadonlyQuerySnapshot(
  database: PlatformDatabase,
  options?: { trackQueries: boolean },
) {
  let active = true
  let epoch = 0
  let hits = 0,
    misses = 0
  const resets = new Map<string, number>()
  const cache = new Map<string, Promise<unknown>>()
  let planComplete = options?.trackQueries === true
  let batchQueries = 0,
    batchFallbacks = 0,
    proofsReused = false
  const queryPlanMismatches: { sql: string }[] = []
  const recipes = new Map<string, CapturedQueryRecipe>()
  const used = new Set<string>()
  const derived = new Set<string>()
  const remember = (cacheKey: string, statement: SQL, result: unknown) => {
    if (!planComplete) return
    const value = result as { rows?: unknown; fields?: unknown }
    if (
      !Array.isArray(value.rows) ||
      !Array.isArray(value.fields) ||
      !value.fields.length ||
      value.fields.some(
        (field) => !field || typeof field.name !== 'string' || !Number.isInteger(field.dataTypeID),
      ) ||
      new Set(value.fields.map((field) => field.name)).size !== value.fields.length
    ) {
      planComplete = false
      return
    }
    try {
      const fixed = fixedQuery(statement)
      if (key(fixed) !== cacheKey) throw new Error('읽기 계획의 매개변수가 다릅니다.')
      recipes.set(cacheKey, {
        key: cacheKey,
        statement: fixed,
        fields: value.fields,
        fingerprint: recipes.get(cacheKey)?.fingerprint ?? '',
      })
    } catch {
      planComplete = false
    }
  }
  const wrapped = new Proxy(database, {
    get(target, name) {
      if (name === 'execute')
        return async (statement: unknown) => {
          if (!active) throw new Error('Readonly snapshot closed')
          const cacheKey = key(statement)
          if (!cacheKey) {
            if (options?.trackQueries) {
              planComplete = false
              proofSnapshot.values.clear()
            }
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
          if (!derived.has(cacheKey)) used.add(cacheKey)
          let result = cache.get(cacheKey)
          if (!result) {
            misses++
            result = Promise.resolve(target.execute(statement as SQL)).then((value) => {
              remember(cacheKey, statement as SQL, value)
              return clone(value)
            })
            cache.set(cacheKey, result)
            result.catch(() => {
              if (cache.get(cacheKey) === result) cache.delete(cacheKey)
            })
          } else hits++
          const value = await result
          if (!active) throw new Error('Readonly snapshot closed')
          return options?.trackQueries ? cloneQuery(value) : clone(value)
        }
      const value = Reflect.get(target, name, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  const proofSnapshot: FixedProofSnapshot = { active: true, values: new Map(), hits: 0, misses: 0 }
  fixedProofSnapshots.set(wrapped, proofSnapshot)
  const evidenceBatch = installReadonlyEvidenceSourceBatch(
    wrapped,
    options?.trackQueries ? wrapped : database,
  )
  queryPrimers.set(wrapped, {
    backend: database,
    active: () => active,
    epoch: () => epoch,
    cache,
    ...(options?.trackQueries
      ? {
          derived,
          read: (statement: SQL) => wrapped.execute(statement),
          markUntracked: () => {
            planComplete = false
            proofSnapshot.values.clear()
          },
        }
      : {}),
  })
  return {
    database: wrapped,
    async warm(plan: ReadonlyQueryPlan) {
      if (!active) throw new Error('Readonly snapshot closed')
      if (!options?.trackQueries) return
      await database.execute(sql`savepoint readonly_query_prefetch`)
      try {
        if (plan.queries.some((recipe) => key(recipe.statement) !== recipe.key))
          throw new Error('이전 읽기 계획의 원문이 바뀌었습니다.')
        const results = await readReadonlyQueryFingerprints(database, plan.queries)
        batchQueries = plan.queries.length
        for (const recipe of plan.queries) {
          const result = results.get(recipe.key)
          if (!result) throw new Error('읽기 묶음의 결과가 누락되었습니다.')
          recipes.set(recipe.key, { ...recipe, fingerprint: result })
          const previous = queryPlanValues.get(plan)?.get(recipe.key)
          if (previous && result === previous.fingerprint)
            cache.set(recipe.key, Promise.resolve(previous.value))
        }
        // 모든 의존 SELECT의 현재 행이 같을 때만 고정 본문·산술 proof를 재사용합니다.
        // actor 권한·현재 시점의 원천 권리·출력 목적 판단은 원래 use case에서 계속 실행합니다.
        if (planComplete && planHash([...recipes.values()]) === plan.fingerprint) {
          for (const [identity, value] of plan.proofs) proofSnapshot.values.set(identity, value)
          for (const recipe of plan.queries) used.add(recipe.key)
          proofsReused = true
        } else if (readonlyQuerySnapshotDiagnostics.report) {
          for (const recipe of plan.queries) {
            const current = recipes.get(recipe.key)
            if (current?.fingerprint === recipe.fingerprint) continue
            queryPlanMismatches.push({ sql: dialect.sqlToQuery(recipe.statement).sql })
            if (queryPlanMismatches.length === 3) break
          }
        }
        await database.execute(sql`release savepoint readonly_query_prefetch`)
      } catch {
        await database.execute(sql`rollback to savepoint readonly_query_prefetch`)
        await database.execute(sql`release savepoint readonly_query_prefetch`)
        batchFallbacks++
        cache.clear()
        recipes.clear()
        proofSnapshot.values.clear()
        proofsReused = false
      }
    },
    async capturePlan(): Promise<ReadonlyQueryPlan | null> {
      if (!active) throw new Error('Readonly snapshot closed')
      if (!planComplete) return null
      const queries = [...recipes.values()].filter((recipe) => used.has(recipe.key))
      if (!queries.length || queries.length !== used.size) return null
      await database.execute(sql`savepoint readonly_query_capture`)
      try {
        const missing = queries.filter((recipe) => !recipe.fingerprint)
        const fingerprints = await readReadonlyQueryFingerprints(database, missing)
        batchQueries += missing.length
        const verified = queries.map((recipe) => {
          const fingerprint = recipe.fingerprint || fingerprints.get(recipe.key)
          if (!fingerprint) throw new Error('현재 읽기 지문이 누락되었습니다.')
          return { ...recipe, fingerprint }
        })
        const values = new Map<string, { fingerprint: string; value: unknown }>()
        for (const recipe of verified) {
          const value = (await cache.get(recipe.key)) as { rows?: unknown } | undefined
          // 빈 결과에서는 pg_typeof 열 지문이 없으므로 기존 드라이버로 다시 읽습니다.
          if (value && Array.isArray(value.rows) && value.rows.length)
            values.set(recipe.key, { fingerprint: recipe.fingerprint, value })
        }
        const plan = {
          queries: verified,
          fingerprint: planHash(verified),
          proofs: new Map(proofSnapshot.values),
        }
        queryPlanValues.set(plan, values)
        await database.execute(sql`release savepoint readonly_query_capture`)
        return plan
      } catch {
        await database.execute(sql`rollback to savepoint readonly_query_capture`)
        await database.execute(sql`release savepoint readonly_query_capture`)
        batchFallbacks++
        return null
      }
    },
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
        batchQueries,
        batchFallbacks,
        proofsReused,
        queryPlanComplete: planComplete,
        queryPlanMismatches,
        resets: [...resets]
          .map(([sql, count]) => ({ sql, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5),
      })
    },
  }
}
