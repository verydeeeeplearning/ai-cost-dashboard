import { createHash, randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import type { DecisionCaseFieldsDto } from '@/application/enterprise/dtos/decisions'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { fixedEvidenceRevision } from './enterprise-evidence'
import { createEvidenceAcceptancePg } from './enterprise-evidence-acceptance-pg'
import type { MutationSpec } from './enterprise-evidence-mutation-full-oracle'
import { callRoute } from './http'
import { ORG_ID } from './platform-db'

export const nativeMutationPaths = [
  'decision.create',
  'decision.revise',
  'decision.preview',
  'decision.freeze',
  'decision.record',
  'portfolio.decision',
] as const
export type NativeMutationPath = (typeof nativeMutationPaths)[number]
export type NativeEvidencePg = Awaited<ReturnType<typeof createEvidenceAcceptancePg>>
export const nativeEvidenceHash = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')

/** 원래 913725 canary와 여섯 업무 경로를 실제 PostgreSQL의 정식 고정 자료로 만든다. */
export async function createNativeMutationCase(f: NativeEvidencePg) {
  const row = f.portfolio.cases[0]!
  const scope = f.portfolio.scope
  const context = f.portfolio.context
  const target = {
    type: 'service' as const,
    serviceId: row.service.service.id,
    serviceRevisionId: row.service.revision.id,
  }
  const evidence = row.decision.alternatives[0]!.evidence.filter(
    (ref) => ref.scope === 'organization',
  )
  if (evidence.length !== 1) throw new Error('정식 organization 근거 하나가 필요합니다.')
  const fields: DecisionCaseFieldsDto = {
    name: 'd4 native 권리 canary 안건',
    purpose: '원래 913725 합성 파생값의 권리 회수 검증',
    decisionType: 'operating_model',
    ownerRole: 'operator',
    targets: [target],
    period: row.decision.revision.period,
    currency: 'KRW',
    costBasis: 'period_cost',
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
    deadline: null,
    reviewPolicyRevisionId: null,
    constraints: [],
    baselineKey: 'base',
    candidates: ['base', 'api'].map((key, index) => ({
      key,
      name: key,
      changeType: 'api' as const,
      period: row.decision.revision.period,
      costCoverage: 'direct_only' as const,
      missingCostFields: [],
      qualityRatio: null,
      outcome: { status: 'unknown' as const, reasonCode: 'OUTCOME_UNCONFIRMED' },
      components: [
        {
          target,
          execution: null,
          period: row.decision.revision.period,
          humanMinutes: '40',
          costLines: [
            {
              economicEventKey: 'source-' + key,
              sourceLineKey: 'invoice-' + key,
              recognitionBasis: 'period_cost' as const,
              period: row.decision.revision.period,
              inclusion: 'included' as const,
              exclusionReason: null,
              includedInEconomicEventKey: null,
              cost: {
                status: 'calculated' as const,
                value: { amount: index ? '913725' : '800000', currency: 'KRW' },
              },
            },
          ],
        },
      ],
      assumptions: [{ field: 'cost', statement: '실제 invoice가 아닌 합성 비용 가정' }],
      evidence,
    })),
  }
  const dependencies = { ...f.portfolio.dependencies, unitOfWork: f.uow }
  const decisions = new EnterpriseDecisions(dependencies)
  const decision = await decisions.create(context, {
    scope,
    logicalCommandId: randomUUID(),
    fields,
  })
  const command = {
    scope,
    caseId: decision.decisionCase.id,
    expectedCaseRevisionId: decision.revision.id,
  }
  const preview = await decisions.preview(context, command)
  const evaluation = await decisions.freeze(context, {
    ...command,
    logicalCommandId: randomUUID(),
    previewFingerprint: preview.previewFingerprint,
  })
  const choice = {
    ...f.portfolio.choices[0]!,
    id: randomUUID(),
    caseRevisionId: decision.revision.id,
    alternativeRevisionId: decision.alternatives[1]!.id,
    evaluationRunId: evaluation.id,
    evaluationFingerprint: evaluation.document.fingerprint,
    dependsOnChoiceIds: [],
  }
  const investments = new EnterpriseInvestments(dependencies)
  const portfolio = await investments.revisePortfolio(context, {
    scope,
    fields: {
      ...f.portfolio.fields,
      name: 'd4 native 권리 canary 조합',
      choices: [choice],
      selectedChoiceIds: [choice.id],
      constraints: [],
    },
  })
  const portfolioInput = {
    scope,
    portfolioId: portfolio.identity.id,
    revisionId: portfolio.revision.id,
  }
  const portfolioPreview = await investments.preview(context, portfolioInput)
  const frozen = await investments.freeze(context, {
    ...portfolioInput,
    expectedGeneration: 1,
    previewFingerprint: portfolioPreview.fingerprint,
  })
  return {
    context,
    scope,
    fields,
    decision,
    evaluation,
    preview,
    portfolio,
    frozen,
    evidence,
    target,
  }
}

type NativeMutationCase = Awaited<ReturnType<typeof createNativeMutationCase>>

export function createNativeMutationSpecs(
  f: NativeEvidencePg,
  c: NativeMutationCase,
  unitOfWork: EnterpriseUnitOfWork = f.uow,
): MutationSpec[] {
  const dependencies = {
    ...f.portfolio.dependencies,
    unitOfWork,
    idempotency: { ...f.portfolio.dependencies.idempotency, unitOfWork },
  }
  const decisions = createEnterpriseDecisionRoutes(dependencies)
  const investments = createEnterpriseInvestmentRoutes(dependencies)
  const casePath =
    '/api/organizations/' + ORG_ID + '/enterprise/decision-cases/' + c.decision.decisionCase.id
  const params = { organizationId: ORG_ID, caseId: c.decision.decisionCase.id }
  const create = { dataMode: 'demo', ...c.fields }
  const evaluation = { dataMode: 'demo', expectedCaseRevisionId: c.decision.revision.id }
  const spec = (
    name: NativeMutationPath,
    handler: MutationSpec['handler'],
    path: string,
    body: Record<string, unknown>,
    businessTables: string[],
    routeParams: Record<string, string> = params,
  ): MutationSpec => ({
    name,
    handler,
    path,
    body,
    differentBody: body,
    params: routeParams,
    status: name === 'decision.preview' ? 200 : 201,
    businessTables,
  })
  return [
    spec(
      'decision.create',
      decisions.casesCreate,
      '/api/organizations/' + ORG_ID + '/enterprise/decision-cases',
      create,
      [
        'enterprise_decision_cases',
        'enterprise_decision_case_revisions',
        'enterprise_decision_alternative_revisions',
      ],
      { organizationId: ORG_ID },
    ),
    spec(
      'decision.revise',
      decisions.caseRevise,
      casePath + '/revisions',
      { ...create, expectedRevisionId: c.decision.revision.id, expectedGeneration: 1 },
      [
        'enterprise_decision_cases',
        'enterprise_decision_case_revisions',
        'enterprise_decision_alternative_revisions',
      ],
    ),
    spec(
      'decision.preview',
      decisions.decisionPreview,
      casePath + '/evaluations/preview',
      evaluation,
      ['enterprise_decision_evaluations', 'enterprise_decision_records'],
    ),
    spec(
      'decision.freeze',
      decisions.decisionFreeze,
      casePath + '/evaluations',
      { ...evaluation, previewFingerprint: c.preview.previewFingerprint },
      ['enterprise_decision_evaluations', 'enterprise_decision_records'],
    ),
    spec(
      'decision.record',
      decisions.decisionRecord,
      casePath + '/decisions',
      {
        ...evaluation,
        evaluationRunId: c.evaluation.id,
        expectedCurrentDecisionRecordId: null,
        selectionType: 'defer',
        selectedAlternativeRevisionId: null,
        reason: '합성 결정 기록',
        conditions: [],
      },
      ['enterprise_decision_records', 'enterprise_decision_cases'],
    ),
    spec(
      'portfolio.decision',
      investments.portfolioDecide,
      '/api/organizations/' +
        ORG_ID +
        '/enterprise/portfolios/' +
        c.portfolio.identity.id +
        '/decisions',
      {
        dataMode: 'demo',
        evaluationRunId: c.frozen.id,
        fingerprint: c.frozen.document.fingerprint,
        disposition: 'deferred',
        reason: '합성 보류',
        expectedCurrentDecisionId: null,
      },
      ['enterprise_portfolio_decisions', 'enterprise_portfolios'],
      { organizationId: ORG_ID, portfolioId: c.portfolio.identity.id },
    ),
  ]
}

export function nativeMutationRequest(spec: MutationSpec, key: string = randomUUID()) {
  return new Request('http://127.0.0.1:3181' + spec.path, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer synthetic-session',
      'Content-Type': 'application/json',
      Origin: 'http://127.0.0.1:3181',
      'Idempotency-Key': key,
    },
    body: JSON.stringify(spec.body),
  })
}
export const callNativeMutation = (spec: MutationSpec, key?: string) =>
  callRoute(spec.handler, nativeMutationRequest(spec, key), spec.params)

/** B에서 실제 current head를 CAS로 저장하며 역사적 capture rights는 고치지 않는다. */
export async function setNativeSourceRights(f: NativeEvidencePg, permission: 'allowed' | 'denied') {
  return f.uowB.writeSnapshot(async (tx) => {
    const control = await tx.evidence.getSourceControl(f.evidenceContext, f.source.id)
    if (!control?.currentRightsRevisionId) throw new Error('현재 권리 head가 필요합니다.')
    const before = await tx.evidence.getRightsRevision(
      f.evidenceContext,
      control.currentRightsRevisionId,
    )
    if (!before) throw new Error('현재 권리 개정이 필요합니다.')
    if (
      ['read', 'process', 'internal_report'].every(
        (key) => before.permissions[key as 'read' | 'process' | 'internal_report'] === permission,
      )
    )
      return before
    const revision = fixedEvidenceRevision({
      ...before,
      id: randomUUID(),
      parentRevisionId: before.id,
      revisionNo: before.revisionNo + 1,
      permissions: {
        ...before.permissions,
        read: permission,
        process: permission,
        internal_report: permission,
      },
    })
    if (
      !(await tx.evidence.saveRightsRevision(f.evidenceContext, {
        revision,
        expectedRevisionId: before.id,
        expectedGeneration: before.revisionNo,
      }))
    )
      throw new Error('B 권리 CAS 충돌')
    return revision
  })
}

export async function nativeLineageProof(f: NativeEvidencePg, c: NativeMutationCase) {
  return f.uowB.readSnapshot(async (tx) => {
    const ref = c.evidence[0]!
    const binding = await tx.evidence.readFixedEvidenceBinding(
      f.evidenceContext,
      ref.revisionId,
      ref.applicabilityRevisionId,
      c.target.serviceRevisionId,
    )
    if (!binding) throw new Error('정식 고정 근거 사슬이 필요합니다.')
    const control = await tx.evidence.getSourceControl(f.evidenceContext, binding.source.id)
    if (!control?.currentRightsRevisionId) throw new Error('현재 권리 head가 필요합니다.')
    const currentRights = await tx.evidence.getRightsRevision(
      f.evidenceContext,
      control.currentRightsRevisionId,
    )
    return { binding, currentRights, control, immutableBindingHash: nativeEvidenceHash(binding) }
  })
}

async function nativeRows(pool: Pool, tables: string[]) {
  const rows: Record<string, unknown[]> = {}
  for (const name of [...new Set(tables)]) {
    if (!/^[a-z_]+$/.test(name)) throw new Error('고정 table 이름만 사용합니다.')
    rows[name] = (
      await pool.query(
        'select row_to_json(t) as row from ' + name + ' t order by row_to_json(t)::text',
      )
    ).rows
  }
  return { rows, hash: nativeEvidenceHash(rows) }
}

/** 거부 응답의 완료 key는 허용하되 새 성공 key·업무·감사 행은 허용하지 않는다. */
export async function nativeMutationState(f: NativeEvidencePg, spec: MutationSpec) {
  const business = await nativeRows(f.b, [...spec.businessTables, 'audit_events'])
  const successfulKeys = (
    await f.b.query(
      'select actor_user_id,key,route,request_hash,response_status,response_body from ' +
        "idempotency_keys where status='completed' and response_status<400 " +
        'order by actor_user_id,key',
    )
  ).rows
  return { ...business, successfulKeys, successfulKeysHash: nativeEvidenceHash(successfulKeys) }
}

export interface NativeRaceObservation {
  readonly timeline: { event: string; at: string }[]
  writeCallbacks: number
  bCommits: number
  errors: { name: string; code: string | null }[]
}

/** 제품 UoW를 그대로 사용하며 최초 A snapshot 직후에만 독립 B commit을 넣는다. */
export function nativeRightsRaceUow(f: NativeEvidencePg, observation: NativeRaceObservation) {
  let armed = true
  async function run<T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T> {
    return f.uow.writeSnapshot(async (tx) => {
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
            event: 'A repeatable-read write snapshot established',
            at: new Date().toISOString(),
          })
          await setNativeSourceRights(f, 'denied')
          observation.bCommits++
          observation.timeline.push({
            event: 'B independent current rights commit completed',
            at: new Date().toISOString(),
          })
        }
        return await work(tx)
      } catch (error) {
        let cause: unknown = error
        const seen = new Set<unknown>()
        while (cause instanceof Error && !seen.has(cause)) {
          seen.add(cause)
          const code = 'code' in cause && typeof cause.code === 'string' ? cause.code : null
          observation.errors.push({ name: cause.name, code })
          cause = cause.cause
        }
        throw error
      }
    })
  }
  const unitOfWork: EnterpriseUnitOfWork = {
    readSnapshot: <T>(work: (tx: EnterpriseReadPorts) => Promise<T>) => f.uow.readSnapshot(work),
    writeSnapshot: run,
    run,
  }
  return unitOfWork
}
