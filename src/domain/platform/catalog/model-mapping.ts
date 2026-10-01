import { PlatformDomainError } from '@/domain/platform/platform-error'

export interface ProviderModelIdentity {
  readonly sourceId: string
  readonly providerModelId: string
  readonly channel: string
  readonly region: string | null
}
export interface ProviderModelMapping extends ProviderModelIdentity {
  readonly modelId: string
  readonly modelRevisionId?: string
}

/** 기존 모델 이름 사전과 같이 정확한 이름만 사용하며, 출처·채널·리전까지 일치해야 한다. */
export function resolveProviderModel(
  identity: ProviderModelIdentity,
  mappings: readonly ProviderModelMapping[],
): string {
  const matched = mappings.filter(
    (mapping) =>
      mapping.sourceId === identity.sourceId &&
      mapping.providerModelId === identity.providerModelId &&
      mapping.channel === identity.channel &&
      mapping.region === identity.region,
  )
  const ids = new Set(matched.map((mapping) => mapping.modelId))
  const revisions = new Set(matched.map((mapping) => mapping.modelRevisionId))
  if (ids.size === 0)
    throw new PlatformDomainError('MODEL_UNRESOLVED', '정확한 모델 대응을 확인해야 한다.')
  if (ids.size > 1 || revisions.size > 1)
    throw new PlatformDomainError('MODEL_AMBIGUOUS', '같은 정체성이 여러 모델을 가리킨다.')
  return [...ids][0]!
}
