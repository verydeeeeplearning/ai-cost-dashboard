import type { ResultDocumentDto } from '@/application/dtos/result-document'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  ENGINE_VERSION,
  DECISION_ENGINE_VERSION,
  engineVersionOf,
} from '@/application/engine-version'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { toResultDocument } from '@/application/mappers/result-document'
import type { Hasher } from '@/application/ports/hasher'
import type { CatalogMetadataReader } from '@/application/platform/ports/catalog-metadata'
import type { StoredRevision, StoredRun } from '@/application/platform/ports/project-repositories'
import { PlatformError } from '@/application/platform/platform-errors'
import { resultHashOf } from '@/application/platform/calculation/result-hash'
import { normalizeRevisionInput } from '@/application/scenario/normalize-scenario-input'
import { evaluateMix } from '@/application/scenario/mix-evaluation'
import { prepareScenario, type ScenarioDependencies } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { CalculationManifest } from '@/domain/platform/calculations/manifest'

export interface FixedLegacyReplaySource {
  readonly projectId: string
  readonly scenarioId: string
  readonly revision: StoredRevision
  readonly run: StoredRun
}
export interface LegacyReplayDependencies extends ScenarioDependencies {
  readonly catalogMetadata: CatalogMetadataReader
  readonly hasher: Hasher
  readonly projectionArtifactHash: string
  readonly parseScenario: (raw: unknown) => ScenarioInput
  readonly parseResult: (raw: unknown) => ResultDocumentDto
}
const hashPattern = /^[a-f0-9]{64}$/
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
function integrity(message: string): never {
  throw new PlatformError('INTEGRITY_VIOLATION', message)
}

/** 구형 artifact 값은 commit/development 문자열이다. 새 SHA-256 proof와 혼합하지 않는다. */
function manifestOf(raw: unknown): CalculationManifest {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
    return integrity('고정 계산 manifest가 객체여야 합니다.')
  const allowed = new Set([
    'scenarioRevisionId',
    'catalogReleaseId',
    'publicReleaseId',
    'contractReleaseId',
    'resolvedReferenceRevisionIds',
    'engineVersion',
    'engineArtifactHash',
    'exchangeRateRevisionId',
    'valuationDate',
    'projectionPolicy',
    'inputHash',
  ])
  const value = raw as Record<string, unknown>
  if (Object.keys(value).some((key) => !allowed.has(key)))
    return integrity('고정 계산 manifest에 미등록 필드가 있습니다.')
  for (const key of [
    'scenarioRevisionId',
    'catalogReleaseId',
    'engineVersion',
    'engineArtifactHash',
    'valuationDate',
  ]) {
    if (typeof value[key] !== 'string' || value[key].length === 0 || value[key].length > 500)
      return integrity('고정 계산 manifest의 필수 문자열이 유효해야 합니다.')
  }
  for (const key of ['contractReleaseId', 'exchangeRateRevisionId']) {
    if (value[key] !== null && (typeof value[key] !== 'string' || value[key].length === 0))
      return integrity('고정 계산 manifest의 nullable 참조가 유효해야 합니다.')
  }
  if (
    (value.publicReleaseId !== undefined &&
      (typeof value.publicReleaseId !== 'string' || value.publicReleaseId.length === 0)) ||
    !Array.isArray(value.resolvedReferenceRevisionIds) ||
    value.resolvedReferenceRevisionIds.some(
      (item) => typeof item !== 'string' || item.length === 0,
    ) ||
    value.projectionPolicy !== 'constant_at_valuation' ||
    typeof value.inputHash !== 'string' ||
    !hashPattern.test(value.inputHash)
  )
    return integrity('고정 계산 manifest의 참조·정책·입력 해시가 유효해야 합니다.')
  if (typeof value.scenarioRevisionId !== 'string')
    return integrity('scenarioRevisionId가 문자열이어야 합니다.')
  assertEnterpriseUuid(value.scenarioRevisionId, 'scenarioRevisionId')
  return raw as CalculationManifest
}

/** 권한을 확인한 같은 snapshot의 원본 실행을 재현한다. mode 분류·채택·저장은 상위 명령이 담당한다. */
export async function replayFixedLegacyPlan(
  scope: EnterpriseScope,
  source: FixedLegacyReplaySource,
  selection: 'selected' | 'baseline',
  dependencies: LegacyReplayDependencies,
) {
  assertEnterpriseScope(scope)
  if (!['selected', 'baseline'].includes(selection)) throw new PlatformError('MALFORMED_REQUEST')
  const { revision, run } = source
  for (const id of [scope.organizationId, source.projectId, source.scenarioId, revision.id, run.id])
    assertEnterpriseUuid(id)
  if (
    !same(revision.organizationId, scope.organizationId) ||
    !same(run.organizationId, scope.organizationId) ||
    !same(run.revisionId, revision.id) ||
    !same(revision.scenarioId, source.scenarioId)
  )
    throw new PlatformError('NOT_FOUND')
  if (
    run.status !== 'completed' ||
    run.resultDocument === null ||
    run.resultHash === null ||
    run.inputHash === null
  )
    throw new PlatformError(
      'VALIDATION_FAILED',
      '완료된 원본 실행만 새 투영으로 고정할 수 있습니다.',
    )
  if (![ENGINE_VERSION, DECISION_ENGINE_VERSION].includes(run.engineVersion))
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  if (!hashPattern.test(dependencies.projectionArtifactHash))
    return integrity('등록된 신규 projection artifact 해시가 필요합니다.')

  const input = dependencies.parseScenario(revision.input)
  const document = dependencies.parseResult(run.resultDocument)
  const manifest = manifestOf(run.manifest)
  const [rawInputHash, normalizedInputHash, resultHash, documentHash] = await Promise.all([
    dependencies.hasher.sha256Hex(canonicalJson(revision.input)),
    dependencies.hasher.sha256Hex(canonicalJson(normalizeRevisionInput(input))),
    resultHashOf(document, dependencies.hasher),
    dependencies.hasher.sha256Hex(canonicalJson(run.resultDocument)),
  ])
  if (
    !hashPattern.test(revision.inputHash) ||
    (revision.inputHash !== rawInputHash && revision.inputHash !== normalizedInputHash) ||
    resultHash !== run.resultHash ||
    document.version !== run.resultSchemaVersion ||
    document.record.engineVersion !== run.engineVersion ||
    document.record.inputHash !== run.inputHash ||
    document.record.runId !== run.calculationKey ||
    engineVersionOf(input) !== run.engineVersion ||
    canonicalJson(normalizeRevisionInput(document.scenario)) !==
      canonicalJson(normalizeRevisionInput(input)) ||
    !same(manifest.scenarioRevisionId, revision.id) ||
    manifest.catalogReleaseId !== input.releaseId ||
    run.catalogReleaseId !== input.releaseId ||
    revision.referenceReleaseId !== input.releaseId ||
    manifest.engineVersion !== run.engineVersion ||
    manifest.engineArtifactHash !== run.engineArtifactHash ||
    manifest.inputHash !== run.inputHash
  )
    return integrity('고정 입력·결과·manifest·원본 실행 열이 일치해야 합니다.')

  // 이 metadata reader의 DB 어댑터는 원문 SHA를 대사한 같은 snapshot을 제공해야 한다.
  const metadata = await dependencies.catalogMetadata.get(input.releaseId)
  if (
    !hashPattern.test(metadata.contentHash) ||
    metadata.releaseId !== input.releaseId ||
    canonicalJson(manifest.resolvedReferenceRevisionIds) !==
      canonicalJson(['release:' + input.releaseId + '@' + metadata.contentHash])
  )
    return integrity('고정 릴리스 원문 해시가 원본 실행과 다릅니다.')
  const prepared = await prepareScenario(input, dependencies)
  const exchangeRateRevisionId =
    prepared.conversion === undefined
      ? null
      : (input.references?.exchangeRateRevisionId ??
        (input.exchangeRate === undefined
          ? 'release:' + input.releaseId + '#' + prepared.conversion.rate.to
          : 'user-input'))
  const valuationDate =
    run.engineVersion === DECISION_ENGINE_VERSION && input.references !== undefined
      ? input.references.valuationDate
      : prepared.record.priceAsOf
  if (
    prepared.record.inputHash !== run.inputHash ||
    manifest.exchangeRateRevisionId !== exchangeRateRevisionId ||
    manifest.valuationDate !== valuationDate
  )
    return integrity('고정 native 입력·환산 참조·기준일이 일치해야 합니다.')

  const replayedDocument = toResultDocument(reportOf(prepared), input)
  if ((await resultHashOf(replayedDocument, dependencies.hasher)) !== run.resultHash)
    throw new PlatformError(
      'ENGINE_VERSION_UNAVAILABLE',
      '현재 등록 엔진이 원본 결과를 정확히 재현하지 못합니다.',
    )
  const mix = evaluateMix(
    prepared.model,
    selection === 'selected' ? input.selection : input.baselineSelection,
    selection,
  )
  return Object.freeze({
    projectId: source.projectId,
    scenarioId: source.scenarioId,
    scenarioRevisionId: revision.id,
    sourceRunId: run.id,
    revisionInputHash: revision.inputHash,
    nativeInputHash: run.inputHash,
    sourceResultHash: run.resultHash,
    sourceDocumentHash: documentHash,
    sourceManifestHash: await dependencies.hasher.sha256Hex(canonicalJson(run.manifest)),
    sourceEngineVersion: run.engineVersion,
    sourceEngineArtifactTag: run.engineArtifactHash,
    projectionArtifactHash: dependencies.projectionArtifactHash,
    referenceSnapshot: { releaseId: metadata.releaseId, contentHash: metadata.contentHash },
    calculationCurrency: prepared.release.currency,
    selection,
    origins: mix.application?.origins ?? {},
    nativePeriods: prepared.model.periods.map((period) => ({
      periodId: period.periodId,
      months: period.months.toString(),
    })),
    nativeMix: mix.result,
    nativeOptions: mix.application?.input.options ?? prepared.model.options,
  })
}
