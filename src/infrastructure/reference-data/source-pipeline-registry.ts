import type { SourcePipelinePolicy } from '@/domain/reference-data/pipeline-policy'
import { REGISTERED_CONNECTORS } from '@/infrastructure/ingestion/registered-source-connectors'
import research from './source-research-registry.json'

export const SOURCE_RESEARCH_REGISTRY = Object.freeze(research)
const groupOf: Readonly<Record<string, string>> = {
  'aws-ec2-on-demand-prices': 'O12',
  'aws-bedrock-price-list': 'O12',
  'azure-retail-prices': 'O13',
  'azure-foundry-prices': 'O13',
  'inferencex-benchmarks': 'O08',
  'frankfurter-ecb-rates': 'F04',
  'openrouter-models': 'O04',
  'models-dev-api': 'O05',
  'epoch-model-performance': 'O06',
  'artificial-analysis-free': 'O07',
  'openai-pricing-page': 'O01',
  'anthropic-pricing-page': 'O02',
  'gemini-pricing-page': 'O03',
  'aws-price-list': 'O12',
  'google-cloud-gpu-pricing-page': 'O14',
  'runpod-pricing-page': 'O15',
}
const noRights: SourcePipelinePolicy['rights'] = {
  store: false,
  publish: false,
  redistribute: false,
  offline: false,
  requiresCurrentCheck: true,
  evidence: null,
  checkedAt: null,
  validUntil: null,
}

/** 조사 완료를 이용권·추출기 검증·운영 활성화로 해석하지 않습니다. */
export const SOURCE_PIPELINE_REGISTRY: readonly SourcePipelinePolicy[] = Object.freeze([
  {
    sourceKey: 'catalog:seed',
    researchGroupId: null,
    kind: 'catalog',
    intervalDays: 7,
    nextReleaseAt: null,
    extraction: 'verified_extractor',
    autoPublish: false,
    rights: noRights,
    fields: ['initial_catalog'],
    consumers: ['calculator', 'comparison'],
    holdReason: 'INITIAL_CATALOG_RIGHTS_REVIEW_REQUIRED',
  },
  ...['labor_statistics', 'korean_electricity', 'macro_series', 'api_price', 'exchange_rate'].map(
    (kind): SourcePipelinePolicy => ({
      sourceKey: `economic:${kind}`,
      researchGroupId:
        kind === 'korean_electricity' ? 'C01' : kind === 'macro_series' ? 'F03' : null,
      kind: 'economic',
      intervalDays: ['api_price', 'exchange_rate'].includes(kind) ? 1 : 7,
      nextReleaseAt: null,
      extraction: 'verified_extractor',
      autoPublish: false,
      rights: noRights,
      fields: ['sourceRevisionId', 'unit', 'sourcePeriod', 'effectivePeriod', 'rawBytesHash'],
      consumers: ['enterprise'],
      holdReason: 'FIXED_PUBLICATION_REVIEW_REQUIRED',
    }),
  ),
  ...research.map((row): SourcePipelinePolicy => ({
    sourceKey: `research:${row.id}`,
    researchGroupId: row.id,
    kind:
      row.id.startsWith('F') || row.id.startsWith('L') || row.id.startsWith('E')
        ? 'economic'
        : 'terms',
    intervalDays: 7,
    nextReleaseAt: null,
    extraction: 'change_notice',
    autoPublish: false,
    rights: noRights,
    fields: [row.fieldsAndAccess],
    consumers: [row.consumers],
    holdReason:
      row.id === 'F05' ? 'FRED_STORAGE_TERMS_HELD' : 'EXTRACTION_AND_RIGHTS_REVIEW_REQUIRED',
  })),
  ...REGISTERED_CONNECTORS.map((entry): SourcePipelinePolicy => ({
    sourceKey: entry.connectorType,
    researchGroupId: groupOf[entry.connectorType] ?? null,
    kind:
      entry.kind === 'fx'
        ? 'fx'
        : entry.kind === 'model_performance'
          ? 'model_performance'
          : 'catalog',
    intervalDays: 1,
    nextReleaseAt: null,
    extraction: 'connector',
    autoPublish: false,
    rights: noRights,
    fields: [entry.kind, 'sourceUrl', 'rawHash', 'parserVersion'],
    consumers:
      entry.kind === 'fx' ? ['calculator', 'enterprise'] : ['analysis', 'comparison', 'enterprise'],
    holdReason:
      entry.connectorType === 'artificial-analysis-free'
        ? 'ORGANIZATION_INTERNAL_ONLY'
        : 'RIGHTS_UNCONFIRMED',
  })),
])

export function defaultSourcePipelinePolicy(sourceKey: string): SourcePipelinePolicy | null {
  return SOURCE_PIPELINE_REGISTRY.find((policy) => policy.sourceKey === sourceKey) ?? null
}
