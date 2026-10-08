import { isDeepStrictEqual } from 'node:util'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { callRoute } from '../../../support/http'
import {
  createMutationDiskDatabase,
  createEvidenceMutationFixture,
  createReviewMutationFixture,
  createApprovalMutationFixture,
  mutationRows,
  mutationHash,
  revokeMutationRole,
  type MutationSpec,
} from '../../../support/enterprise-evidence-mutation-full-oracle'

vi.mock('../../../support/db', () => ({ createTestDatabase: () => createMutationDiskDatabase() }))
type Result = {
  name: string
  check: string
  expected: unknown
  actual: unknown
  status: 'PASS' | 'FAIL'
  beforeHash: string
  beforeRows: unknown
  afterHash: string
  rows: unknown
  response?: unknown
}
const findings: Result[] = []
const evidenceNames = [
  'evidence.source.create',
  'evidence.state',
  'evidence.rights',
  'evidence.applicability',
  'evidence.record',
]
const reviewNames = [
  'decision.create',
  'decision.revise',
  'decision.preview',
  'decision.freeze',
  'decision.record',
  'review.export',
  'portfolio.decision',
]
async function ready(name: string) {
  if (name === 'portfolio.authorization' || name === 'portfolio.budget') {
    const f = await createApprovalMutationFixture()
    return {
      f,
      spec: (name === 'portfolio.budget' ? await f.budgetFixture() : f.specs[0]) as MutationSpec,
    }
  }
  const f = name.startsWith('evidence.')
    ? await createEvidenceMutationFixture()
    : await createReviewMutationFixture()
  return { f, spec: f.specs.find((s) => s.name === name)! }
}

function request(spec: MutationSpec, body = spec.body, key = randomUUID()) {
  return new Request('https://example.test' + spec.path, {
    method: 'POST',
    headers: {
      Origin: 'https://example.test',
      Authorization: 'Bearer synthetic-token',
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify(body),
  })
}
function record(
  spec: MutationSpec,
  check: string,
  expected: unknown,
  actual: unknown,
  before: Awaited<ReturnType<typeof mutationRows>>,
  after: Awaited<ReturnType<typeof mutationRows>>,
  response?: unknown,
) {
  const status = JSON.stringify(expected) === JSON.stringify(actual) ? 'PASS' : 'FAIL'
  findings.push({
    name: spec.name,
    check,
    expected,
    actual,
    status,
    beforeHash: before.hash,
    beforeRows: before.rows,
    afterHash: after.hash,
    rows: after.rows,
    ...(response === undefined ? {} : { response }),
  })
  expect(actual, spec.name + ' ' + check).toEqual(expected)
}
describe('C08·EE-MODEL-11·EE-SYS-05 전체 mutation oracle 독립 대조', () => {
  for (const name of [
    ...evidenceNames,
    ...reviewNames,
    'portfolio.authorization',
    'portfolio.budget',
  ]) {
    it(
      name + ' 같은 key·같은 명령은 결과 1개이며 다른 본문은 저장 없이 거부합니다',
      async () => {
        const { f, spec } = await ready(name)
        try {
          const key = randomUUID()
          const before = await mutationRows(f.database, spec.businessTables)
          const first = await callRoute(spec.handler, request(spec, spec.body, key), spec.params)
          const saved = await mutationRows(f.database, [
            ...spec.businessTables,
            'audit_events',
            'idempotency_keys',
          ])
          record(spec, 'first', spec.status, first.status, before, saved, first.body)
          const repeats = await Promise.all([
            callRoute(spec.handler, request(spec, spec.body, key), spec.params),
            callRoute(spec.handler, request(spec, spec.body, key), spec.params),
          ])
          const repeated = await mutationRows(f.database, [
            ...spec.businessTables,
            'audit_events',
            'idempotency_keys',
          ])
          record(
            spec,
            'same-key-overlapping-retries',
            { statuses: [spec.status, spec.status], sameBody: true, sameRows: true },
            {
              statuses: repeats.map((r) => r.status),
              sameBody: repeats.every((r) => isDeepStrictEqual(r.body, first.body)),
              sameRows: repeated.hash === saved.hash,
            },
            saved,
            repeated,
          )
          const conflict = await callRoute(
            spec.handler,
            request(spec, spec.differentBody, key),
            spec.params,
          )
          const after = await mutationRows(f.database, [
            ...spec.businessTables,
            'audit_events',
            'idempotency_keys',
          ])
          record(
            spec,
            'different-body',
            { status: 409, unchanged: true },
            { status: conflict.status, unchanged: after.hash === saved.hash },
            saved,
            after,
            conflict.body,
          )
          if (spec.staleBody) {
            const beforeStale = await mutationRows(f.database, [
              ...spec.businessTables,
              'audit_events',
            ])
            const stale = await callRoute(spec.handler, request(spec, spec.staleBody), spec.params)
            const afterStale = await mutationRows(f.database, [
              ...spec.businessTables,
              'audit_events',
            ])
            record(
              spec,
              'stale-revision',
              { rejected: true, unchanged: true },
              {
                rejected: [404, 409].includes(stale.status),
                unchanged: afterStale.hash === beforeStale.hash,
              },
              beforeStale,
              afterStale,
              { status: stale.status, body: stale.body },
            )
          }
        } finally {
          await f.database.close()
        }
      },
      60_000,
    )
    for (const revocation of ['role', 'membership'] as const) {
      it(
        name + ' 성공 재전송은 현재 ' + revocation + ' 회수를 다시 확인합니다',
        async () => {
          const { f, spec } = await ready(name)
          try {
            const key = randomUUID()
            const first = await callRoute(spec.handler, request(spec, spec.body, key), spec.params)
            expect(first.status, JSON.stringify(first.body)).toBe(spec.status)
            const saved = await mutationRows(f.database, [...spec.businessTables, 'audit_events'])
            await revokeMutationRole(f.database, revocation)
            const replay = await callRoute(spec.handler, request(spec, spec.body, key), spec.params)
            const fresh = await callRoute(spec.handler, request(spec), spec.params)
            const after = await mutationRows(f.database, [...spec.businessTables, 'audit_events'])
            record(
              spec,
              revocation + '-revoked',
              {
                replayStatus: revocation === 'role' ? 403 : 404,
                freshStatus: revocation === 'role' ? 403 : 404,
                unchanged: true,
                canaryAbsent: true,
              },
              {
                replayStatus: replay.status,
                freshStatus: fresh.status,
                unchanged: after.hash === saved.hash,
                canaryAbsent: !JSON.stringify([replay.body, fresh.body]).includes('913725'),
              },
              saved,
              after,
              {
                replayStatus: replay.status,
                freshStatus: fresh.status,
                bodies: [replay.body, fresh.body],
              },
            )
          } finally {
            await f.database.close()
          }
        },
        60_000,
      )
    }
  }
  for (const name of reviewNames) {
    it(
      name + ' 성공 재전송과 새 명령은 현재 source rights 회수를 검사합니다',
      async () => {
        const f = await createReviewMutationFixture(),
          spec = f.specs.find((s) => s.name === name)!
        try {
          const key = randomUUID(),
            first = await callRoute(spec.handler, request(spec, spec.body, key), spec.params)
          expect(first.status, JSON.stringify(first.body)).toBe(spec.status)
          const before = await mutationRows(f.database, [...spec.businessTables, 'audit_events'])
          const available = await f.rightsProof()
          expect(available.rights?.permissions.process).toBe('allowed')
          await f.revokeRights()
          const revoked = await f.rightsProof()
          expect(revoked.rights?.permissions.process).toBe('denied')
          expect(revoked.rights?.permissions.read).toBe('denied')
          const replay = await callRoute(spec.handler, request(spec, spec.body, key), spec.params)
          const fresh = await callRoute(spec.handler, request(spec), spec.params)
          const after = await mutationRows(f.database, [...spec.businessTables, 'audit_events'])
          record(
            spec,
            'source-rights-revoked',
            { replayDenied: true, freshDenied: true, unchanged: true, canaryAbsent: true },
            {
              replayDenied: [403, 404].includes(replay.status),
              freshDenied: [403, 404].includes(fresh.status),
              unchanged: before.hash === after.hash,
              canaryAbsent: !JSON.stringify([replay.body, fresh.body]).includes('913725'),
            },
            before,
            after,
            {
              firstStatus: first.status,
              lineageBefore: available,
              lineageAfter: revoked,
              replayStatus: replay.status,
              freshStatus: fresh.status,
              bodies: [replay.body, fresh.body],
            },
          )
        } finally {
          await f.database.close()
        }
      },
      60_000,
    )
  }
})
afterAll(async () => {
  const path = resolve('docs/operations/enterprise-ai-economics/evidence-acceptance-v1-v2-followup')
  await mkdir(path, { recursive: true })
  const report = {
    criteria: ['C08', 'EE-MODEL-11', 'EE-SYS-05'],
    head: '6ce5a8d612d54b3ffd58130df6550f7328a1b3ac',
    status: findings.some((r) => r.status === 'FAIL') ? 'FAIL' : 'PARTIAL',
    mode: 'scope05 synthetic demo; actual typed HTTP route factories + production UoW + migrated isolated disk PGlite; auth actor fixture only',
    dbRoot: '.data/evidence-mutation-full-oracle',
    customerConnection: 'CUSTOMER-01..05 deferred; no customer observations',
    nativePostgres:
      'UNRUN; overlapping JS requests on PGlite do not prove native transaction races',
    knownSeparateDefect:
      'EE-DATA-10 native PostgreSQL repeatable-read output-rights race is integration owner scope; not repeated or repaired',
    responseHash: mutationHash(JSON.stringify(findings.map((f) => f.response))),
    results: findings,
  }
  const rawPath = '.data/evidence-mutation-full-oracle/logs/mutation-findings-raw.json'
  const raw = JSON.stringify(report, null, 2) + '\n'
  await mkdir(resolve('.data/evidence-mutation-full-oracle/logs'), { recursive: true })
  await writeFile(resolve(rawPath), raw)
  const counts = (rows: unknown) =>
    Object.fromEntries(
      Object.entries(rows as Record<string, unknown[]>).map(([table, values]) => [
        table,
        values.length,
      ]),
    )
  const summarized = findings.map((item, index) => {
    const { rows, beforeRows, response, ...summary } = item
    const http =
      typeof response === 'object' && response !== null ? (response as Record<string, unknown>) : {}
    return {
      ...summary,
      atomicBefore: counts(beforeRows),
      atomicAfter: counts(rows),
      responseHash: mutationHash(JSON.stringify(response ?? null)),
      http: {
        firstStatus: http.firstStatus,
        replayStatus: http.replayStatus,
        freshStatus: http.freshStatus,
      },
      rawPointer: rawPath + '#/results/' + index,
    }
  })
  await writeFile(
    resolve(path, 'mutation-findings.json'),
    JSON.stringify(
      { ...report, results: summarized, rawEvidence: { path: rawPath, sha256: mutationHash(raw) } },
      null,
      2,
    ) + '\n',
  )
})
