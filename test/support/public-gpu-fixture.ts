import { createPublicElectricityFixture } from './public-electricity-fixture'
import { createPublicGpuServices } from '@/infrastructure/enterprise/public-gpu-services'
import { createPublicGpuRoutes } from '@/infrastructure/http/routes/enterprise-public-gpu-api'
import { createPublicGpuCloudPrepareRoutes } from '@/infrastructure/http/routes/enterprise-public-gpu-cloud-prepare-api'
import { createPublicFixedFxServices } from '@/infrastructure/db/public-fixed-fx-services'
import { createPublicFixedFxRoutes } from '@/infrastructure/http/routes/enterprise-public-fixed-fx-api'
import { randomUUID } from 'node:crypto'
import { callRoute } from './http'
import type {
  PublicGpuPreviewDto,
  PublicGpuConsumptionDto,
  PublicGpuSelection,
} from '@/application/enterprise/dtos/public-gpu-profile'

export async function createPublicGpuFixture(options: { readonly requestAt?: Date } = {}) {
  const f = await createPublicElectricityFixture(options)
  try {
    const evidence = {
      uow: { run: f.observationUow.run.bind(f.observationUow) },
      clock: { now: () => f.context.now.toISOString() },
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    }
    const deps = { ...f.deps, capabilities: { ...f.deps.capabilities, provider_offerings: true } }
    const services = createPublicGpuServices({
      unitOfWork: f.observationUow,
      evidence,
      decisions: f.decisions,
      capabilities: deps.capabilities,
      requestNow: () => new Date(f.context.now),
    })
    const routeDependencies = {
      ...f.deps,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.observationUow },
    }
    const fxServices = await createPublicFixedFxServices({
      database: f.f.database.db,
      observationUnitOfWork: f.observationUow,
      evidence,
      hasher: f.deps.hasher,
      requestNow: () => new Date(f.context.now),
    })
    return {
      ...f,
      deps,
      gpuServices: services,
      gpuRoutes: createPublicGpuRoutes({
        ...routeDependencies,
        services,
        requestNow: () => new Date(f.context.now),
      }),
      gpuCloudRoutes: createPublicGpuCloudPrepareRoutes({
        ...routeDependencies,
        company: services.company,
      }),
      fixedFxServices: fxServices,
      fixedFxRoutes: createPublicFixedFxRoutes({ ...routeDependencies, services: fxServices }),
    }
  } catch (error) {
    await f.close()
    throw error
  }
}

/** 동일 정상 HTTP 명령으로 공개 FX·회사 cloud 설정·가격·TCA를 준비합니다. 별도 DB fixture를 만들지 않습니다. */
export async function recordPublicGpuFixture(
  f: Awaited<ReturnType<typeof createPublicGpuFixture>>,
) {
  const s = f.selection,
    org = { organizationId: s.organizationId }
  const post = async (
    route: Parameters<typeof callRoute>[0],
    path: string,
    body: object,
    params: Record<string, string>,
  ) => {
    const result = await callRoute(route, f.f.request(path, 'POST', body, randomUUID()), params)
    if (result.status !== 201)
      throw new Error(`GPU 정상 준비 실패: ${result.status} ${JSON.stringify(result.body)}`)
    return result.body
  }
  const cloud = (await post(
    f.gpuCloudRoutes.prepareCloudAlternative,
    `/api/organizations/${s.organizationId}/enterprise/decision-cases/${s.caseId}/evaluations/${s.evaluationRunId}/public-gpu/prepare-cloud-alternative`,
    { dataMode: s.dataMode, evaluationFingerprint: s.evaluationFingerprint },
    { ...org, caseId: s.caseId, evaluationRunId: s.evaluationRunId },
  )) as PublicGpuSelection
  await post(
    f.gpuRoutes.capturePublic,
    `/api/organizations/${s.organizationId}/enterprise/public-gpu-reference/from-capture`,
    { dataMode: s.dataMode },
    org,
  )
  await post(
    f.fixedFxRoutes.prepare,
    `/api/organizations/${s.organizationId}/enterprise/public-fx-reference/from-fixed-capture`,
    { dataMode: s.dataMode },
    org,
  )
  const preview = (await f.gpuServices.reader.preview(f.context, {
    organizationId: s.organizationId,
    dataMode: s.dataMode,
    caseId: s.caseId,
    evaluationRunId: cloud.evaluationRunId,
    evaluationFingerprint: cloud.evaluationFingerprint,
    alternativeRevisionId: cloud.alternativeRevisionId,
  })) as PublicGpuPreviewDto
  const candidate = preview.candidates.find((v) => v.instanceType === 'p5.48xlarge' && v.available)
  if (!candidate) throw new Error('서버의 고정 GPU 후보가 없습니다.')
  const consumed = (await post(
    f.gpuRoutes.fromProfile,
    `/api/organizations/${s.organizationId}/enterprise/decision-cases/${s.caseId}/evaluations/${cloud.evaluationRunId}/public-gpu/from-profile`,
    {
      dataMode: s.dataMode,
      evaluationFingerprint: cloud.evaluationFingerprint,
      alternativeRevisionId: cloud.alternativeRevisionId,
      profileCandidateId: candidate.id,
    },
    { ...org, caseId: s.caseId, evaluationRunId: cloud.evaluationRunId },
  )) as PublicGpuConsumptionDto
  const selection: PublicGpuSelection = {
    organizationId: s.organizationId,
    dataMode: s.dataMode,
    caseId: s.caseId,
    evaluationRunId: consumed.workflowEvaluationRunId,
    evaluationFingerprint: consumed.workflowFingerprint,
    alternativeRevisionId: cloud.alternativeRevisionId,
  }
  const pins = await f.observationUow.readSnapshot(async (tx) => {
    const caseIdentity = await tx.cases.getById(selection, selection.caseId)
    return {
      caseIdentity,
      caseRevision: caseIdentity?.currentRevisionId
        ? await tx.cases.getRevision(selection, caseIdentity.currentRevisionId)
        : null,
      alternative: await tx.cases.getAlternativeRevision(
        selection,
        selection.alternativeRevisionId,
      ),
      ledger: await tx.costLedgers.getLedgerRevision(selection, consumed.ledgerRevisionId),
      tca: await tx.tcaEvaluations.getById(selection, consumed.tcaEvaluationRunId),
    }
  })
  if (!pins.caseRevision || !pins.alternative || !pins.ledger || !pins.tca)
    throw new Error('정상 고정 GPU 근거가 없습니다.')
  return { selection, consumed, caseRevisionId: pins.caseRevision.id, ...pins }
}
