import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { FixedDecisionMacroPolicy } from './dtos/decision-macro-investment'
import { investmentToJson } from './dtos/investment-json'
import { evidenceOrganizationContext } from './evidence-access'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
export const COMPANY_MACRO_CASH_METHOD = 'synthetic-company-fixed-investment-cash-flow/1'
export function macroCashSourceBody(body: FixedDecisionMacroPolicy) {
  return {
    format: 'ai-cost-dashboard/fixed-investment-cash-flow-input',
    version: 1,
    organizationId: body.organizationId,
    dataMode: body.dataMode,
    caseId: body.caseId,
    caseRevisionId: body.caseRevisionId,
    evaluationRunId: body.evaluationRunId,
    evaluationFingerprint: body.evaluationFingerprint,
    alternativeRevisionId: body.alternativeRevisionId,
    serviceId: body.serviceId,
    serviceRevisionId: body.serviceRevisionId,
    input: investmentToJson(body.input),
    cashFlowInputHash: body.cashFlowInputHash,
    dataReferences: body.dataReferences,
    syntheticDependency: true,
  }
}
export async function requireMacroCashSource(
  c: RequestContext,
  body: FixedDecisionMacroPolicy,
  tx: EnterpriseReadPorts,
) {
  if (!body.cashFlowSource) return
  const context = evidenceOrganizationContext(body),
    evidence = await tx.evidence.getEvidence(context, body.cashFlowSource.revisionId)
  if (
    !evidence ||
    evidence.payloadHash !== body.cashFlowSource.payloadHash ||
    evidence.method !== COMPANY_MACRO_CASH_METHOD ||
    evidence.population !== body.serviceId
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  await tx.evidence.requireCurrentRights(
    context,
    evidence.sourceRevisionId,
    ['read', 'process'],
    c.now.toISOString(),
  )
  const source = await tx.evidence.getSourceRevision(context, evidence.sourceRevisionId),
    capture = await tx.evidence.getCapture(context, evidence.captureRevisionId)
  if (
    source?.sourceSchemaVersion !== COMPANY_MACRO_CASH_METHOD ||
    capture?.storage.kind !== 'native'
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const bytes = await tx.evidence.readCaptureBytes(context, capture.id, c.now.toISOString())
  if (!bytes) throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
  let raw: unknown
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
  if (canonicalJson(raw) !== canonicalJson(macroCashSourceBody(body)))
    throw new PlatformError('INTEGRITY_VIOLATION')
}
