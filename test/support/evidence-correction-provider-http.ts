import { createHash, randomUUID } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { enterpriseEvidenceRefSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import type { DecisionCaseFieldsDto } from '@/application/enterprise/dtos/decisions'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import { callRoute } from './http'
import { createD4ProviderPublicFixture } from './evidence-d4-provider-public'

export const correctionProviderHash = (value: string | Uint8Array) =>
  createHash('sha256').update(value).digest('hex')

const businessTables = [
  'enterprise_decision_cases',
  'enterprise_decision_case_revisions',
  'enterprise_decision_alternatives',
  'enterprise_decision_alternative_revisions',
  'enterprise_decision_evaluations',
  'enterprise_decision_records',
  'audit_events',
] as const

/** 실제 typed HTTP factory·PGlite·UoW만 호출한다. TCP/운영 인증·고객 연결을 주장하지 않는다. */
export async function createEvidenceCorrectionProviderHttpFixture() {
  const f = await createD4ProviderPublicFixture()
  const logs: Record<string, unknown>[] = []
  const responses: Record<string, unknown>[] = []
  const dependencies = {
    ...f.dependencies,
    requestNow: () => f.context.now,
    idempotency: {
      ...f.dependencies.idempotency,
      unitOfWork: f.dependencies.unitOfWork,
    },
    log: (line: string) => logs.push(JSON.parse(line) as Record<string, unknown>),
  }
  const routes = createEnterpriseDecisionRoutes(dependencies)
  const basePath = '/api/organizations/' + f.scope.organizationId + '/enterprise/decision-cases'

  async function request(
    route: keyof typeof routes,
    path: string,
    params: Record<string, string> = { organizationId: f.scope.organizationId },
    method = 'GET',
    body?: unknown,
    idempotencyKey = randomUUID(),
  ) {
    const result = await callRoute(
      routes[route],
      f.request(path, method, body, idempotencyKey),
      params,
    )
    responses.push({
      route,
      path,
      method,
      idempotencyKey: method === 'GET' ? null : idempotencyKey,
      status: result.status,
      headers: Object.fromEntries(result.headers),
      body: result.body,
    })
    return result
  }

  async function businessSnapshot() {
    const rows: Record<string, unknown[]> = {}
    for (const table of businessTables)
      rows[table] = (
        await f.database.client.query<{ row: unknown }>(
          'select row_to_json(t) as row from ' + table + ' t order by row_to_json(t)::text',
        )
      ).rows
    return { rows, hash: correctionProviderHash(canonicalJson(rows)) }
  }

  const fieldsWith = (ref: EnterpriseEvidenceRef): DecisionCaseFieldsDto => ({
    ...f.fields,
    candidates: f.fields.candidates.map((candidate, index) =>
      index === 0 ? { ...candidate, evidence: [ref] } : candidate,
    ),
  })

  async function fixedProof() {
    const bindings = await f.dependencies.unitOfWork.readSnapshot(async (tx) => {
      const result = []
      for (const expected of f.publicProof.bindings) {
        const binding = await tx.evidence.readFixedEvidenceBinding(
          { scope: 'organization', ...f.scope },
          expected.evidence.id,
          expected.applicability.id,
          f.service.revision.id,
        )
        const bytes = await tx.evidence.readCaptureBytes(
          { scope: 'public' },
          expected.capture.id,
          f.context.now.toISOString(),
        )
        result.push({
          entryId: expected.entryId,
          catalogId: expected.catalogId,
          originalPublicSourceLocation: expected.originalPublicSourceLocation,
          originalAsOf: expected.originalAsOf,
          originalRights: expected.originalRights,
          rightsSetting: expected.rightsSetting,
          ref: expected.ref,
          binding,
          rawBytesHash: bytes === null ? null : correctionProviderHash(bytes),
          byteLength: bytes?.byteLength ?? null,
        })
      }
      return result
    })
    return {
      catalogId: f.publicProof.catalogId,
      originalJsonRawBytesHash: f.publicProof.rawBytesHash,
      byteLength: f.publicProof.rawBytes.byteLength,
      syntheticGpuHours: '46720',
      logicalCaptureTime: f.time,
      bindings,
      hash: correctionProviderHash(canonicalJson(bindings)),
    }
  }

  const originalReference = f.originalFields.candidates[0]!.evidence[0]!
  return {
    ...f,
    routes,
    logs,
    responses,
    basePath,
    request,
    businessSnapshot,
    fieldsWith,
    fixedProof,
    originalReferenceClassification: {
      ref: originalReference,
      syntaxAllowed: enterpriseEvidenceRefSchema.safeParse(originalReference).success,
      catalogMetadataId: f.publicProof.catalogId,
      semanticApplicability: 'unregistered fixture identifier',
      canonicalBinding: 'absent in original fixture',
      originalPublicRights: 'unconfirmed',
      originalThreeFailures: 'preserved; not canonical fixed-binding failures',
    },
  }
}
