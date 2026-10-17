import { createDecisionPlanningBrowserFixture } from './decision-workspace-browser-fixture'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { createPublicElectricityServices } from '@/infrastructure/enterprise/public-electricity-services'
import { createPublicElectricityRoutes } from '@/infrastructure/http/routes/enterprise-public-electricity-api'

/** 정상 회사 설정·공개 E02 명령·native 원장·TCA·안건을 재사용하는 격리 fixture입니다. */
export async function createPublicElectricityFixture(
  options: { readonly omitPublicMacroSource?: boolean; readonly requestAt?: Date } = {},
) {
  const f = await createDecisionPlanningBrowserFixture(options)
  try {
    const at = new Date(options.requestAt ?? '2026-10-12T04:00:00.000Z')
    const observationUow = new DrizzleEnterpriseObservationUnitOfWork(f.f.database.db)
    const deps = {
      ...f.deps,
      unitOfWork: observationUow,
      requestNow: () => new Date(at),
      idempotency: { ...f.deps.idempotency, unitOfWork: observationUow },
    }
    const evidence = {
      uow: { run: observationUow.run.bind(observationUow) },
      clock: { now: () => at.toISOString() },
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    }
    const services = createPublicElectricityServices({ ...deps, evidence, decisions: f.decisions })
    const routes = createPublicElectricityRoutes({ ...deps, services })
    const selection = {
      ...f.bootstrap.scope,
      caseId: f.bootstrap.caseId,
      evaluationRunId: f.bootstrap.evaluationRunId,
      evaluationFingerprint: f.model.evaluationFingerprint,
      alternativeRevisionId: f.planning.alternatives.gpu.id,
    }
    const context = { ...f.context, now: at }
    const counts = async () =>
      (
        await f.f.database.client.query<{
          ledgers: number
          tca: number
          workflows: number
          audits: number
          evidence: number
        }>(
          'select (select count(*)::int from tca_ledger_revisions) ledgers,(select count(*)::int from tca_evaluations) tca,(select count(*)::int from enterprise_decision_evaluations) workflows,(select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_evidence_revisions) evidence',
        )
      ).rows[0]!
    return {
      ...f,
      deps: { ...f.deps, requestNow: deps.requestNow },
      context,
      observationUow,
      services,
      routes,
      selection,
      counts,
    }
  } catch (error) {
    await f.close()
    throw error
  }
}
