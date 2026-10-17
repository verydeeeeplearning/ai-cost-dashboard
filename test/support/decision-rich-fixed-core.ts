/** 성능 시험에서는 고정 본문만 대사합니다. 현재 권리·상태·시각은 별도 반례에서 검증합니다. */
export type RichFixedCoreKind =
  'workspace' | 'status' | 'receipt' | 'review' | 'options' | 'followup'
function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('고정 성능 대사 대상이 없습니다.')
  return value as Record<string, unknown>
}
function take(value: unknown, keys: readonly string[]) {
  const row = object(value)
  return Object.fromEntries(
    keys.map((key) => {
      if (row[key] === undefined) throw new Error(`고정 성능 필드가 없습니다: ${key}`)
      return [key, structuredClone(row[key])]
    }),
  )
}
function job(value: unknown) {
  if (value === null) return null
  return take(value, ['jobId', 'inputHash', 'input', 'result'])
}
export function richFixedCore(kind: RichFixedCoreKind, body: unknown): unknown {
  const row = object(body)
  switch (kind) {
    case 'workspace':
      return {
        context: take(row.context, [
          'organizationId',
          'dataMode',
          'caseId',
          'caseRevisionId',
          'evaluationRunId',
        ]),
        basis: take(row.basis, [
          'fingerprint',
          'inputManifestHash',
          'resultHash',
          'engineArtifactHash',
          'inputManifest',
        ]),
        table: take(row, ['table']),
      }
    case 'status': {
      const jobs = object(row.jobs)
      return {
        context: structuredClone(row.context),
        comparisons: take(row, ['comparisonEvaluations']),
        cost: job(jobs.cost_graphs),
        sensitivity: job(jobs.sensitivity),
      }
    }
    case 'receipt':
      return job(body)
    case 'review':
      return {
        fixed: take(row, ['organizationId', 'dataMode', 'caseId', 'caseRevision', 'alternatives']),
        evaluation: take(row.evaluation, ['id', 'caseRevisionId', 'document']),
      }
    case 'options': {
      const portfolio = object(row.portfolio)
      return {
        scope: take(row, ['organizationId', 'dataMode']),
        portfolio: take(portfolio.portfolio, ['identity', 'revision']),
        evaluation: take(portfolio.evaluation, ['id', 'portfolioRevisionId', 'document']),
      }
    }
    case 'followup':
      return {
        fixed: take(row, [
          'organizationId',
          'dataMode',
          'caseId',
          'caseRevision',
          'selection',
          'evaluationFingerprint',
        ]),
        comparison: take(object(row.comparisons).selected, [
          'id',
          'payloadHash',
          'inputManifestHash',
          'sourcePins',
          'selection',
          'result',
          'samples',
        ]),
      }
  }
}
