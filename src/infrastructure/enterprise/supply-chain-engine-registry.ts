import 'server-only'
import { reproduceArchivedSupplyChainComparison as reproduceE77b60SupplyChainComparison } from './archives/supply-chain-e77b60.mjs'
import { PlatformError } from '@/application/platform/platform-errors'
import type { Hasher } from '@/application/ports/hasher'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'
import { SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/supply-chain-engine-artifact'
import { reproduceSupplyChainComparison } from '@/application/enterprise/supply-chain-draft'
import { reproduceArchivedSupplyChainComparison } from './archives/supply-chain-f0536f.mjs'
import { reproduceArchivedSupplyChainComparison as reproduce6e7e61SupplyChainComparison } from './archives/supply-chain-6e7e61.mjs'

const archivedF0536fHash = 'f0536f4a272cf243ba52ebce1baa86a49891a149a58f25f50cb98743238b0d88'
const archived6e7e61Hash = '6e7e617693c90dc52e42c36600ea5c97146e62e2fa79380279f4b43d86109382'
const archivedE77b60Hash = 'e77b60e6ce52e71433f0ff8b0510b0be53c9a4e48348d20e5b265f5d808c3c79'

/** 현재 접근은 호출자가 확인하며 고정 계산은 당시 원문으로 재현합니다. */
export function reproduceSupplyChainAtArtifact(
  input: DecisionSupplyChainDraftInput,
  document: SupplyChainComparisonDto,
  hasher: Hasher,
) {
  if (input.engineVersion !== 'token-supply-chain/1')
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  if (input.engineArtifactHash === archivedE77b60Hash)
    return reproduceE77b60SupplyChainComparison(hasher, input, document)
  if (input.engineArtifactHash === archived6e7e61Hash)
    return reproduce6e7e61SupplyChainComparison(hasher, input, document)
  if (input.engineArtifactHash === archivedF0536fHash)
    return reproduceArchivedSupplyChainComparison(hasher, input, document)
  if (input.engineArtifactHash !== SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH)
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  return reproduceSupplyChainComparison(hasher, input, document)
}
