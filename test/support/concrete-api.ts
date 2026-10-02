import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import { syntheticRelease, syntheticScenario } from './application'
import { priceRevisionInput } from './price-revision'

export const query = {
  scope: { kind: 'public' as const },
  modelId: 'alpha',
  optionId: 'api-balanced',
  provider: 'OpenAI',
  channel: 'native_api',
  region: null,
  valuationDate: '2026-10-02',
}
export const price = (
  id: string,
  provider: string,
  dimension: PriceRevision['dimension'],
  rate: string,
  conditions: PriceRevision['conditions'] = {},
) =>
  priceRevisionInput({
    scope: query.scope,
    modelId: query.modelId,
    optionId: query.optionId,
    channel: query.channel,
    region: query.region,
    id,
    provider,
    dimension,
    rate,
    unitQuantity: '1000000',
    conditions,
  })
export function releaseWithPrices(
  revisions = [
    price('base-input', 'OpenAI', 'input_token', '1'),
    price('base-output', 'OpenAI', 'output_token', '2'),
    price('groq-input', 'Groq', 'input_token', '0.05'),
    price('groq-output', 'Groq', 'output_token', '0.2'),
  ],
) {
  const release = syntheticRelease()
  return {
    ...release,
    options: release.options.map((row) =>
      row.kind === 'api' && row.id === 'api-balanced'
        ? { ...row, priceSelection: { query, revisions } }
        : row,
    ),
  }
}
export function input(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  return syntheticScenario({
    schemaVersion: 6,
    apiOptions: [{ id: 'api-alpha-groq', modelId: 'alpha', sourceOptionId: 'api-balanced' }],
    selection: {
      ...syntheticScenario().selection,
      chat: 'api-alpha-groq',
      analysis: 'api-balanced',
    },
    baselineSelection: {
      ...syntheticScenario().selection,
      chat: 'api-balanced',
      analysis: 'api-balanced',
    },
    references: {
      publicReleaseId: 'synthetic-release',
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-10-02',
      exchangeRateRevisionId: null,
      throughputSelections: [],
      vendorPriceSelections: [{ optionId: 'api-alpha-groq', priceRevisionId: 'groq-input' }],
    },
    ...overrides,
  })
}
