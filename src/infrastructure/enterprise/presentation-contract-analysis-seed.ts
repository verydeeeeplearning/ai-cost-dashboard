import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseInvestmentComparisons } from '@/application/enterprise/use-cases/investment-comparisons'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import { ContractRecognitionPolicies } from '@/application/enterprise/use-cases/contract-recognition-policies'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type { ContractTransitionPreviewResult } from '@/application/enterprise/dtos/contract-transition-preview'
import {
  createEnterpriseInvestmentRoutes,
  type EnterpriseInvestmentApiDependencies,
} from '@/infrastructure/http/routes/enterprise-investments-api'
import { createContractRecognitionPolicyRoutes } from '@/infrastructure/http/routes/enterprise-contract-recognition-api'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import { createEnterpriseInvestmentPlanRoutes } from '@/infrastructure/http/routes/enterprise-investment-plans-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { businessServiceSchema } from '@/infrastructure/persistence/business-service-schema'
import { commercialContractRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-schema'
import { contractRecognitionPolicySchema } from '@/infrastructure/persistence/contract-recognition-policy-schema'
import { contractConsumptionRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-plan-schema'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import type { seedPresentationContractCases } from './presentation-contract-seed'

const contractView = z.strictObject({
  identity: businessServiceSchema,
  revision: commercialContractRevisionSchema,
})
const policyView = contractView.extend({ policy: contractRecognitionPolicySchema })
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const previewSchema = z.object({
  format: z.literal('ai-cost-dashboard/contract-transition-preview'),
  version: z.literal(1),
  engineVersion: z.string(),
  inputHash: hash,
  resultHash: hash,
  fingerprint: hash,
  inputManifest: z
    .object({
      keep: z.array(
        z.object({ entityId: z.uuid(), revisionId: z.uuid(), payloadHash: hash }).passthrough(),
      ),
      change: z.array(
        z.object({ entityId: z.uuid(), revisionId: z.uuid(), payloadHash: hash }).passthrough(),
      ),
    })
    .passthrough(),
  result: z
    .object({
      organizationId: z.uuid(),
      dataMode: z.literal('demo'),
      asOf: z.string(),
      policyVersion: z.literal('contract-transition-timeline/1'),
      claimEligibility: z.strictObject({ realizedSavings: z.literal(false) }),
    })
    .passthrough(),
  persisted: z.literal(false),
  authorizationCreated: z.literal(false),
})
const consumptionView = z.object({
  identity: businessServiceSchema,
  revision: contractConsumptionRevisionSchema,
  balance: z.object({
    unit: z.string(),
    opening: z.string(),
    additions: z.string(),
    consumed: z.string(),
    expired: z.string(),
    closing: z.string(),
    events: z.array(z.unknown()),
  }),
  paymentCreated: z.literal(false),
  confidence: z.literal('hypothesis'),
})
type Contract = z.infer<typeof contractView>
type PrepaymentDocument = Awaited<ReturnType<EnterpriseInvestmentComparisons['contractPrepayment']>>
type PreviewDocument = Omit<z.infer<typeof previewSchema>, 'result'> & {
  readonly result: ContractTransitionPreviewResult
}
export interface PresentationContractAnalysisCase {
  readonly catalogKey: string
  readonly serviceId: string
  readonly contracts: readonly z.infer<typeof policyView>[]
  readonly previews: readonly {
    readonly key: string
    readonly request: {
      readonly dataMode: 'demo'
      readonly currency: string
      readonly period: Awaited<ReturnType<typeof seedPresentationContractCases>>[number]['period']
      readonly asOf: string
      readonly keep: readonly { entityId: string; revisionId: string }[]
      readonly change: readonly { entityId: string; revisionId: string }[]
    }
    readonly document: PreviewDocument
  }[]
  readonly consumption?: z.infer<typeof consumptionView>
  readonly prepayments?: readonly {
    readonly key: string
    readonly request: {
      readonly dataMode: 'demo'
      readonly contract: { readonly entityId: string; readonly revisionId: string }
      readonly prepaidEventId: string
      readonly asOfMonth: string
      readonly refundPolicy: 'non_refundable' | 'unknown'
    }
    readonly document: PrepaymentDocument
  }[]
}

/** 기존 고정 계약과 정상 API로 인식 정책·잔량·날짜별 비교를 준비합니다. */
export async function seedPresentationContractAnalysisCases(
  deps: EnterpriseInvestmentApiDependencies & {
    readonly currentAccess: EnterpriseCurrentReadAccessReader
  },
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  input: Parameters<typeof seedPresentationContractCases>[2] & {
    readonly contracts: Awaited<ReturnType<typeof seedPresentationContractCases>>
  },
): Promise<readonly PresentationContractAnalysisCase[]> {
  const dataset = readPresentationDataset()
  if (dataset.version !== input.datasetVersion) throw new PlatformError('NOT_FOUND')
  if (!deps.idempotency || !evidenceDeps.idempotency)
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const definitions = dataset.cases.filter((row) => row.family === 'E')
  if (
    input.contracts.length !== 6 ||
    new Set(input.contracts.map((row) => row.catalogKey)).size !== 6
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const actor = await deps.currentActor.current()
  await deps.unitOfWork.readSnapshot(async (tx) => {
    await tx.currentAccess.requireReadAccess({
      actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    })
    for (const definition of definitions) {
      const row = input.contracts.find((value) => value.catalogKey === definition.key)
      const service = input.services.find((value) => value.key === definition.serviceKey)
      if (
        !row ||
        !service ||
        row.serviceId !== service.entityId ||
        row.contracts.length !== (['CS-E01', 'CS-E03'].includes(row.catalogKey) ? 2 : 1)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      for (const contract of row.contracts) {
        const stored = await tx.commercialContracts.getRevision(scope, contract.revision.id)
        if (
          !stored ||
          stored.entityId !== contract.identity.id ||
          stored.payloadHash !== contract.revision.payloadHash ||
          (await enterpriseRevisionHash(contract.revision, deps.hasher)) !== stored.payloadHash
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        for (const evidence of stored.evidence) {
          if (evidence.scope !== 'organization' || evidence.dataType !== 'user_assumption')
            throw new PlatformError('INTEGRITY_VIOLATION')
          const binding = await tx.evidence.readFixedEvidenceBinding(
            { scope: 'organization', ...scope },
            evidence.revisionId,
            evidence.applicabilityRevisionId,
            service.revisionId,
          )
          if (
            !binding ||
            binding.applicability.target.type !== 'business_service' ||
            binding.applicability.target.entityId !== service.entityId ||
            binding.applicability.status !== 'exact'
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
        }
      }
    }
  })
  const base = `/api/organizations/${scope.organizationId}/enterprise`
  const policies = createContractRecognitionPolicyRoutes(deps)
  const previews = createEnterpriseInvestmentComparisonRoutes({
    ...deps,
    contractTransitionRecognitionReader: new ContractRecognitionPolicies(deps),
  })
  const result: PresentationContractAnalysisCase[] = []
  const ref = (contract: Contract) => ({
    entityId: contract.identity.id,
    revisionId: contract.revision.id,
  })
  const monthPeriod = (at: string) => {
    const month = at.slice(0, 7)
    const endMonth =
      month === '2026-12'
        ? '2027-01'
        : `2026-${String(Number(month.slice(5)) + 1).padStart(2, '0')}`
    return {
      start: `${month}-01T00:00:00+09:00`,
      end: `${endMonth}-01T00:00:00+09:00`,
      timeZone: 'Asia/Seoul',
    }
  }
  for (const definition of definitions) {
    const raw = input.contracts.find((row) => row.catalogKey === definition.key)!
    const fixed: z.infer<typeof policyView>[] = []
    for (const [index, original] of raw.contracts.entries()) {
      let contract = original
      // 다음 지급의 서비스 기간을 새 가정·새 개정에 명시합니다. 원본 기간을 소급 변경하지 않습니다.
      if (raw.catalogKey === 'CS-E02') {
        const source = await seedPresentationAssumptionEvidence(evidenceDeps, {
          ...input,
          key: 'CS-E02:recognition-service-periods',
          title: '선납 인식과 다음 지급의 서비스 기간',
          unit: 'KRW',
          population: `U02:${dataset.version}`,
          boundary: JSON.stringify({
            prepayment: {
              amount: '3000000',
              servicePeriod: dataset.planningPeriod,
              refund: 'non_refundable',
            },
            nextPayment: {
              amount: '1000000',
              at: '2026-12-01T00:00:00+09:00',
              servicePeriod: {
                start: '2027-01-01T00:00:00+09:00',
                end: '2027-02-01T00:00:00+09:00',
                timeZone: 'Asia/Seoul',
              },
            },
            confidence: 'hypothesis',
            paymentStatus: 'due',
          }),
          target: {
            type: 'business_service',
            entityId: raw.serviceId,
            revisionId: input.services.find((row) => row.key === definition.serviceKey)!.revisionId,
          },
        })
        const previous = original.revision
        contract = contractView.parse(
          await commands.send(
            createEnterpriseInvestmentRoutes(deps).contractRevise,
            `${base}/commercial-contracts/${original.identity.id}/revisions`,
            { organizationId: scope.organizationId, contractId: original.identity.id },
            {
              dataMode: 'demo',
              expectedRevisionId: previous.id,
              expectedGeneration: previous.revisionNo,
              fields: {
                name: previous.name,
                counterparty: previous.counterparty,
                status: previous.status,
                currency: previous.currency,
                effectivePeriod: { ...previous.effectivePeriod, end: '2027-02-01T00:00:00+09:00' },
                publicPriceReleaseId: null,
                executedAt: null,
                renewalNoticeAt: null,
                renewalNoticeTimeZone: null,
                termination: previous.termination,
                recognitionPolicyRevisionId: null,
                paymentEvents: previous.paymentEvents.map((event) => ({
                  id: event.id,
                  at: event.at,
                  amount: {
                    amount: event.amount.amount.toString(),
                    currency: event.amount.currency,
                  },
                  kind: event.kind,
                  paymentStatus: event.paymentStatus,
                  confidence: event.confidence,
                  evidence: [source.ref],
                })),
                evidence: [source.ref],
              },
            },
            'contract-service-periods',
            raw.catalogKey,
          ),
        )
      }
      const lines = contract.revision.paymentEvents.map((event) => ({
        cashEventId: event.id,
        servicePeriod:
          raw.catalogKey === 'CS-E02'
            ? event.id.endsWith(':prepayment')
              ? dataset.planningPeriod
              : {
                  start: '2027-01-01T00:00:00+09:00',
                  end: '2027-02-01T00:00:00+09:00',
                  timeZone: 'Asia/Seoul',
                }
            : monthPeriod(event.at),
        inclusion: 'included',
        exclusionReason: null,
      }))
      fixed.push(
        policyView.parse(
          await commands.send(
            policies.revise,
            `${base}/contracts/${contract.identity.id}/recognition-policies`,
            { organizationId: scope.organizationId, contractId: contract.identity.id },
            {
              dataMode: 'demo',
              expectedRevisionId: contract.revision.id,
              expectedGeneration: contract.revision.revisionNo,
              fields: { method: 'equal_months', lines },
            },
            'contract-recognition',
            `${raw.catalogKey}:${index}`,
          ),
        ),
      )
    }
    const requests =
      raw.catalogKey === 'CS-E01'
        ? fixed.map((contract, index) => ({
            key: `${raw.catalogKey}:demand:${index}`,
            asOf: dataset.planningPeriod.start,
            keep: [ref(contract)],
            change: [ref(contract)],
          }))
        : raw.catalogKey === 'CS-E04' || raw.catalogKey === 'CS-E02'
          ? ['10', '11', '12'].map((month) => ({
              key: `${raw.catalogKey}:month:${month}`,
              asOf: `2026-${month}-01T00:00:00+09:00`,
              keep: [ref(fixed[0]!)],
              change: [ref(fixed[0]!)],
            }))
          : (raw.catalogKey === 'CS-E06'
              ? ['2026-10-15T16:00:00+09:00', '2026-10-15T18:00:00+09:00']
              : [dataset.planningPeriod.start]
            ).map((asOf, index) => ({
              key: `${raw.catalogKey}:comparison:${index}`,
              asOf,
              keep: [ref(fixed[0]!)],
              change: [ref(fixed[raw.catalogKey === 'CS-E03' ? 1 : 0]!)],
            }))
    const comparisons: PresentationContractAnalysisCase['previews'][number][] = []
    for (const request of requests) {
      const body = {
        dataMode: 'demo' as const,
        currency: fixed[0]!.revision.currency,
        period: dataset.planningPeriod,
        asOf: request.asOf,
        keep: request.keep,
        change: request.change,
      }
      const packet = previewSchema.parse(
        await commands.send(
          previews.contractTransitionPreview,
          `${base}/contract-transition-previews`,
          { organizationId: scope.organizationId },
          body,
          'contract-transition-preview',
          request.key,
        ),
      )
      if (packet.result.organizationId !== scope.organizationId || packet.result.asOf !== body.asOf)
        throw new PlatformError('INTEGRITY_VIOLATION')
      comparisons.push({
        key: request.key,
        request: body,
        document: {
          ...packet,
          result: packet.result as unknown as ContractTransitionPreviewResult,
        },
      })
    }
    let consumption: z.infer<typeof consumptionView> | undefined
    const prepayments: NonNullable<PresentationContractAnalysisCase['prepayments']>[number][] = []
    if (raw.catalogKey === 'CS-E02') {
      const contract = fixed[0]!
      const consumptionSource = await seedPresentationAssumptionEvidence(evidenceDeps, {
        ...input,
        key: 'CS-E02:planned-consumption',
        title: '공유 검색 약정의 10월 사용 계획',
        unit: 'request',
        population: `U02:${dataset.version}`,
        boundary: JSON.stringify({
          period: monthPeriod(dataset.planningPeriod.start),
          opening: '120000',
          plannedConsumption: '40000',
          unit: 'request',
          sku: 'shared-search',
          region: 'kr',
          confidence: 'hypothesis',
          observedUsage: false,
          refund: 'non_refundable',
        }),
        target: {
          type: 'commercial_contract',
          entityId: contract.identity.id,
          revisionId: contract.revision.id,
        },
      })
      consumption = consumptionView.parse(
        await commands.send(
          createEnterpriseInvestmentPlanRoutes(deps).consumptionCreate,
          `${base}/commercial-contracts/${contract.identity.id}/consumptions`,
          { organizationId: scope.organizationId, contractId: contract.identity.id },
          {
            dataMode: 'demo',
            fields: {
              contractRevision: ref(contract),
              period: monthPeriod(dataset.planningPeriod.start),
              unit: 'request',
              sku: 'shared-search',
              region: 'kr',
              opening: '120000',
              expiresAt: dataset.planningPeriod.end,
              events: [
                {
                  id: 'CS-E02:planned-october-consumption',
                  at: '2026-10-31T23:59:59+09:00',
                  kind: 'consumption',
                  value: '40000',
                  unit: 'request',
                  sku: 'shared-search',
                  region: 'kr',
                  evidence: [consumptionSource.ref],
                },
              ],
            },
          },
          'contract-consumption',
          raw.catalogKey,
        ),
      )
      for (const selection of [
        { month: '2026-10', refundPolicy: 'non_refundable' as const },
        { month: '2026-11', refundPolicy: 'non_refundable' as const },
        { month: '2026-12', refundPolicy: 'non_refundable' as const },
        { month: '2026-11', refundPolicy: 'unknown' as const },
      ]) {
        const request = {
          dataMode: 'demo' as const,
          contract: ref(contract),
          prepaidEventId: contract.revision.paymentEvents.find((event) =>
            event.id.endsWith(':prepayment'),
          )!.id,
          asOfMonth: selection.month,
          refundPolicy: selection.refundPolicy,
        }
        const key = `${raw.catalogKey}:${selection.month}:${selection.refundPolicy}`
        const packet = z
          .object({
            format: z.literal('ai-cost-dashboard/contract-prepayment-preview'),
            version: z.literal(1),
            engineVersion: z.string(),
            inputManifest: z.unknown(),
            inputHash: hash,
            resultHash: hash,
            fingerprint: hash,
            persisted: z.literal(false),
            authorizationCreated: z.literal(false),
            result: z
              .object({
                organizationId: z.uuid(),
                dataMode: z.literal('demo'),
                asOfMonth: z.literal(selection.month),
                policyVersion: z.literal('contract-prepayment-preview/1'),
                paymentStatus: z.literal('due'),
                paymentConfirmed: z.literal(false),
                paymentCreated: z.literal(false),
              })
              .passthrough(),
          })
          .parse(
            await commands.send(
              previews.contractPrepaymentPreview,
              `${base}/contract-prepayment-previews`,
              { organizationId: scope.organizationId },
              request,
              'contract-prepayment-preview',
              key,
            ),
          )
        if (packet.result.organizationId !== scope.organizationId)
          throw new PlatformError('INTEGRITY_VIOLATION')
        prepayments.push({
          key,
          request,
          document: packet as unknown as PrepaymentDocument,
        })
      }
    }
    result.push({
      catalogKey: raw.catalogKey,
      serviceId: raw.serviceId,
      contracts: fixed,
      previews: comparisons,
      ...(consumption ? { consumption } : {}),
      ...(prepayments.length ? { prepayments } : {}),
    })
  }
  return result
}
