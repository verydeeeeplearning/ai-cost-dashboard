import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseCostToDto } from '@/application/enterprise/mappers/alternative'
import {
  calculateKoreanElectricityCost,
  type KoreanElectricityInput,
} from '@/domain/enterprise/korean-electricity-cost'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import type { evaluateDecisionProviderCost } from './evaluate-decision-provider-cost'

type SupplierDocument = Awaited<ReturnType<typeof evaluateDecisionProviderCost>>
/** 공급 계산의 전력 포함 조건을 보존합니다. 현재 접근 확인과 저장은 고정 평가 호출자의 책임입니다. */
export async function evaluateDecisionElectricityCost(
  input: KoreanElectricityInput,
  hasher: Hasher,
  supplier?: SupplierDocument,
) {
  const fixed = structuredClone(input),
    source = supplier === undefined ? undefined : structuredClone(supplier)
  if (source) {
    const inputHash = await hasher.sha256Hex(canonicalJson(source.inputManifest))
    const resultHash = await hasher.sha256Hex(canonicalJson(source.result))
    const fingerprint = await hasher.sha256Hex(
      canonicalJson({
        engineVersion: source.engineVersion,
        inputManifestHash: inputHash,
        resultHash,
      }),
    )
    if (
      source.format !== 'ai-cost-dashboard/decision-provider-cost' ||
      source.version !== 1 ||
      source.engineVersion !== 'decision-provider-unit-cost/1' ||
      inputHash !== source.inputManifestHash ||
      resultHash !== source.resultHash ||
      fingerprint !== source.fingerprint ||
      !sameEnterprisePeriod(fixed.period, source.inputManifest.period)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  const calculationInput = {
    ...fixed,
    powerInSupplierPrice: source?.inputManifest.scope.power ?? fixed.powerInSupplierPrice,
  }
  const computed = calculateKoreanElectricityCost(calculationInput)
  const {
    energy,
    adjustments,
    basic,
    allocatedBasic,
    taxes,
    total,
    segments,
    readings,
    energyRange,
    ...context
  } = computed
  const result = {
    ...context,
    energy: enterpriseCostToDto(energy),
    adjustments: enterpriseCostToDto(adjustments),
    basic: enterpriseCostToDto(basic),
    allocatedBasic: enterpriseCostToDto(allocatedBasic),
    taxes: enterpriseCostToDto(taxes),
    total: enterpriseCostToDto(total),
    segments: segments.map((row) => ({
      ...row,
      energy: enterpriseCostToDto(row.energy),
      adjustments: enterpriseCostToDto(row.adjustments),
    })),
    readings: readings.map((row) => ({
      ...row,
      energy: enterpriseCostToDto(row.energy),
      adjustments: enterpriseCostToDto(row.adjustments),
    })),
    energyRange:
      energyRange === null
        ? null
        : {
            ...energyRange,
            low: enterpriseCostToDto(energyRange.low),
            high: enterpriseCostToDto(energyRange.high),
          },
  }
  const inputManifest = {
    engineVersion: computed.engineVersion,
    input: calculationInput,
    supplierFingerprint: source?.fingerprint ?? null,
  }
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(inputManifest)),
    resultHash = await hasher.sha256Hex(canonicalJson(result))
  return {
    format: 'ai-cost-dashboard/decision-electricity-cost' as const,
    version: 1 as const,
    engineVersion: computed.engineVersion,
    accessValidation: 'required_at_caller' as const,
    inputManifest,
    inputManifestHash,
    result,
    resultHash,
    fingerprint: await hasher.sha256Hex(
      canonicalJson({ engineVersion: computed.engineVersion, inputManifestHash, resultHash }),
    ),
  }
}
