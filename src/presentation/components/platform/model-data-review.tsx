import { useState } from 'react'
import type { ChangeInput } from '@/application/platform/dtos/change-sets'
import type {
  IngestionCandidateDto,
  IngestionRunDetailDto,
} from '@/application/platform/dtos/catalog-management'
import type { ModelSourceHealthDto } from '@/application/platform/use-cases/catalog/model-source-health'
import type {
  ModelPerformanceReview,
  PerformanceReviewRequest,
} from '@/application/platform/use-cases/model-performance/review-model-performance'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { dateTimeLabel } from '@/presentation/view-models/catalog-management'
import styles from './platform-projects.module.css'
import catalogStyles from './catalog-management.module.css'

type Validation = Awaited<ReturnType<ModelPerformanceReview['validate']>>
export interface PerformanceManagement {
  validate(request: PerformanceReviewRequest): Promise<Validation>
  publish(
    request: PerformanceReviewRequest & { validationHash: string; reviewed: boolean },
  ): Promise<{ id: string; snapshotId: string }>
  mapping(request: {
    sourceId: string
    candidateId: string
    modelReleaseId: string
    modelRevisionId: string
    expectedAliasId: string | null
    reason: string
  }): Promise<unknown>
  withdraw(request: {
    sourceId: string
    publicationId: string
    expectedHead: PerformanceReviewRequest['expectedHead']
    replacementPublicationId: null
    reason: string
  }): Promise<unknown>
}

export function SourceHealthPanel({ health }: { readonly health: ModelSourceHealthDto }) {
  return (
    <section className={styles.panel} aria-label="모델 자료 확인 상태">
      <h3>모델 자료 확인 상태</h3>
      <p>
        {health.freshness === 'unconfirmed'
          ? '전체 목록 확인 미완료'
          : health.freshness === 'delayed'
            ? '전체 목록 확인 지연(48시간 초과)'
            : '전체 목록 확인 최신(48시간 이내)'}
      </p>
      <p>
        마지막 관측: {dateTimeLabel(health.lastObservedAt)} · 마지막 완전 성공:{' '}
        {dateTimeLabel(health.lastCompleteAt)} · 성능 발행: {dateTimeLabel(health.publishedAt)}
      </p>
      <p>
        등록 대기 {health.registrationPending}개 · 이전 완전 성공 이후 신규 등록:{' '}
        {health.registrationsSincePreviousComplete === null
          ? '미확인'
          : `${health.registrationsSincePreviousComplete}개`}
      </p>
      <p>
        등록 모델 {health.coverage.registeredModels}개를 분모로 사용한다. 가격 연결{' '}
        {health.coverage.priceModels}개(계산용 입력·출력 개정 모두 확인).
      </p>
      {health.coverage.metrics.length === 0 ? (
        <p>발행한 성능 자료 없음</p>
      ) : (
        <ul>
          {health.coverage.metrics.map((row) => (
            <li key={row.metricId}>
              {row.metricId}: {row.models}개 / {health.coverage.registeredModels}개
            </li>
          ))}
        </ul>
      )}
      {health.paths
        .filter((path) => path.status !== 'observed')
        .map((path) => (
          <p key={JSON.stringify([path.providerModelId, path.channel, path.region])}>
            {path.providerModelId} · {path.channel} · {path.region ?? '지역 미지정'}:{' '}
            {path.status === 'retired'
              ? '제공 종료'
              : path.status === 'retirement_announced'
                ? '제공 종료 예정'
                : path.status === 'retirement_review'
                  ? '종료 검토'
                  : '제공 미확인'}
            (완전 성공 {path.missingCompleteRuns}회 누락).{' '}
            {'retirementAt' in path ? (
              <>
                <time>{path.retirementAt}</time> ·{' '}
                <a href={path.retirementSourceRef} target="_blank" rel="noreferrer">
                  검토한 공식 제공 근거
                </a>
              </>
            ) : (
              '공식 종료 근거를 확인한다.'
            )}
          </p>
        ))}
    </section>
  )
}

export function ModelRegistrationForm({
  candidate,
  onCreate,
  enabled = true,
}: {
  readonly candidate: IngestionCandidateDto
  readonly enabled?: boolean
  readonly onCreate: (change: Extract<ChangeInput, { kind: 'upsert_model' }>) => Promise<void>
}) {
  const [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null)
  const payload = candidate.payload
  const submit = async (form: HTMLFormElement) => {
    const data = new FormData(form),
      value = (key: string) => String(data.get(key) ?? '').trim()
    setPending(true)
    setError(null)
    try {
      await onCreate({
        kind: 'upsert_model',
        candidateId: candidate.id,
        model: {
          id: value('id'),
          name: value('name'),
          company: value('company'),
          weights:
            payload.weights === 'open' || payload.weights === 'closed' ? payload.weights : null,
          qualityTier: null,
          sourceRef:
            typeof payload.sourceRef === 'string' ? payload.sourceRef : candidate.rowLocation,
          releasedAt: typeof payload.releasedAt === 'string' ? payload.releasedAt : null,
        },
        providerMappings: [
          {
            candidateId: candidate.id,
            providerModelId: String(payload.providerModelId ?? ''),
            channel: String(payload.channel ?? ''),
            region: typeof payload.region === 'string' ? payload.region : null,
          },
        ],
        reason: value('reason'),
      })
    } catch (cause) {
      setError(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault()
        if (enabled && !pending) void submit(event.currentTarget)
      }}
    >
      <h3>{String(payload.name ?? '모델 후보')} 등록 검토</h3>
      <p>
        원문 ID: {String(payload.providerModelId ?? '미확인')} ·{' '}
        {String(payload.channel ?? '미확인')} · {String(payload.region ?? '지역 미지정')}
      </p>
      <details>
        <summary>발견한 원문 사양</summary>
        <pre className={catalogStyles.sourcePayload}>{JSON.stringify(payload, null, 2)}</pre>
      </details>
      <label>
        등록 모델 ID
        <input
          name="id"
          required
          maxLength={200}
          pattern="[a-zA-Z0-9][a-zA-Z0-9._-]*"
          defaultValue={typeof payload.modelId === 'string' ? payload.modelId : ''}
        />
      </label>
      <label>
        모델 이름
        <input name="name" required maxLength={200} defaultValue={String(payload.name ?? '')} />
      </label>
      <label>
        제작사
        <input
          name="company"
          required
          maxLength={200}
          defaultValue={String(payload.company ?? '')}
        />
      </label>
      <label>
        검토 사유
        <textarea name="reason" required maxLength={500} />
      </label>
      <p>
        확인하지 않은 가격·사양·성능 등급은 생성하지 않는다. 변경 세트를 검토·승인·발행하면 등록과
        원문 대응이 반영된다.
      </p>
      {error !== null ? <p role="alert">{error}</p> : null}
      {!enabled ? <p>발행한 기준자료가 있어야 모델 등록 변경 세트를 만들 수 있다.</p> : null}
      <button type="submit" disabled={!enabled || pending || candidate.state !== 'pending'}>
        모델 등록 변경 세트 만들기
      </button>
    </form>
  )
}

export function PerformanceReviewPanel({
  run,
  health,
  service,
  canPublish,
}: {
  readonly run: IngestionRunDetailDto
  readonly health: ModelSourceHealthDto
  readonly service: PerformanceManagement
  readonly canPublish: boolean
}) {
  const [validation, setValidation] = useState<Validation | null>(null),
    [excluded, setExcluded] = useState<Record<string, string>>({}),
    [ack, setAck] = useState<readonly string[]>([]),
    [reviewed, setReviewed] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null)
  const expectedHead =
    health.performanceHead === null
      ? null
      : {
          publicationId: health.performanceHead.publicationId,
          generation: health.performanceHead.generation,
        }
  const request = (): PerformanceReviewRequest => ({
    sourceId: run.sourceId,
    runId: run.id,
    expectedHead,
    excluded: Object.entries(excluded).map(([candidateId, reason]) => ({
      candidateId,
      reason: reason.trim(),
    })),
    acknowledgedWarnings: ack,
  })
  const act = async (action: () => Promise<void>) => {
    setPending(true)
    setError(null)
    try {
      await action()
    } catch (cause) {
      setError(platformScreenError(cause).message)
      setValidation(null)
      setReviewed(false)
    } finally {
      setPending(false)
    }
  }
  const complete = run.status === 'completed' && run.lastErrorCode === null
  const candidates = run.candidates.filter((row) => row.kind === 'model_performance')
  return (
    <section className={styles.panel} aria-label="모델 성능 검토">
      <h3>모델 성능 검토</h3>
      <p>
        현재 성능: {health.performanceHead?.snapshotId ?? '발행 자료 없음'}. 가격과 별도로 발행하며
        조직 자료의 공개 범위를 바꾸지 않는다.
      </p>
      {!complete ? <p>전체 페이지의 수집을 완료한 뒤 성능을 검증할 수 있다.</p> : null}
      {run.candidates
        .filter((row) => row.kind === 'model' && row.state === 'pending')
        .map((candidate) => (
          <PerformanceMappingForm
            key={candidate.id}
            sourceId={run.sourceId}
            candidate={candidate}
            health={health}
            service={service}
          />
        ))}
      {candidates.map((candidate) => (
        <details key={candidate.id}>
          <summary>
            {String(candidate.payload.providerModelId ?? candidate.logicalKey)} ·{' '}
            {candidate.issues.length === 0
              ? '지표 확인'
              : candidate.issues.map((issue) => issue.code).join(', ')}
          </summary>
          <pre className={catalogStyles.sourcePayload}>
            {JSON.stringify(candidate.payload, null, 2)}
          </pre>
          {candidate.issues.some(
            (issue) =>
              issue.code === 'MODEL_UNRESOLVED' || issue.code === 'MODEL_PERFORMANCE_MISSING',
          ) ? (
            <label>
              제외 사유(미대응·지표 없음만 제외 가능)
              <input
                maxLength={500}
                value={excluded[candidate.id] ?? ''}
                disabled={pending}
                onChange={(event) => {
                  const next = { ...excluded }
                  if (event.target.value === '') delete next[candidate.id]
                  else next[candidate.id] = event.target.value
                  setExcluded(next)
                  setValidation(null)
                  setReviewed(false)
                  setAck([])
                }}
              />
            </label>
          ) : null}
        </details>
      ))}
      <button
        type="button"
        disabled={pending || !complete}
        onClick={() =>
          void act(async () => {
            setReviewed(false)
            setAck([])
            setValidation(await service.validate({ ...request(), acknowledgedWarnings: [] }))
          })
        }
      >
        성능 후보 검증
      </button>
      {validation === null ? null : (
        <div>
          <p>
            검증한 자료: <code>{validation.snapshotId}</code>
          </p>
          {validation.warnings.map((warning) => (
            <label key={warning}>
              <input
                type="checkbox"
                checked={ack.includes(warning)}
                disabled={pending}
                onChange={(event) =>
                  setAck(
                    event.target.checked ? [...ack, warning] : ack.filter((row) => row !== warning),
                  )
                }
              />
              경고 확인: {warning}
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={reviewed}
              disabled={pending}
              onChange={(event) => setReviewed(event.target.checked)}
            />
            고정 모델·지표·평가 조건과 제외 사유를 검토했다
          </label>
          <button
            type="button"
            disabled={
              pending ||
              !canPublish ||
              !reviewed ||
              validation.warnings.some((warning) => !ack.includes(warning))
            }
            onClick={() =>
              void act(async () => {
                const result = await service.publish({
                  ...request(),
                  validationHash: validation.validationHash,
                  reviewed: true,
                })
                setNotice(`성능을 발행했다: ${result.snapshotId}`)
                setValidation(null)
                setReviewed(false)
              })
            }
          >
            검토한 성능 발행
          </button>
        </div>
      )}
      {notice !== null ? <p role="status">{notice}</p> : null}
      {error !== null ? <p role="alert">{error}</p> : null}
      {canPublish && health.performanceHead?.publicationId != null ? (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault()
            const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
            if (!pending)
              void act(async () => {
                await service.withdraw({
                  sourceId: run.sourceId,
                  publicationId: health.performanceHead!.publicationId!,
                  expectedHead,
                  replacementPublicationId: null,
                  reason,
                })
                setNotice('성능을 철회했다. 현재 자료 없음으로 전환했으며 과거 원문은 보존한다.')
              })
          }}
        >
          <label>
            성능 철회 사유
            <textarea name="reason" required maxLength={500} />
          </label>
          <button type="submit" disabled={pending}>
            현재 성능 철회
          </button>
        </form>
      ) : null}
    </section>
  )
}

function PerformanceMappingForm({
  sourceId,
  candidate,
  health,
  service,
}: {
  readonly sourceId: string
  readonly candidate: IngestionCandidateDto
  readonly health: ModelSourceHealthDto
  readonly service: PerformanceManagement
}) {
  const [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null)
  const models = health.models.filter((model) => model.modelRevisionId !== null)
  const identity = candidate.payload,
    alias = health.paths.find(
      (path) =>
        path.providerModelId === identity.providerModelId &&
        path.channel === identity.channel &&
        path.region === identity.region,
    )
  return (
    <details>
      <summary>
        {String(identity.name ?? identity.providerModelId ?? candidate.logicalKey)} 모델 대응 검토
      </summary>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget),
            revision = String(form.get('revision') ?? ''),
            reason = String(form.get('reason') ?? '').trim()
          if (pending || !models.some((model) => model.modelRevisionId === revision)) return
          setPending(true)
          setError(null)
          void service
            .mapping({
              sourceId,
              candidateId: candidate.id,
              modelReleaseId: health.modelReleaseId,
              modelRevisionId: revision,
              expectedAliasId: alias?.aliasId ?? null,
              reason,
            })
            .then(() =>
              setNotice(
                '모델 대응을 승인했다. 새 수집 실행에서 승인한 대응을 고정하며 과거 후보는 유지한다.',
              ),
            )
            .catch((cause) => setError(platformScreenError(cause).message))
            .finally(() => setPending(false))
        }}
      >
        <p>
          원문 ID: {String(identity.providerModelId ?? '미확인')} ·{' '}
          {String(identity.channel ?? '미확인')} · {String(identity.region ?? '지역 미지정')}
        </p>
        <label>
          대응할 등록 모델
          <select
            name="revision"
            required
            disabled={pending || models.length === 0}
            defaultValue=""
          >
            <option value="">모델 선택</option>
            {models.map((model) => (
              <option key={model.modelRevisionId} value={model.modelRevisionId!}>
                {model.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          대응 검토 사유
          <textarea name="reason" required maxLength={500} />
        </label>
        {models.length === 0 ? <p>발행한 모델 개정이 없다. 모델을 먼저 등록·발행한다.</p> : null}
        <button type="submit" disabled={pending || models.length === 0}>
          정확한 모델 대응 승인
        </button>
        {notice !== null ? <p role="status">{notice}</p> : null}
        {error !== null ? <p role="alert">{error}</p> : null}
      </form>
    </details>
  )
}
