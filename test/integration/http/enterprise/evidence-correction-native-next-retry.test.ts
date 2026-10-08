import { randomUUID } from 'node:crypto'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createEvidenceAcceptancePg } from '../../../support/enterprise-evidence-acceptance-pg'
import {
  createNativeMutationCase,
  createNativeMutationSpecs,
  nativeEvidenceHash,
  nativeLineageProof,
  nativeMutationPaths,
  nativeMutationState,
  nativeRightsRaceUow,
  setNativeSourceRights,
  type NativeEvidencePg,
  type NativeRaceObservation,
} from '../../../support/evidence-d4-native-rights'
import {
  createCorrectionNativeNextServer,
  correctionNativeNextBearer,
  correctionNativeNextOrigin,
  correctionNativeNextRoot,
} from '../../../support/evidence-correction-native-next-server'
import {
  correctionAllowedHeadRaceUow,
  correctionNativeNextHead,
  correctionNativeReservation,
  correctionReservationUow,
  correctionWireHash,
  postCorrectionNativeNext,
  type AllowedNativeRaceObservation,
  type NativeNextReservationObservation,
} from '../../../support/evidence-correction-native-next-journey'

const enabled =
  process.env.ENTERPRISE_EVIDENCE_CORRECTION_NATIVE_NEXT === '1' &&
  process.env.ENTERPRISE_EVIDENCE_NATIVE_PG === '1'
const findings: Record<string, unknown>[] = []
let f: NativeEvidencePg | undefined
let server: Awaited<ReturnType<typeof createCorrectionNativeNextServer>> | undefined
let ready: { status: number; body: unknown } | undefined
let compiled:
  | Awaited<
      ReturnType<Awaited<ReturnType<typeof createCorrectionNativeNextServer>>['compiledRouteProof']>
    >
  | undefined
let originalSourceProof: { path: string; hash: string; bytes: number }[] = []

const originalPaths = [
  'test/support/evidence-d4-native-rights.ts',
  'test/support/evidence-d4-next-server.ts',
  'test/support/enterprise-evidence-acceptance-pg.ts',
  'test/integration/http/enterprise/evidence-mutation-full-oracle.test.ts',
  'test/integration/db/enterprise/evidence-d4-native-rights.test.ts',
  'src/infrastructure/db/enterprise-unit-of-work.ts',
  'src/infrastructure/db/repositories/enterprise-evidence-repository.ts',
  'src/application/enterprise/evidence-reference-access.ts',
]
async function originalSources() {
  return Promise.all(
    originalPaths.map(async (path) => {
      const bytes = await readFile(path)
      return { path, hash: correctionWireHash(bytes.toString('utf8')), bytes: bytes.byteLength }
    }),
  )
}
function fixture() {
  if (!f || !server) throw new Error('native PostgreSQL/Next fixture 필요')
  return { f, server }
}
function assertFinding(finding: Record<string, unknown>, actual: Record<string, boolean>) {
  finding.actual = actual
  finding.status = Object.values(actual).every(Boolean) ? 'PASS' : 'FAIL'
  expect(actual).toEqual(Object.fromEntries(Object.keys(actual).map((key) => [key, true])))
}
async function runFinding(
  path: string,
  scenario: string,
  work: (finding: Record<string, unknown>) => Promise<void>,
) {
  const finding: Record<string, unknown> = { path, scenario }
  try {
    await work(finding)
  } catch (error) {
    finding.status = 'FAIL'
    finding.error =
      error instanceof Error ? { name: error.name, message: error.message } : String(error)
    throw error
  } finally {
    findings.push(finding)
    if (f) await setNativeSourceRights(f, 'allowed')
  }
}

describe.skipIf(!enabled)('기존503 계약에 따른 실제 Next/native PostgreSQL 동일키 재요청', () => {
  beforeAll(async () => {
    await mkdir(correctionNativeNextRoot, { recursive: true })
    originalSourceProof = await originalSources()
    f = await createEvidenceAcceptancePg()
    server = await createCorrectionNativeNextServer()
    const response = await fetch(correctionNativeNextOrigin + '/__fixture/ready', {
      headers: { Authorization: correctionNativeNextBearer },
      signal: AbortSignal.timeout(90_000),
    })
    ready = { status: response.status, body: (await response.json()) as unknown }
    expect(ready.status, JSON.stringify(ready.body)).toBe(200)
    compiled = await server.compiledRouteProof()
  }, 150_000)

  afterAll(async () => {
    if (!enabled) return
    const originalAfter = await originalSources()
    const report = {
      executionHead: correctionNativeNextHead,
      mode: 'actual compiled Next App Router/TCP → typed factory → native PostgreSQL16 A/B',
      scope: 'synthetic actor/bearer/organization/costs/raw evidence and fixed fixture clock',
      sourceReuse:
        'existing d4 helpers unchanged; historical embedded report heads are not executionHead',
      first503Classification: 'retryable_conflict safe rollback under existing HTTP contract',
      nativeDatabase: 'own localhost:5549/acdb_integration; environment credentials unused',
      connections: { A: f?.infoA ?? null, B: f?.infoB ?? null },
      nextReceipt: server?.receipt ?? null,
      ready,
      compiled,
      originalSourceProof,
      originalAfter,
      originalSourcesUnchanged: isDeepStrictEqual(originalAfter, originalSourceProof),
      oldRawEvidencePreservation:
        'parent separately hashes existing .data/evidence-d4; this suite never writes it',
      findings,
      findingsHash: nativeEvidenceHash(findings),
      counts: {
        pass: findings.filter((row) => row.status === 'PASS').length,
        fail: findings.filter((row) => row.status === 'FAIL').length,
      },
      unrun: [
        'production AppRouter composition and real Clerk authentication',
        'real customer/operational accounts, APIs, raw documents or credentials',
        'whole180 acceptance; common automatic bounded-retry policy',
      ],
    }
    await writeFile(
      correctionNativeNextRoot + '/findings.json',
      JSON.stringify(report, null, 2) + '\n',
    )
    await server?.close()
    await f?.close()
    expect(report.originalSourcesUnchanged).toBe(true)
  }, 90_000)

  it('실제 Next compiled App Router와 두 실제 PostgreSQL backend를 사용합니다', () => {
    const { f } = fixture()
    expect(f.infoA.pid).not.toBe(f.infoB.pid)
    expect(f.infoA.server_version).toMatch(/^16\./)
    expect(ready?.body).toMatchObject({ framework: 'Next App Router', port: 3181 })
    expect(compiled?.manifest['/[...fixture]/route']).toBe('app/[...fixture]/route.js')
    expect(compiled?.compiledBytes).toBeGreaterThan(0)
  })

  for (const path of nativeMutationPaths) {
    it(
      path + ': 성공 key 뒤 B회수 commit→동일key/fresh403과 원래 고정 자료를 보존합니다',
      async () =>
        runFinding(path, 'sequential-success-then-revocation', async (finding) => {
          const { f, server } = fixture()
          await setNativeSourceRights(f, 'allowed')
          const c = await createNativeMutationCase(f)
          const spec = createNativeMutationSpecs(f, c).find((row) => row.name === path)!
          server.select(spec)
          const key = randomUUID()
          const wire = JSON.stringify(spec.body)
          const available = await nativeLineageProof(f, c)
          const reservationBefore = await correctionNativeReservation(f, key)
          const first = await postCorrectionNativeNext(spec, key, wire)
          finding.first = first
          expect(first.status, JSON.stringify(first.body)).toBe(spec.status)
          const reservationSuccess = await correctionNativeReservation(f, key)
          const saved = await nativeMutationState(f, spec)
          const allowedReplay = await postCorrectionNativeNext(spec, key, wire)
          const allowedReplayState = await nativeMutationState(f, spec)
          await setNativeSourceRights(f, 'denied')
          const revoked = await nativeLineageProof(f, c)
          const replay = await postCorrectionNativeNext(spec, key, wire)
          const freshKey = randomUUID()
          const fresh = await postCorrectionNativeNext(spec, freshKey, wire)
          const after = await nativeMutationState(f, spec)
          const reservationAfter = await correctionNativeReservation(f, key)
          const freshReservation = await correctionNativeReservation(f, freshKey)
          Object.assign(finding, {
            wire,
            wireHash: correctionWireHash(wire),
            key,
            freshKey,
            available,
            revoked,
            saved,
            allowedReplayState,
            after,
            allowedReplay,
            replay,
            fresh,
            reservationBefore,
            reservationSuccess,
            reservationAfter,
            freshReservation,
          })
          assertFinding(finding, {
            originalSuccess: first.status === spec.status,
            stableAllowedReplay:
              allowedReplay.status === spec.status &&
              isDeepStrictEqual(allowedReplay.body, first.body),
            allowedReplayNoDuplicate:
              saved.hash === allowedReplayState.hash &&
              saved.successfulKeysHash === allowedReplayState.successfulKeysHash,
            replay403: replay.status === 403,
            fresh403: fresh.status === 403,
            noBusinessOrAuditAfterRevocation: saved.hash === after.hash,
            noSuccessfulKeyAfterRevocation: saved.successfulKeysHash === after.successfulKeysHash,
            noCanary: !JSON.stringify([replay.body, fresh.body]).includes('913725'),
            historicalBindingUnchanged:
              available.immutableBindingHash === revoked.immutableBindingHash,
            originalSuccessKeyUnchanged: isDeepStrictEqual(reservationSuccess, reservationAfter),
            successKeyWasCompleted:
              reservationBefore.length === 0 &&
              reservationSuccess[0]?.status === 'completed' &&
              reservationSuccess[0].response_status === spec.status,
            rejectedFreshReservationCompleted403:
              freshReservation[0]?.status === 'completed' &&
              freshReservation[0].response_status === 403,
          })
        }),
      90_000,
    )

    it(
      path + ': 첫503뒤 정확동일key/body TCP재요청은403이며 예약이 붙잡히지 않습니다',
      async () =>
        runFinding(path, '503-same-key-denied-retry', async (finding) => {
          const { f, server } = fixture()
          await setNativeSourceRights(f, 'allowed')
          const c = await createNativeMutationCase(f)
          const key = randomUUID()
          const observation: NativeRaceObservation = {
            timeline: [],
            writeCallbacks: 0,
            bCommits: 0,
            errors: [],
          }
          const reservations: NativeNextReservationObservation[] = []
          const uow = correctionReservationUow(
            f,
            nativeRightsRaceUow(f, observation),
            key,
            reservations,
          )
          const spec = createNativeMutationSpecs(f, c, uow).find((row) => row.name === path)!
          server.select(spec)
          const wire = JSON.stringify(spec.body)
          const journalStart = server.journal.length
          const before = await nativeMutationState(f, spec)
          const available = await nativeLineageProof(f, c)
          const reservationBefore = await correctionNativeReservation(f, key)
          const first = await postCorrectionNativeNext(spec, key, wire)
          const after503 = await nativeMutationState(f, spec)
          const reservationAfter503 = await correctionNativeReservation(f, key)
          const afterFirstLineage = await nativeLineageProof(f, c)
          const retry = await postCorrectionNativeNext(spec, key, wire)
          const afterRetry = await nativeMutationState(f, spec)
          const reservationAfterRetry = await correctionNativeReservation(f, key)
          const repeat = await postCorrectionNativeNext(spec, key, wire)
          const afterRepeat = await nativeMutationState(f, spec)
          const reservationAfterRepeat = await correctionNativeReservation(f, key)
          const finalLineage = await nativeLineageProof(f, c)
          const tcp = server.journal.slice(journalStart)
          Object.assign(finding, {
            key,
            wire,
            wireHash: correctionWireHash(wire),
            first,
            retry,
            repeat,
            observation,
            reservations,
            tcp,
            before,
            after503,
            afterRetry,
            afterRepeat,
            available,
            afterFirstLineage,
            finalLineage,
            reservationBefore,
            reservationAfter503,
            reservationAfterRetry,
            reservationAfterRepeat,
          })
          const firstBody = first.body as { code?: string; retryable?: boolean }
          assertFinding(finding, {
            first503ExistingContract:
              first.status === 503 &&
              firstBody.code === 'STORAGE_UNAVAILABLE' &&
              firstBody.retryable === true,
            exactlyOneBCommit: observation.bCommits === 1,
            actual40001: observation.errors.some((error) => error.code === '40001'),
            reservationWasInProgress: reservations[0]?.rows[0]?.status === 'in_progress',
            releasedAfter503: reservationBefore.length === 0 && reservationAfter503.length === 0,
            exactSameWireAndKey:
              tcp.length === 3 &&
              tcp.every(
                (entry) =>
                  entry.key === key &&
                  entry.requestHash === correctionWireHash(wire) &&
                  entry.requestText === wire,
              ),
            sameKeyRetry403: retry.status === 403,
            sameKeyRepeat403: repeat.status === 403,
            retryReservationCompleted403:
              reservationAfterRetry[0]?.status === 'completed' &&
              reservationAfterRetry[0].response_status === 403,
            repeatedReservationUnchanged: isDeepStrictEqual(
              reservationAfterRetry,
              reservationAfterRepeat,
            ),
            noBusinessOrAudit: [after503, afterRetry, afterRepeat].every(
              (state) => state.hash === before.hash,
            ),
            noSuccessfulKeys: [after503, afterRetry, afterRepeat].every(
              (state) => state.successfulKeysHash === before.successfulKeysHash,
            ),
            noCanary: !JSON.stringify([first.body, retry.body, repeat.body]).includes('913725'),
            historicalBindingUnchanged: [afterFirstLineage, finalLineage].every(
              (proof) => proof.immutableBindingHash === available.immutableBindingHash,
            ),
            currentRightsRemainDenied:
              finalLineage.currentRights?.permissions.read === 'denied' &&
              finalLineage.currentRights.permissions.process === 'denied' &&
              finalLineage.currentRights.permissions.internal_report === 'denied',
          })
        }),
      90_000,
    )
  }

  for (const path of ['decision.create', 'decision.freeze'] as const) {
    it(
      path + ': 허용권리 새head 경합503뒤 동일key성공1회와 stable replay를 보존합니다',
      async () =>
        runFinding(path, '503-same-key-allowed-retry', async (finding) => {
          const { f, server } = fixture()
          await setNativeSourceRights(f, 'allowed')
          const c = await createNativeMutationCase(f)
          const key = randomUUID()
          const observation: AllowedNativeRaceObservation = {
            timeline: [],
            writeCallbacks: 0,
            bCommits: 0,
            errors: [],
          }
          const reservations: NativeNextReservationObservation[] = []
          const uow = correctionReservationUow(
            f,
            correctionAllowedHeadRaceUow(f, observation),
            key,
            reservations,
          )
          const spec = createNativeMutationSpecs(f, c, uow).find((row) => row.name === path)!
          server.select(spec)
          const wire = JSON.stringify(spec.body)
          const journalStart = server.journal.length
          const before = await nativeMutationState(f, spec)
          const available = await nativeLineageProof(f, c)
          const reservationBefore = await correctionNativeReservation(f, key)
          const first = await postCorrectionNativeNext(spec, key, wire)
          const after503 = await nativeMutationState(f, spec)
          const reservationAfter503 = await correctionNativeReservation(f, key)
          const retry = await postCorrectionNativeNext(spec, key, wire)
          const afterRetry = await nativeMutationState(f, spec)
          const reservationAfterRetry = await correctionNativeReservation(f, key)
          const repeat = await postCorrectionNativeNext(spec, key, wire)
          const afterRepeat = await nativeMutationState(f, spec)
          const reservationAfterRepeat = await correctionNativeReservation(f, key)
          const finalLineage = await nativeLineageProof(f, c)
          const tcp = server.journal.slice(journalStart)
          const expectedRows =
            path === 'decision.create'
              ? {
                  enterprise_decision_cases: 1,
                  enterprise_decision_case_revisions: 1,
                  enterprise_decision_alternative_revisions: 2,
                  audit_events: 1,
                }
              : {
                  enterprise_decision_evaluations: 1,
                  enterprise_decision_records: 0,
                  audit_events: 1,
                }
          Object.assign(finding, {
            key,
            wire,
            wireHash: correctionWireHash(wire),
            first,
            retry,
            repeat,
            observation,
            reservations,
            tcp,
            expectedRows,
            before,
            after503,
            afterRetry,
            afterRepeat,
            available,
            finalLineage,
            reservationBefore,
            reservationAfter503,
            reservationAfterRetry,
            reservationAfterRepeat,
          })
          const firstBody = first.body as { code?: string; retryable?: boolean }
          assertFinding(finding, {
            first503ExistingContract:
              first.status === 503 &&
              firstBody.code === 'STORAGE_UNAVAILABLE' &&
              firstBody.retryable === true,
            actual40001: observation.errors.some((error) => error.code === '40001'),
            exactlyOneBAllowedCommit: observation.bCommits === 1,
            reservationWasInProgress: reservations[0]?.rows[0]?.status === 'in_progress',
            releasedAfter503: reservationBefore.length === 0 && reservationAfter503.length === 0,
            exactSameWireAndKey:
              tcp.length === 3 &&
              tcp.every(
                (entry) =>
                  entry.key === key &&
                  entry.requestHash === correctionWireHash(wire) &&
                  entry.requestText === wire,
              ),
            failedAttemptAtomic:
              before.hash === after503.hash &&
              before.successfulKeysHash === after503.successfulKeysHash,
            sameKeyRetrySuccess: retry.status === spec.status,
            stableSuccessfulReplay:
              repeat.status === spec.status && isDeepStrictEqual(retry.body, repeat.body),
            exactlyOneSuccessKey:
              afterRetry.successfulKeys.length === before.successfulKeys.length + 1,
            exactlyExpectedBusinessAndAudit: Object.entries(expectedRows).every(
              ([table, delta]) =>
                afterRetry.rows[table]!.length === before.rows[table]!.length + delta,
            ),
            successfulReplayNoDuplicate:
              afterRetry.hash === afterRepeat.hash &&
              afterRetry.successfulKeysHash === afterRepeat.successfulKeysHash,
            successReservationCompleted:
              reservationAfterRetry[0]?.status === 'completed' &&
              reservationAfterRetry[0].response_status === spec.status,
            repeatedReservationUnchanged: isDeepStrictEqual(
              reservationAfterRetry,
              reservationAfterRepeat,
            ),
            historicalBindingUnchanged:
              available.immutableBindingHash === finalLineage.immutableBindingHash,
            currentAllowedRevisionMatchesB:
              finalLineage.currentRights?.id === observation.committedRights?.id &&
              finalLineage.currentRights?.payloadHash === observation.committedRights?.hash,
            allCurrentUsesAllowed:
              finalLineage.currentRights?.permissions.read === 'allowed' &&
              finalLineage.currentRights.permissions.process === 'allowed' &&
              finalLineage.currentRights.permissions.internal_report === 'allowed',
          })
        }),
      90_000,
    )
  }
})
