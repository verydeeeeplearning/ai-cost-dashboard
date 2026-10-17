import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import { readProviderInputRef } from '@/domain/providers/provider-input-consumption'
import 'server-only'
import { Decimal } from '@/domain/value-objects/decimal'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionAxisProfileReader } from '@/application/enterprise/ports/decision-axis-policy'
import {
  SYNTHETIC_DECISION_AXIS_POLICY_KEY,
  type DecisionAxisDescriptor,
  type DecisionAxisPolicyDocument,
} from '@/application/enterprise/dtos/decision-sensitivity-axes'

/** 별도 선언 정책입니다. 가격·청구시간·처리량 관측에서 이 숫자를 역산하지 않습니다. */
export const SYNTHETIC_DECISION_AXIS_PROFILE_V1 = {
  declaredAt: '2026-03-01T00:00:00.000Z',
  wageMultiplier: { low: '0.9', base: '1', high: '1.15' },
  usdKrw: { low: '1200', high: '1800' },
  gpuUtilization: { low: '0.2', base: '0.65', high: '0.9' },
  gpuCapacity: {
    policyKey: 'company/support-fixed-gpu-configuration/1',
    definitionKey: 'fixed-gpu-configuration-throughput/1',
    instanceCount: '1',
    availableHoursPerMonthlySpan: '160',
    throughputPerConfigurationHour: '1000',
  },
} as const
export function createSyntheticDecisionAxisProfileV1(
  referenceData: ReferenceDataRepository,
): DecisionAxisProfileReader {
  return {
    async derive(_c, fixed, tx): Promise<DecisionAxisPolicyDocument> {
      const pin = fixed.selection,
        scope = pin.scope,
        revision = await tx.cases.getRevision(scope, pin.caseRevisionId)
      if (
        !revision ||
        revision.entityId !== pin.caseId ||
        revision.targets.length !== 1 ||
        revision.targets[0]?.type !== 'service'
      )
        throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_AXIS_SINGLE_SERVICE_REQUIRED')
      const serviceId = revision.targets[0].serviceId,
        profile = SYNTHETIC_DECISION_AXIS_PROFILE_V1
      const start = new Date(revision.period.start),
        end = new Date(revision.period.end),
        months =
          (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
          end.getUTCMonth() -
          start.getUTCMonth()
      const monthlySpan =
        months >= 1 &&
        months <= 120 &&
        start.getUTCDate() === end.getUTCDate() &&
        start.getUTCHours() === end.getUTCHours() &&
        start.getUTCMinutes() === end.getUTCMinutes() &&
        start.getUTCSeconds() === end.getUTCSeconds() &&
        start.getUTCMilliseconds() === end.getUTCMilliseconds()
      const evaluation = await tx.evaluations.getWorkflowById(scope, pin.evaluationRunId)
      if (!evaluation || evaluation.document.fingerprint !== fixed.evaluationFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      const gpuCapacity: DecisionAxisPolicyDocument['gpuCapacity'][number][] = []
      if (monthlySpan)
        for (const id of revision.alternativeRevisionIds) {
          const alternative = await tx.cases.getAlternativeRevision(scope, id)
          if (
            !alternative ||
            !['managed', 'self_hosted', 'hybrid'].includes(alternative.changeType)
          )
            continue
          const refs = evaluation.document.result.inputManifest.tcaInputs.filter(
            (r) => r.alternativeRevisionId === id,
          )
          if (refs.length !== 1) continue
          const record = await tx.tcaEvaluations.getById(scope, refs[0]!.runId)
          if (!record || record.document.fingerprint !== refs[0]!.fingerprint)
            throw new PlatformError('INTEGRITY_VIOLATION')
          const ledger = await tx.costLedgers.getLedgerRevision(
            scope,
            record.document.inputManifest.ledgerRevisionId,
          )
          let declaredGpu = false
          for (const line of ledger?.lines ?? []) {
            const ref = readProviderInputRef(line.tags)
            if (!ref) continue
            const input = await tx.providerOfferings?.getFrozenInput(scope, ref.inputId)
            if (!input || input.payloadHash !== ref.inputHash)
              throw new PlatformError('INTEGRITY_VIOLATION')
            const offering = await tx.providerOfferings?.getRevision(
              scope,
              input.offeringRevisionId,
            )
            if (offering?.gpuModel) declaredGpu = true
          }
          const scenario = record.document.scenario
          const selected = new Set(Object.values(scenario.selection))
          if (scenario.hardwareOptions?.some((h) => selected.has(h.optionId))) declaredGpu = true
          if (!declaredGpu) {
            const release = await referenceData.getRelease(scenario.releaseId)
            if (release.options.some((o) => o.kind === 'gpu' && selected.has(o.id)))
              declaredGpu = true
          }
          if (!declaredGpu) continue
          // instance는 해당 고정 TCA 구성 전체 한 벌입니다. GPU 개수·AWS 청구 instance 수를 대신하지 않습니다.
          gpuCapacity.push({
            alternativeRevisionId: id,
            period: revision.period,
            unit: fixed.model.template.demand.unit,
            instanceCount: profile.gpuCapacity.instanceCount,
            availableHours: Decimal.parse(profile.gpuCapacity.availableHoursPerMonthlySpan)
              .times(Decimal.fromInteger(months))
              .toString(),
            throughputPerInstanceHour: profile.gpuCapacity.throughputPerConfigurationHour,
            policyKey: profile.gpuCapacity.policyKey,
            definitionKey: profile.gpuCapacity.definitionKey,
            nativeTcaPin: {
              runId: record.id,
              fingerprint: record.document.fingerprint,
              inputHash: record.document.inputHash,
              resultHash: record.document.resultHash,
              engineArtifactHash: record.document.engineArtifactHash ?? null,
            },
          })
        }
      const quotedUsd = fixed.publicConversion.prices.some((p) => p.currency === 'USD'),
        fixedFx = fixed.publicConversion.fixedRate
      const fxCurrencySupported = quotedUsd && revision.currency === 'KRW'
      const fxAllowed =
        fxCurrencySupported &&
        Decimal.parse(fixedFx).compare(Decimal.parse(profile.usdKrw.low)) >= 0 &&
        Decimal.parse(fixedFx).compare(Decimal.parse(profile.usdKrw.high)) <= 0
      const wage: DecisionAxisDescriptor = {
        axis: 'wage_multiplier',
        label: '고정 인건비 배수',
        unit: '배',
        interpretation: 'scenario_range',
        reason: '같은 고정 공수·역할의 인건비만 바꾸는 합성 회사의 명시 가정입니다.',
        ...profile.wageMultiplier,
        validDomain: { min: profile.wageMultiplier.low, max: profile.wageMultiplier.high },
        allowed: true,
        reasonCode: null,
      }
      const fx: DecisionAxisDescriptor = {
        axis: 'fx_rate',
        label: 'USD 비용 환율',
        unit: `${revision.currency}/USD`,
        interpretation: 'scenario_range',
        reason:
          '공개 USD 가격 부분만 원래 quote에서 다시 환산합니다. KRW 임금·KRW 비용은 유지합니다.',
        low: fxCurrencySupported ? profile.usdKrw.low : null,
        base: quotedUsd ? fixedFx : null,
        high: fxCurrencySupported ? profile.usdKrw.high : null,
        validDomain: {
          min: fxCurrencySupported ? profile.usdKrw.low : null,
          max: fxCurrencySupported ? profile.usdKrw.high : null,
        },
        allowed: fxAllowed,
        reasonCode: fxAllowed
          ? null
          : fxCurrencySupported
            ? 'FIXED_FX_OUTSIDE_COMPANY_DOMAIN'
            : quotedUsd
              ? 'FX_REPORT_CURRENCY_UNSUPPORTED'
              : 'USD_PRICE_NOT_APPLICABLE',
      }
      const gpu: DecisionAxisDescriptor = {
        axis: 'gpu_utilization',
        label: '선언 처리 용량의 이용률',
        unit: '비율(0~1)',
        interpretation: 'scenario_range',
        reason:
          '고정 GPU 구성 한 벌에 대해 별도로 선언한 처리 용량 정책입니다. 가격·청구시간에서 처리량을 추론하지 않습니다.',
        ...profile.gpuUtilization,
        validDomain: { min: profile.gpuUtilization.low, max: profile.gpuUtilization.high },
        allowed: gpuCapacity.length > 0,
        reasonCode: gpuCapacity.length ? null : 'GPU_CAPACITY_UNCONFIRMED',
      }
      const demand = fixed.policy.parameters.find((p) => p.id === 'demand')
      if (
        !demand ||
        demand.values.low === null ||
        demand.values.base === null ||
        demand.values.high === null
      )
        throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_DEMAND_RANGE_REQUIRED')
      const levels = ['low', 'base', 'high'] as const
      const scenarios = levels.map((level) => ({
        id: `company-axes-${level}/1`,
        label:
          level === 'low'
            ? '낮은 가정의 허용 조합'
            : level === 'base'
              ? '기준 가정의 허용 조합'
              : '높은 가정의 허용 조합',
        demand: demand.values[level]!,
        wageMultiplier: profile.wageMultiplier[level],
        usdFxRate: fxAllowed
          ? level === 'low'
            ? fx.low
            : level === 'high'
              ? fx.high
              : fx.base
          : null,
        gpuUtilization: gpu.allowed ? profile.gpuUtilization[level] : null,
      }))
      return {
        ...scope,
        caseId: pin.caseId,
        caseRevisionId: pin.caseRevisionId,
        evaluationRunId: pin.evaluationRunId,
        evaluationFingerprint: fixed.evaluationFingerprint,
        modelSourceManifestHash: fixed.sourceManifestHash,
        format: 'ai-cost-dashboard/decision-axis-policy',
        version: 1,
        policyKey: SYNTHETIC_DECISION_AXIS_POLICY_KEY,
        serviceId,
        modelId: fixed.id,
        declaredAt: profile.declaredAt,
        period: revision.period,
        currency: revision.currency,
        syntheticDependency: true,
        axes: [
          wage,
          fx,
          gpu,
          {
            axis: 'assumption_scenarios',
            label: '고정 가정의 허용 조합 범위',
            unit: '시나리오',
            interpretation: 'scenario_range',
            reason:
              '선언된 세 조합만 사용합니다. 서로 상관된 변수의 임의 극단 조합이나 표본 신뢰구간이 아닙니다.',
            low: null,
            base: null,
            high: null,
            validDomain: { min: null, max: null },
            allowed: true,
            reasonCode: null,
          },
        ],
        scenarios,
        verificationChecks: fixed.policy.checks,
        gpuCapacity,
      }
    },
  }
}
