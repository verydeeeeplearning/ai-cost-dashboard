import { randomUUID } from 'node:crypto'
import { createPublicElectricityFixture } from './public-electricity-fixture'
import { createPublicMacroServices } from '@/infrastructure/enterprise/public-macro-services'
import { createPublicMacroRoutes } from '@/infrastructure/http/routes/enterprise-public-macro-api'
import { createPublicEconomicBootstrapRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-bootstrap-api'
import { callRoute } from './http'
import type { DecisionMacroInvestmentPreviewDto } from '@/application/enterprise/dtos/decision-macro-investment'
import { evidenceOrganizationContext } from '@/application/enterprise/evidence-access'

export async function createPublicMacroFixture(options: { readonly requestAt?: Date } = {}) {
  const f = await createPublicElectricityFixture({ omitPublicMacroSource: true, ...options })
  try {
    const evidence = {
      uow: { run: f.observationUow.run.bind(f.observationUow) },
      clock: { now: () => f.context.now.toISOString() },
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    }
    const services = createPublicMacroServices({
      unitOfWork: f.observationUow,
      evidence,
      decisions: f.decisions,
      requestNow: () => new Date(f.context.now),
    })
    const routes = createPublicMacroRoutes({
      ...f.deps,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.observationUow },
      services,
      requestNow: () => new Date(f.context.now),
    })
    const bootstrapRoutes = createPublicEconomicBootstrapRoutes({
      ...f.deps,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.observationUow },
      evidence,
    })
    const recordPolicy = async () => {
      const posted = await callRoute(
        routes.prepareCompany,
        f.f.request(
          `/api/organizations/${f.selection.organizationId}/enterprise/decision-cases/${f.selection.caseId}/evaluations/${f.selection.evaluationRunId}/macro-investment/from-company-profile`,
          'POST',
          {
            dataMode: f.selection.dataMode,
            evaluationFingerprint: f.selection.evaluationFingerprint,
            alternativeRevisionId: f.selection.alternativeRevisionId,
          },
          randomUUID(),
        ),
        {
          organizationId: f.selection.organizationId,
          caseId: f.selection.caseId,
          evaluationRunId: f.selection.evaluationRunId,
        },
      )
      if (posted.status !== 201)
        throw new Error(`회사 현금 정책 준비 실패: ${posted.status} ${JSON.stringify(posted.body)}`)
      const preview = posted.body as DecisionMacroInvestmentPreviewDto
      if (!preview.selectedPolicyId) throw new Error('고정 정책 ID가 없습니다.')
      const saved = await f.observationUow.readSnapshot((tx) =>
        tx.evidence.getEvidence(
          evidenceOrganizationContext(f.bootstrap.scope),
          preview.selectedPolicyId!,
        ),
      )
      if (!saved) throw new Error('고정 회사 현금 정책이 없습니다.')
      return { saved, preview }
    }
    return {
      ...f,
      macroServices: services,
      macroRoutes: routes,
      publicBootstrapRoutes: bootstrapRoutes,
      recordPolicy,
    }
  } catch (error) {
    await f.close()
    throw error
  }
}
