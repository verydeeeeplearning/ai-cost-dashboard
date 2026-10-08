import { createHash, randomUUID } from 'node:crypto'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { fixedEvidenceRevision } from './enterprise-evidence'
import type { MutationSpec } from './enterprise-evidence-mutation-full-oracle'
import type { NativeEvidencePg, NativeRaceObservation } from './evidence-d4-native-rights'
import { USER_ID, ORG_ID } from './platform-db'
import {
  correctionNativeNextBearer,
  correctionNativeNextOrigin,
} from './evidence-correction-native-next-server'

export const correctionNativeNextHead = '69661030a4fc5fad4cf4249fb7804d91d99e89ea'
export const correctionWireHash = (text: string) => createHash('sha256').update(text).digest('hex')

/** 실제 TCP를 사용하며 같은 문자열 본문과 멱등 키를 재요청에 그대로 전달한다. */
export async function postCorrectionNativeNext(spec: MutationSpec, key: string, wireBody: string) {
  const response = await fetch(correctionNativeNextOrigin + spec.path, {
    method: 'POST',
    headers: {
      Origin: correctionNativeNextOrigin,
      Authorization: correctionNativeNextBearer,
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: wireBody,
    signal: AbortSignal.timeout(60_000),
  })
  const text = await response.text()
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers),
    body: text ? (JSON.parse(text) as unknown) : null,
    request: { key, wireBody, sha256: correctionWireHash(wireBody) },
    responseText: text,
    responseHash: correctionWireHash(text),
  }
}

/** 새 성공 여부와 별개로 예약/lease/저장 응답 metadata를 모두 읽는다. */
export async function correctionNativeReservation(f: NativeEvidencePg, key: string) {
  const result = await f.b.query<{
    actor_user_id: string
    key: string
    route: string
    request_hash: string
    status: 'in_progress' | 'completed'
    response_status: number | null
    response_body: unknown
    created_at: Date
    expires_at: Date
  }>(
    'select actor_user_id,key,route,request_hash,status,response_status,response_body,' +
      'created_at,expires_at from idempotency_keys where actor_user_id=$1 and key=$2',
    [USER_ID, key],
  )
  return result.rows.map((row) => ({
    ...row,
    claimedAt: row.created_at.toISOString(),
    leaseExpiresAt: row.expires_at.toISOString(),
  }))
}

export interface AllowedNativeRaceObservation extends NativeRaceObservation {
  committedRights?: { id: string; hash: string; revisionNo: number }
}

/** 허용 상태를 유지하는 새 권리 개정 한 건만 B에서 commit해 실제40001을 만든다. */
export function correctionAllowedHeadRaceUow(
  f: NativeEvidencePg,
  observation: AllowedNativeRaceObservation,
): EnterpriseUnitOfWork {
  let armed = true
  const run = <T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>) =>
    f.uow.writeSnapshot(async (tx) => {
      observation.writeCallbacks++
      try {
        if (armed) {
          armed = false
          await tx.currentAccess.requireReadAccess({
            actor: f.portfolio.context.actor,
            organizationId: ORG_ID,
            action: 'enterprise.read',
          })
          observation.timeline.push({
            event: 'A repeatable-read snapshot established before allowed head correction',
            at: new Date().toISOString(),
          })
          const revision = await f.uowB.writeSnapshot(async (other) => {
            const control = await other.evidence.getSourceControl(f.evidenceContext, f.source.id)
            if (!control?.currentRightsRevisionId) throw new Error('현재 권리 head 필요')
            const before = await other.evidence.getRightsRevision(
              f.evidenceContext,
              control.currentRightsRevisionId,
            )
            if (!before) throw new Error('현재 권리 개정 필요')
            for (const use of ['read', 'process', 'internal_report'] as const)
              if (before.permissions[use] !== 'allowed') throw new Error('허용 권리 필요')
            const next = fixedEvidenceRevision({
              ...before,
              id: randomUUID(),
              parentRevisionId: before.id,
              revisionNo: before.revisionNo + 1,
              restrictions: [...before.restrictions, 'SYNTHETIC_ALLOWED_HEAD_CORRECTION'],
            })
            if (
              !(await other.evidence.saveRightsRevision(f.evidenceContext, {
                revision: next,
                expectedRevisionId: before.id,
                expectedGeneration: before.revisionNo,
              }))
            )
              throw new Error('합성 허용 개정 CAS 충돌')
            return next
          })
          observation.committedRights = {
            id: revision.id,
            hash: revision.payloadHash,
            revisionNo: revision.revisionNo,
          }
          observation.bCommits++
          observation.timeline.push({
            event: 'B allowed current rights new revision CAS commit completed',
            at: new Date().toISOString(),
          })
        }
        return await work(tx)
      } catch (error) {
        let cause: unknown = error
        const seen = new Set<unknown>()
        while (cause instanceof Error && !seen.has(cause)) {
          seen.add(cause)
          observation.errors.push({
            name: cause.name,
            code: 'code' in cause && typeof cause.code === 'string' ? cause.code : null,
          })
          cause = cause.cause
        }
        throw error
      }
    })
  return {
    readSnapshot: <T>(work: (tx: EnterpriseReadPorts) => Promise<T>) => f.uow.readSnapshot(work),
    writeSnapshot: run,
    run,
  }
}

export interface NativeNextReservationObservation {
  at: string
  event: string
  rows: Awaited<ReturnType<typeof correctionNativeReservation>>
}

/** 실제 reserve가 commit된 뒤 guard 전에 B로 예약 행을 관측한다. */
export function correctionReservationUow(
  f: NativeEvidencePg,
  base: EnterpriseUnitOfWork,
  key: string,
  observations: NativeNextReservationObservation[],
): EnterpriseUnitOfWork {
  const run = <T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>) =>
    base.writeSnapshot(async (tx) => {
      observations.push({
        at: new Date().toISOString(),
        event: 'B observes actual key reservation before route transaction guard',
        rows: await correctionNativeReservation(f, key),
      })
      return work(tx)
    })
  return {
    readSnapshot: <T>(work: (tx: EnterpriseReadPorts) => Promise<T>) => base.readSnapshot(work),
    writeSnapshot: run,
    run,
  }
}
