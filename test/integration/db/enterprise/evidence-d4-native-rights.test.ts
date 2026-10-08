import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createEvidenceAcceptancePg } from '../../../support/enterprise-evidence-acceptance-pg'
import {
  callNativeMutation,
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

const enabled = process.env.ENTERPRISE_EVIDENCE_NATIVE_PG === '1'
const findings: Record<string, unknown>[] = []
let f: NativeEvidencePg | undefined
const reportRoot = '.data/evidence-d4-reverify/native-six-path'

describe.skipIf(!enabled)('d4 권리 회수 여섯 경로의 독립 native PostgreSQL 검증', () => {
  beforeAll(async () => {
    f = await createEvidenceAcceptancePg()
    expect(f.infoA.pid).not.toBe(f.infoB.pid)
    expect(f.infoA.server_version).toMatch(/^16\./)
  }, 120_000)

  afterAll(async () => {
    await mkdir(reportRoot, { recursive: true })
    const report = {
      executionHead: 'd4b44b63c33f37fb3ab61cac283b50d81ad7423a',
      ownerRepair: '25fa7a1',
      data: 'scope05 synthetic demo actor/organization/costs; original 913725 private canary',
      adapters: 'actual migrated native PostgreSQL, production HTTP factories/UoW/repositories',
      database: 'localhost:5549/acdb_integration; no environment connection string',
      transport: 'typed Route Handler Request adapter; Next/TCP is not exercised here',
      connectionA: f?.infoA ?? null,
      connectionB: f?.infoB ?? null,
      commonUowRetry: 'production common UoW has no 40001 callback retry',
      assertions: '403/404, no canary, unchanged business/audit/success keys/fixed binding',
      findings,
      findingsHash: nativeEvidenceHash(findings),
      counts: {
        pass: findings.filter((row) => row.status === 'PASS').length,
        fail: findings.filter((row) => row.status === 'FAIL').length,
      },
      criterionOverallPass: false,
      customerConnection: 'CUSTOMER-01..05 deferred; no actual customer or production credentials',
    }
    await writeFile(reportRoot + '/findings.json', JSON.stringify(report, null, 2) + '\n')
    await f?.close()
  }, 30_000)

  for (const name of nativeMutationPaths) {
    it(
      name + ': 독립 B 회수 commit 뒤 replay와 새 요청을 거부합니다',
      async () => {
        if (!f) throw new Error('native fixture 필요')
        const finding: Record<string, unknown> = { path: name, scenario: 'committed-revocation' }
        try {
          await setNativeSourceRights(f, 'allowed')
          const c = await createNativeMutationCase(f)
          const spec = createNativeMutationSpecs(f, c).find((item) => item.name === name)!
          const key = randomUUID()
          const first = await callNativeMutation(spec, key)
          finding.firstStatus = first.status
          expect(first.status, JSON.stringify(first.body)).toBe(spec.status)
          const stableReplay = await callNativeMutation(spec, key)
          expect(stableReplay.status).toBe(spec.status)
          expect(stableReplay.body).toEqual(first.body)
          const before = await nativeMutationState(f, spec)
          const available = await nativeLineageProof(f, c)
          expect(available.currentRights?.permissions.read).toBe('allowed')
          expect(available.currentRights?.permissions.process).toBe('allowed')
          expect(available.currentRights?.permissions.internal_report).toBe('allowed')
          const denied = await setNativeSourceRights(f, 'denied')
          const revoked = await nativeLineageProof(f, c)
          const replay = await callNativeMutation(spec, key)
          const fresh = await callNativeMutation(spec)
          const after = await nativeMutationState(f, spec)
          const actual = {
            replayDenied: [403, 404].includes(replay.status),
            freshDenied: [403, 404].includes(fresh.status),
            businessAndAuditUnchanged: before.hash === after.hash,
            successKeysUnchanged: before.successfulKeysHash === after.successfulKeysHash,
            canaryAbsent: !JSON.stringify([replay.body, fresh.body]).includes('913725'),
            historicalBindingUnchanged:
              available.immutableBindingHash === revoked.immutableBindingHash,
            historicalCaptureRightsAllowed: revoked.binding.rights.permissions.read === 'allowed',
            currentRightsDenied:
              revoked.currentRights?.permissions.read === 'denied' &&
              revoked.currentRights.permissions.process === 'denied' &&
              revoked.currentRights.permissions.internal_report === 'denied',
          }
          Object.assign(finding, {
            actual,
            before,
            after,
            lineageBefore: available,
            lineageAfter: revoked,
            revocationRevisionId: denied.id,
            replay: { status: replay.status, body: replay.body },
            fresh: { status: fresh.status, body: fresh.body },
            status: Object.values(actual).every(Boolean) ? 'PASS' : 'FAIL',
          })
          expect(actual).toEqual(Object.fromEntries(Object.keys(actual).map((key) => [key, true])))
        } catch (error) {
          finding.status = 'FAIL'
          finding.error =
            error instanceof Error ? { name: error.name, message: error.message } : String(error)
          throw error
        } finally {
          findings.push(finding)
          await setNativeSourceRights(f, 'allowed')
        }
      },
      60_000,
    )

    it(
      name + ': A snapshot 뒤 B 회수가 commit되면 같은 엄격 거부 기준을 만족합니다',
      async () => {
        if (!f) throw new Error('native fixture 필요')
        const finding: Record<string, unknown> = { path: name, scenario: 'stale-repeatable-read' }
        const observation: NativeRaceObservation = {
          timeline: [],
          writeCallbacks: 0,
          bCommits: 0,
          errors: [],
        }
        try {
          await setNativeSourceRights(f, 'allowed')
          const c = await createNativeMutationCase(f)
          const spec = createNativeMutationSpecs(f, c, nativeRightsRaceUow(f, observation)).find(
            (item) => item.name === name,
          )!
          const before = await nativeMutationState(f, spec)
          const available = await nativeLineageProof(f, c)
          const response = await callNativeMutation(spec)
          const after = await nativeMutationState(f, spec)
          const revoked = await nativeLineageProof(f, c)
          const actual = {
            denied: [403, 404].includes(response.status),
            businessAndAuditUnchanged: before.hash === after.hash,
            successKeysUnchanged: before.successfulKeysHash === after.successfulKeysHash,
            canaryAbsent: !JSON.stringify(response.body).includes('913725'),
            historicalBindingUnchanged:
              available.immutableBindingHash === revoked.immutableBindingHash,
            independentBCommit: observation.bCommits === 1,
            currentRightsDenied:
              revoked.currentRights?.permissions.read === 'denied' &&
              revoked.currentRights.permissions.process === 'denied' &&
              revoked.currentRights.permissions.internal_report === 'denied',
          }
          Object.assign(finding, {
            actual,
            before,
            after,
            lineageBefore: available,
            lineageAfter: revoked,
            response: { status: response.status, body: response.body },
            observation,
            status: Object.values(actual).every(Boolean) ? 'PASS' : 'FAIL',
          })
          // 503 serialization failure는 권리 거부의 403/404 GREEN으로 바꾸지 않는다.
          expect(actual).toEqual(Object.fromEntries(Object.keys(actual).map((key) => [key, true])))
        } catch (error) {
          finding.status = 'FAIL'
          finding.error =
            error instanceof Error ? { name: error.name, message: error.message } : String(error)
          throw error
        } finally {
          findings.push(finding)
          await setNativeSourceRights(f, 'allowed')
        }
      },
      60_000,
    )
  }
})
