import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { syntheticScenario } from '../application'
import { input as concreteApiInput, releaseWithPrices } from '../concrete-api'
import { hardwareScenario } from '../hardware-options'

/** E01-1은 운영 자료를 읽지 않고 기존 합성 fixture만 사용합니다. */
export function legacyBaselineInputs() {
  const { workloadSetId: _set, schemaVersion: _version, ...legacy } = syntheticScenario()
  void _set
  void _version
  return [
    { version: 1, source: { ...legacy, schemaVersion: 1 } },
    {
      version: 2,
      source: {
        ...legacy,
        schemaVersion: 2,
        budget: { mode: 'total', currency: 'USD', total: '100000.00' },
      },
    },
    { version: 3, source: syntheticScenario() },
    { version: 4, source: hardwareScenario() },
    {
      version: 5,
      source: syntheticScenario({
        schemaVersion: 5,
        references: {
          publicReleaseId: 'synthetic-release',
          contractReleaseId: null,
          contractPolicy: 'public_only',
          valuationDate: '2026-10-02',
          exchangeRateRevisionId: null,
          throughputSelections: [],
        },
      }),
    },
    { version: 6, source: concreteApiInput() },
  ] as const
}

/** 기대 입력은 제품 reader·정규화 함수를 호출하지 않는 별도 고정 선언입니다. */
const normalizedBase: ScenarioInput = {
  schemaVersion: 3,
  releaseId: 'synthetic-release',
  workloadSetId: 'synthetic-set',
  pricingCondition: 'reserved_1_year',
  periods: [
    { periodId: 'Y1', employees: '1000' },
    { periodId: 'Y2', employees: '2000' },
  ],
  workloads: [
    {
      workloadId: 'agent',
      requiredTier: 'flagship',
      dataRequirement: 'any',
      participationRates: { Y1: '0.1', Y2: '0.1' },
    },
    {
      workloadId: 'analysis',
      requiredTier: 'balanced',
      dataRequirement: 'any',
      participationRates: { Y1: '0.2', Y2: '0.2' },
    },
    {
      workloadId: 'chat',
      requiredTier: 'basic',
      dataRequirement: 'any',
      participationRates: { Y1: '0.5', Y2: '0.5' },
    },
  ],
  selection: { chat: 'api-basic', analysis: 'gpu-rental', agent: 'api-flagship' },
  baselineSelection: { chat: 'api-basic', analysis: 'api-balanced', agent: 'api-flagship' },
}
const references = {
  publicReleaseId: 'synthetic-release',
  contractReleaseId: null,
  contractPolicy: 'public_only' as const,
  valuationDate: '2026-10-02',
  exchangeRateRevisionId: null,
  throughputSelections: [],
}
const hardwareCurveId =
  '["alpha-bench","b200","sglang","fp8","mtp",false,"fixed",1024,1024,"2026-09-18"]'

export const expectedStoredInputs: Readonly<Record<number, ScenarioInput>> = {
  1: { ...normalizedBase, workloadSetId: 'enterprise' },
  2: {
    ...normalizedBase,
    workloadSetId: 'enterprise',
    budget: { mode: 'total', currency: 'USD', total: '100000' },
  },
  3: normalizedBase,
  4: {
    ...normalizedBase,
    schemaVersion: 4,
    hardwareOptions: [
      {
        optionId: 'hw-b200',
        hardwareId: 'b200',
        hosting: 'neocloud',
        modelKey: 'alpha-bench',
        precision: 'fp8',
        snapshotId: 'inferencex-2026-09-29',
        snapshotHash: 'a'.repeat(64),
        gpusPerUnit: '1',
        price: {
          hourlyPerGpu: '4',
          source: 'public_list',
          pricingCondition: 'on_demand',
          entryId: 'lambda-b200',
          sourceRef: 'https://prices.example.com/lambda-b200',
          asOf: '2026-09-29',
        },
        workloads: {
          chat: { curveId: hardwareCurveId, operatingPoint: '30' },
          analysis: { curveId: hardwareCurveId, operatingPoint: '30' },
        },
      },
    ],
  },
  5: { ...normalizedBase, schemaVersion: 5, references },
  6: {
    ...normalizedBase,
    schemaVersion: 6,
    apiOptions: [{ id: 'api-alpha-groq', modelId: 'alpha', sourceOptionId: 'api-balanced' }],
    selection: { chat: 'api-alpha-groq', analysis: 'api-balanced', agent: 'api-flagship' },
    baselineSelection: { chat: 'api-balanced', analysis: 'api-balanced', agent: 'api-flagship' },
    references: {
      ...references,
      vendorPriceSelections: [{ optionId: 'api-alpha-groq', priceRevisionId: 'groq-input' }],
    },
  },
}

export { releaseWithPrices }

/** 착수 HEAD d5dd3a3에서 수집한 정규 JSON의 SHA-256입니다. 자동 갱신하지 않습니다. */
export const expectedRevisionHashes: Readonly<Record<number, string>> = {
  1: '2e7c26661bf48098d57b76c85c88916b6a01644a18b1620945df94d25cada2b1',
  2: '20041ee8b1253d0f8c6a146a2bd1de7e5588b1d6cc2f61b075374c64f636a14d',
  3: '88dcacaa6f16dd7ef0832652f6d125b51704fd1d6a4b219f1e33b51ba3094b9a',
  4: '0362b0aabd010fe524f4018cd12a50841e2993c7b79a1a658de8fe259d9a5d3a',
  5: '48362d1bcc3693aa4a45c1d59edf5b73e64c3f82facd655b8b95523aecdbef88',
  6: 'c2b9bd064fde3a12ca215d3ddd52eb37f16823a147f251bd5beef06559690887',
}

/** reader·정규화 구현과 분리한 해시 입력의 고정 null 자리입니다. */
export function expectedRevisionInput(version: number) {
  const stored = expectedStoredInputs[version]!
  return {
    ...stored,
    throughput: null,
    budget: stored.budget ?? null,
    displayCurrency: null,
    exchangeRate: null,
    experiments: null,
  }
}

export const expectedLegacyRuns = {
  3: {
    resultVersion: 1,
    engineVersion: '1.3.0',
    inputHash: '256ad9eee55c21fdf1b1d352853591239a866f44a3be395830619c54716766c9',
    resultHash: '2c30474a0ab0d6cfd66221f3346df390ce5b9fc3df87efcd76dcbfcc2ba4a3c9',
    documentHash: '65bac7ea9d926612306315fabcbd3626e97343532c01d08c7c240820b66c6fcd',
    calculationKey: 'run-256ad9eee55c21fd',
    amounts: ['14760', '20760'],
    cumulative: '35520',
  },
  6: {
    resultVersion: 2,
    engineVersion: '2.0.0',
    inputHash: '1bb7759aea1f8f32ae5583eec5f633fdf552f78da5703f4eaa9fbfcc48f9a39b',
    resultHash: '979162af5422065fdd747e895aaddbf3b2a8666f4ef82200039111720ba9e98a',
    documentHash: 'c97048ac1f9d0ddf24ea7eef277a088346df1f042f48dc6e9f9493aa6c523911',
    calculationKey: 'run-1bb7759aea1f8f32',
    amounts: ['3420', '6840'],
    cumulative: '10260',
  },
} as const
