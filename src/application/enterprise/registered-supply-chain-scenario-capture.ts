import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
} from '@/domain/enterprise/context'
import { assertWorkloadHash } from '@/domain/enterprise/workload-result-binding'
import { isCatalogDate } from '@/domain/platform/catalog/price-revision'
import type { PublicEconomicReferenceRequest } from './ports/public-economic-references'
import type {
  RegisteredSupplyChainScenario,
  RegisteredScenarioRevisionRef,
  RegisteredScenarioCosts,
  RegisteredScenarioCashComparison,
} from './registered-supply-chain-scenario-contract'

const invalid = (): never => {
  throw new PlatformError('MALFORMED_REQUEST')
}
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return invalid()
  if (Object.keys(value).some((key) => !keys.includes(key))) return invalid()
  return Object.fromEntries(Object.entries(value))
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000) return invalid()
  return value
}
function uuid(value: unknown) {
  const result = text(value)
  assertEnterpriseUuid(result)
  return result
}
function hash(value: unknown) {
  const result = text(value)
  assertWorkloadHash(result, 'hash')
  return result
}
function number(value: unknown, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) return invalid()
  return value
}
function decimal(value: unknown): string {
  const result = text(value)
  if (parseEnterpriseDecimal(result).isNegative()) return invalid()
  return result
}
function nullable<T>(value: unknown, parse: (value: unknown) => T): T | null {
  return value === null ? null : parse(value)
}
function enumeration<const T extends readonly string[]>(value: unknown, values: T): T[number] {
  const result = values.find((candidate) => candidate === value)
  return result ?? invalid()
}
function list<T>(value: unknown, limit: number, parse: (value: unknown) => T): readonly T[] {
  if (!Array.isArray(value) || value.length > limit) return invalid()
  return value.map(parse)
}
const inclusion = (value: unknown) =>
  enumeration(value, ['included', 'additional', 'unknown'] as const)
function period(value: unknown): EnterprisePeriod {
  const row = object(value, ['start', 'end', 'timeZone'])
  const result = { start: text(row.start), end: text(row.end), timeZone: text(row.timeZone) }
  assertEnterprisePeriod(result)
  return result
}
function at(value: unknown) {
  const result = text(value)
  assertEnterpriseTimestamp(result, 'asOf')
  return result
}
function revision(value: unknown): RegisteredScenarioRevisionRef {
  const row = object(value, ['revisionId', 'payloadHash'])
  return { revisionId: uuid(row.revisionId), payloadHash: hash(row.payloadHash) }
}
function publicRef(value: unknown): PublicEconomicReferenceRequest {
  const row = object(value, ['kind', 'revisionId', 'itemId', 'expectedNormalizedHash'])
  return {
    kind: enumeration(row.kind, [
      'gpu_price',
      'korean_electricity',
      'labor_statistics',
      'exchange_rate',
    ] as const),
    revisionId: text(row.revisionId),
    itemId: text(row.itemId),
    expectedNormalizedHash: hash(row.expectedNormalizedHash),
  }
}
function costs(value: unknown): RegisteredScenarioCosts {
  const row = object(value, [
    'asOf',
    'fxRefs',
    'gpu',
    'electricity',
    'labor',
    'fixedFees',
    'capital',
  ])
  const asOf = text(row.asOf)
  if (!isCatalogDate(asOf)) return invalid()
  return {
    asOf,
    fxRefs: list(row.fxRefs, 16, publicRef),
    gpu: nullable(row.gpu, (value) => {
      const item = object(value, ['priceRef', 'gpusPerInstance', 'inclusion'])
      return {
        priceRef: publicRef(item.priceRef),
        gpusPerInstance: number(item.gpusPerInstance, 1),
        inclusion: inclusion(item.inclusion),
      }
    }),
    electricity: nullable(row.electricity, (value) => {
      const item = object(value, [
        'tariffRefs',
        'kwh',
        'boundary',
        'pue',
        'powerInSupplierPrice',
        'costScope',
        'holidays',
      ])
      return {
        tariffRefs: list(item.tariffRefs, 16, publicRef),
        kwh: nullable(item.kwh, decimal),
        boundary: enumeration(item.boundary, ['it', 'facility'] as const),
        pue: nullable(item.pue, decimal),
        powerInSupplierPrice: enumeration(item.powerInSupplierPrice, [
          'included',
          'excluded',
          'unknown',
        ] as const),
        costScope: enumeration(item.costScope, ['energy_only', 'full_invoice'] as const),
        holidays: list(item.holidays, 3660, text),
      }
    }),
    labor: list(row.labor, 16, (value) => {
      const item = object(value, [
        'reference',
        'roleId',
        'minutes',
        'timeBasis',
        'inclusion',
        'selectionReason',
      ])
      return {
        reference: publicRef(item.reference),
        roleId: text(item.roleId),
        minutes: nullable(item.minutes, decimal),
        timeBasis: enumeration(item.timeBasis, ['paid', 'worked', 'productive'] as const),
        inclusion: inclusion(item.inclusion),
        selectionReason: text(item.selectionReason),
      }
    }),
    fixedFees: list(row.fixedFees, 32, (value) => {
      const item = object(value, ['id', 'amount', 'currency', 'inclusion'])
      return {
        id: text(item.id),
        amount: decimal(item.amount),
        currency: text(item.currency),
        inclusion: inclusion(item.inclusion),
      }
    }),
    capital: nullable(row.capital, (value) => {
      const item = object(value, ['revisionId', 'payloadHash', 'inclusion'])
      return {
        revisionId: uuid(item.revisionId),
        payloadHash: hash(item.payloadHash),
        inclusion: inclusion(item.inclusion),
      }
    }),
  }
}
function cash(value: unknown): RegisteredScenarioCashComparison {
  const row = object(value, [
    'asOf',
    'keepAlternativeRevisionId',
    'changeAlternativeRevisionId',
    'keep',
    'change',
    'capital',
    'allocations',
    'paymentSubsets',
  ])
  const contracts = (value: unknown) =>
    list(value, 16, (value) => {
      const item = object(value, ['revisionId', 'payloadHash', 'recognition'])
      return {
        revisionId: uuid(item.revisionId),
        payloadHash: hash(item.payloadHash),
        recognition: nullable(item.recognition, revision),
      }
    })
  const sides = (value: unknown) =>
    nullable(value, (value) => {
      const item = object(value, ['keep', 'change'])
      return { keep: nullable(item.keep, revision), change: nullable(item.change, revision) }
    })
  return {
    asOf: at(row.asOf),
    keepAlternativeRevisionId: uuid(row.keepAlternativeRevisionId),
    changeAlternativeRevisionId: uuid(row.changeAlternativeRevisionId),
    keep: contracts(row.keep),
    change: contracts(row.change),
    capital: sides(row.capital),
    allocations: sides(row.allocations),
    paymentSubsets: list(row.paymentSubsets, 128, (value) => {
      const item = object(value, ['category', 'contractRevisionId', 'cashEventId'])
      return {
        category: enumeration(item.category, ['initial', 'transition', 'dual_operation'] as const),
        contractRevisionId: uuid(item.contractRevisionId),
        cashEventId: text(item.cashEventId),
      }
    }),
  }
}
/** 저장 JSON의 명시한 필드를 검사해 재구성합니다. engine 입력 타입으로 cast하지 않습니다. */
export function parseRegisteredSupplyChainScenario(value: unknown): RegisteredSupplyChainScenario {
  const row = object(value, [
    'format',
    'version',
    'caseRevisionId',
    'alternativeRevisionId',
    'requirementRevisionId',
    'applicabilityRevisionId',
    'mode',
    'supplyKind',
    'demand',
    'hours',
    'configuration',
    'probe',
    'topology',
    'deadline',
    'failureDomainKeys',
    'reserveFailureDomainKeys',
    'costs',
    'cashComparison',
    'endpointPolicy',
  ])
  if (row.format !== 'registered-supply-chain-scenario' || row.version !== 1) return invalid()
  const config = object(row.configuration, [
    'modelKey',
    'engineKey',
    'precisionKey',
    'inputTokens',
    'outputTokens',
    'concurrency',
    'configurationHash',
  ])
  const topology =
    row.topology === null
      ? null
      : object(row.topology, [
          'physicalChipsPerReplica',
          'physicalChipIds',
          'rentalChipBundle',
          'minimumCommittedChips',
          'minimumRentalHours',
          'allocatedPhysicalChips',
          'recipeFits',
        ])
  const boolean = (value: unknown): boolean => {
    if (typeof value !== 'boolean') return invalid()
    return value
  }
  return {
    format: 'registered-supply-chain-scenario',
    version: 1,
    caseRevisionId: uuid(row.caseRevisionId),
    alternativeRevisionId: uuid(row.alternativeRevisionId),
    requirementRevisionId: uuid(row.requirementRevisionId),
    applicabilityRevisionId: uuid(row.applicabilityRevisionId),
    mode: enumeration(row.mode, ['realtime', 'batch', 'flex', 'reserve', 'fallback'] as const),
    ...(row.supplyKind === undefined
      ? {}
      : { supplyKind: enumeration(row.supplyKind, ['model_endpoint', 'gpu_recipe'] as const) }),
    demand: decimal(row.demand),
    hours: decimal(row.hours),
    configuration: {
      modelKey: text(config.modelKey),
      engineKey: text(config.engineKey),
      precisionKey: text(config.precisionKey),
      inputTokens: number(config.inputTokens),
      outputTokens: number(config.outputTokens),
      concurrency: number(config.concurrency, 1),
      configurationHash: hash(config.configurationHash),
    },
    probe: nullable(row.probe, (value) => {
      const item = object(value, ['observedPeriod', 'replicas'])
      return { observedPeriod: period(item.observedPeriod), replicas: number(item.replicas, 1) }
    }),
    topology:
      topology === null
        ? null
        : {
            physicalChipsPerReplica: nullable(topology.physicalChipsPerReplica, (value) =>
              number(value, 1),
            ),
            physicalChipIds: list(topology.physicalChipIds, 256, text),
            rentalChipBundle: number(topology.rentalChipBundle, 1),
            minimumCommittedChips: number(topology.minimumCommittedChips),
            minimumRentalHours: decimal(topology.minimumRentalHours),
            allocatedPhysicalChips: nullable(topology.allocatedPhysicalChips, number),
            recipeFits: nullable(topology.recipeFits, boolean),
          },
    deadline: nullable(row.deadline, (value) => {
      const item = object(value, ['statistic', 'valueMs', 'coverage'])
      return {
        statistic: enumeration(item.statistic, [
          'p95',
          'p99',
          'maximum',
          'mean',
          'median',
        ] as const),
        valueMs: nullable(item.valueMs, decimal),
        coverage: enumeration(item.coverage, [
          'complete_lifecycle',
          'next_attempt_only',
          'unknown',
        ] as const),
      }
    }),
    failureDomainKeys: list(row.failureDomainKeys, 32, text),
    reserveFailureDomainKeys: list(row.reserveFailureDomainKeys, 32, text),
    ...(row.costs === undefined ? {} : { costs: nullable(row.costs, costs) }),
    ...(row.cashComparison === undefined
      ? {}
      : { cashComparison: nullable(row.cashComparison, cash) }),
    ...(row.endpointPolicy === undefined
      ? {}
      : {
          endpointPolicy: nullable(row.endpointPolicy, (value) => {
            const item = object(value, [
              'processingRegions',
              'storageRegions',
              'maximumRetentionDays',
              'allowsTraining',
              'tenantIsolation',
              'license',
            ])
            return {
              processingRegions: nullable(item.processingRegions, (value) => list(value, 16, text)),
              storageRegions: nullable(item.storageRegions, (value) => list(value, 16, text)),
              maximumRetentionDays: nullable(item.maximumRetentionDays, number),
              allowsTraining: nullable(item.allowsTraining, boolean),
              tenantIsolation: nullable(item.tenantIsolation, boolean),
              license: nullable(item.license, text),
            }
          }),
        }),
  }
}
