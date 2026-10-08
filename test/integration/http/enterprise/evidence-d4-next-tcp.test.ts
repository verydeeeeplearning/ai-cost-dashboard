import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  createReviewMutationFixture,
  mutationHash,
  mutationRows,
  type MutationSpec,
} from '../../../support/enterprise-evidence-mutation-full-oracle'
import {
  createD4NextDatabase,
  createD4NextServer,
  d4NextBearer,
  d4NextOrigin,
  d4NextRoot,
} from '../../../support/evidence-d4-next-server'

vi.mock('../../../support/db', () => ({ createTestDatabase: () => createD4NextDatabase() }))

const enabled = process.env.ENTERPRISE_EVIDENCE_D4_NEXT === '1'
const names = [
  'decision.create',
  'decision.revise',
  'decision.preview',
  'decision.freeze',
  'decision.record',
  'portfolio.decision',
  'review.export',
]
const findings: Record<string, unknown>[] = []
let server: Awaited<ReturnType<typeof createD4NextServer>> | undefined

async function post(spec: MutationSpec, key: string, body = spec.body) {
  const response = await fetch(d4NextOrigin + spec.path, {
    method: 'POST',
    headers: {
      Origin: d4NextOrigin,
      Authorization: d4NextBearer,
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  })
  const text = await response.text()
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers),
    body: text ? (JSON.parse(text) as unknown) : null,
    responseHash: mutationHash(text),
  }
}

describe.skipIf(!enabled)('d4 실제 Next App Router TCP에서 현재 source rights를 재확인한다', () => {
  beforeAll(async () => {
    server = await createD4NextServer()
    const ready = await fetch(d4NextOrigin + '/__fixture/ready', {
      headers: { Authorization: d4NextBearer },
      signal: AbortSignal.timeout(90_000),
    })
    const body: unknown = await ready.json()
    findings.push({
      name: 'compiled-next-app-router',
      status: ready.status === 200 ? 'PASS' : 'FAIL',
      httpStatus: ready.status,
      headers: Object.fromEntries(ready.headers),
      body,
    })
    expect(ready.status, JSON.stringify(body)).toBe(200)
    expect(body).toMatchObject({ framework: 'Next App Router', port: 3181 })
    const compiled = await server.compiledRouteProof()
    findings.push({ name: 'next-compiled-route-manifest', status: 'PASS', ...compiled })
    expect(compiled.manifest['/[...fixture]/route']).toBe('app/[...fixture]/route.js')
    expect(compiled.compiledBytes).toBeGreaterThan(0)
  }, 120_000)

  afterAll(async () => {
    if (!enabled) return
    await mkdir(d4NextRoot, { recursive: true })
    const result = {
      baseline: 'd4b44b63c33f37fb3ab61cac283b50d81ad7423a',
      mode: 'actual Next compiled App Router → typed route factory → production UoW/repository → migrated disk PGlite',
      port: 3181,
      peakInFlight: server?.peakInFlight() ?? null,
      concurrency:
        'controlled two actual TCP request arrival barrier before typed factory; PGlite serializes SQL and does not prove native PostgreSQL races',
      synthetic: ['actor/bearer', 'organization', 'source raw bytes', 'invoice/decision/portfolio'],
      unrun: [
        'production AppRouter composition and Clerk authentication',
        'native PostgreSQL two-connection races (separate owned suite)',
        'real customer or operational integrations',
      ],
      nextReceipt: server?.receipt ?? null,
      results: findings,
    }
    await writeFile(
      resolve(d4NextRoot, 'independent-next-findings.json'),
      JSON.stringify(result, null, 2) + '\n',
    )
    await server?.close()
  }, 90_000)

  it('실제 Next 요청에서 synthetic bearer가 없으면 fixture가 401을 반환한다', async () => {
    const response = await fetch(d4NextOrigin + '/__fixture/ready', {
      signal: AbortSignal.timeout(30_000),
    })
    const body: unknown = await response.json()
    findings.push({
      name: 'synthetic-bearer-required',
      status: response.status === 401 ? 'PASS' : 'FAIL',
      httpStatus: response.status,
      body,
    })
    expect(response.status).toBe(401)
    expect(body).toEqual({ code: 'UNAUTHENTICATED' })
  })

  for (const name of names) {
    it(
      name + ' 성공 key의 TCP 중첩 재시도와 권리 회수 뒤 replay/fresh 거부를 보존한다',
      async () => {
        const fixture = await createReviewMutationFixture()
        const spec = fixture.specs.find((entry) => entry.name === name)!
        const finding: Record<string, unknown> = { name, status: 'UNRUN' }
        findings.push(finding)
        try {
          server!.select(spec)
          const key = randomUUID()
          const first = await post(spec, key)
          finding.first = first
          expect(first.status, JSON.stringify(first.body)).toBe(spec.status)
          const saved = await mutationRows(fixture.database, [
            ...spec.businessTables,
            'audit_events',
            'idempotency_keys',
          ])
          const overlapStart = server!.journal.length
          server!.armOverlap('same-key-replay')
          const repeats = await Promise.all([post(spec, key), post(spec, key)])
          const overlapJournal = server!.journal.slice(overlapStart)
          const repeated = await mutationRows(fixture.database, [
            ...spec.businessTables,
            'audit_events',
            'idempotency_keys',
          ])
          finding.overlap = {
            responses: repeats,
            before: saved,
            after: repeated,
            peakInFlight: server!.peakInFlight(),
            adapterBarrier: 'same-key-replay',
            journal: overlapJournal,
          }
          expect(repeats.map((response) => response.status)).toEqual([spec.status, spec.status])
          expect(repeats.every((response) => isDeepStrictEqual(response.body, first.body))).toBe(
            true,
          )
          expect(repeated.hash).toBe(saved.hash)
          expect(
            Math.max(...overlapJournal.map((entry) => entry.inFlightAtStart)),
          ).toBeGreaterThanOrEqual(2)
          const conflict = await post(spec, key, spec.differentBody)
          const conflicted = await mutationRows(fixture.database, [
            ...spec.businessTables,
            'audit_events',
            'idempotency_keys',
          ])
          finding.conflict = { response: conflict, before: repeated, after: conflicted }
          expect(conflict.status).toBe(409)
          expect(conflicted.hash).toBe(repeated.hash)

          const before = await mutationRows(fixture.database, [
            ...spec.businessTables,
            'audit_events',
          ])
          const available = await fixture.rightsProof()
          expect(available.rights?.permissions.read).toBe('allowed')
          expect(available.rights?.permissions.process).toBe('allowed')
          await fixture.revokeRights()
          const revoked = await fixture.rightsProof()
          expect(revoked.rights?.permissions.read).toBe('denied')
          expect(revoked.rights?.permissions.process).toBe('denied')
          expect(revoked.capture?.rightsRevisionId).toBe(available.capture?.rightsRevisionId)
          server!.armOverlap('after-current-rights-revocation')
          const responses = await Promise.all([post(spec, key), post(spec, randomUUID())])
          const after = await mutationRows(fixture.database, [
            ...spec.businessTables,
            'audit_events',
          ])
          const canaryAbsent = !JSON.stringify(responses.map((response) => response.body)).includes(
            '913725',
          )
          finding.rightsRevocation = {
            lineageBefore: available,
            lineageAfter: revoked,
            replay: responses[0],
            fresh: responses[1],
            before,
            after,
            canaryAbsent,
          }
          expect(responses.every((response) => [403, 404].includes(response.status))).toBe(true)
          expect(after.hash).toBe(before.hash)
          expect(canaryAbsent).toBe(true)
          finding.status = 'PASS'
        } catch (error) {
          finding.status = 'FAIL'
          finding.error =
            error instanceof Error ? { name: error.name, message: error.message } : error
          throw error
        } finally {
          await fixture.database.close()
        }
      },
      90_000,
    )
  }
})
