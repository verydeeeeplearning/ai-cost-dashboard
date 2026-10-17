'use client'
import { useEffect, useRef } from 'react'
import type { TcaEvidenceBindingManifest } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { EnterpriseFixedEvidenceView } from '@/application/enterprise/dtos/evidence'
import type { TcaLedgerDetailDto, UiWire } from '@/application/enterprise/dtos/ui-editing'
import type { SharedResourceLedgerCommands } from '@/application/tca/shared-resource-ledger-commands'
type TcaLineageSnapshot = {
  readonly view: TcaEvaluationView
  readonly ledger: TcaLedgerDetailDto | null
  readonly allocation:
    UiWire<Awaited<ReturnType<SharedResourceLedgerCommands['read']>>>['allocation'] | null
}
type TcaLineageEvidence = {
  readonly binding: TcaEvidenceBindingManifest
  readonly evidence: EnterpriseFixedEvidenceView | null
}
import { ScreenDialog } from './screen-dialog'
import { ScreenAction, ScreenNotice } from './screen-primitives'
import { formatTcaCost } from './tca-result-detail'
import styles from './screens.module.css'
export type TcaLineageTarget = 'total' | 'unit-cost' | 'unallocated' | string
/** 같은 현재 projection의 고정 행만 표시한다. 원문 bytes를 브라우저에 저장하지 않는다. */
export function TcaLineageDrawer({
  open,
  target,
  snapshot,
  source,
  busy,
  error,
  onSource,
  onSourceBack,
  onClose,
}: {
  readonly open: boolean
  readonly target: TcaLineageTarget
  readonly snapshot: TcaLineageSnapshot | null
  readonly source: TcaLineageEvidence | null
  readonly busy: boolean
  readonly error: string | null
  readonly onSource: (binding: TcaEvidenceBindingManifest) => void
  readonly onSourceBack: () => void
  readonly onClose: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null),
    sources = useRef(new Map<string, HTMLButtonElement>()),
    lastSource = useRef<string | null>(null)
  useEffect(() => {
    if (open && !busy) {
      if (source) heading.current?.focus({ preventScroll: true })
      else if (lastSource.current) {
        sources.current.get(lastSource.current)?.focus({ preventScroll: true })
        lastSource.current = null
      } else heading.current?.focus({ preventScroll: true })
    }
  }, [open, busy, source])
  const doc = snapshot?.view.document,
    ledger = snapshot?.ledger
  const rows =
    doc?.result.rows.filter(
      (r) => ['total', 'unit-cost', 'unallocated'].includes(target) || r.lineRevisionId === target,
    ) ?? []
  const title =
    target === 'total'
      ? '총비용 고정 근거'
      : target === 'unit-cost'
        ? '유효 결과당 비용 고정 근거'
        : target === 'unallocated'
          ? '미배분 고정 근거'
          : '비용 행 고정 근거'
  return (
    <ScreenDialog open={open} title={title} onCancel={onClose}>
      <h3 ref={heading} tabIndex={-1}>
        {source ? '선택한 고정 원천 상세' : title}
      </h3>
      {busy && <p role="status">현재 권한과 고정 근거를 조회합니다.</p>}
      {error && <p role="alert">{error}</p>}
      {snapshot?.view.access === 'restricted' && (
        <ScreenNotice warning title="현재 접근 제한">
          {snapshot.view.restrictionCodes.join(', ')}. 비용·근거를 표시할 수 없습니다.
        </ScreenNotice>
      )}
      {!busy && doc && ledger && (
        <>
          <p>
            고정 실행 {snapshot.view.runId} · 지문 {doc.fingerprint} · 원장 {ledger.revision.id} ·{' '}
            {ledger.revision.payloadHash} · 경계 {ledger.boundary.id}
          </p>
          <p>
            산식: 같은 고정 비용 행에 포함 관계·인식 기간·세금·환율 정책을 적용해 한 번씩
            합산합니다. 유효 결과당 비용 = 동일 총비용 ÷ 동일 정의·기간의 Goodput.
          </p>
          {target === 'unit-cost' && (
            <p>
              유효 결과당 비용 {formatTcaCost(doc.result.unitCost)} · 총비용{' '}
              {formatTcaCost(doc.result.total)} · Goodput{' '}
              {doc.result.outcome.status === 'calculated'
                ? `${doc.result.outcome.quantity.value} ${doc.result.outcome.quantity.unit} / ${doc.result.outcome.definitionRevisionId}`
                : `미산정 · ${doc.result.outcome.reasonCode}`}
            </p>
          )}
          <p>
            미배분 {formatTcaCost(doc.result.unallocated)} · {doc.result.recognitionBasis} · 계산
            정책 {doc.policyVersion} · 세금 정책 {ledger.boundary.taxPolicy} · 배부 정책{' '}
            {ledger.boundary.allocationPolicyRevisionId ?? '미지정'}
          </p>
          {snapshot.view.sourceWarnings.map((w) => (
            <ScreenNotice key={w.sourceRevisionId} warning title={`원천 상태 ${w.state}`}>
              {w.sourceRevisionId}. 과거 고정 계산값과 지문은 유지하며 새 채택 권리를 별도로
              확인합니다.
            </ScreenNotice>
          ))}
          {rows.map((row) => {
            const l = ledger.revision.lines.find((x) => x.id === row.lineRevisionId)!
            const category = ledger.boundary.categoryScope.find(
              (c) => c.categoryId === l.categoryId,
            )
            return (
              <section key={l.id} aria-label={`고정 비용 행 ${l.sourceLineKey}`}>
                <h4>{l.sourceLineKey}</h4>
                <p>
                  고정 행 {l.id} · {l.payloadHash} · 원천 사건 {l.economicEventId}
                </p>
                <p>
                  결과 금액 {formatTcaCost(row.cost)} · 원래 금액 {formatTcaCost(l.originalAmount)}{' '}
                  · {row.includedInTotal ? '총비용 포함' : '총비용 제외'}
                </p>
                <p>
                  출처 {l.origin} · {l.evidenceLevel} · 책임 역할 {l.ownerRole} · 예시 입력 의존{' '}
                  {l.provenance.syntheticDependency ? '있음' : '없음'}
                </p>
                <p>
                  포함 관계 {l.inclusion} · 포함 부모 {l.includedInLineId ?? '없음'} · 분류{' '}
                  {l.categoryId} / {category?.status ?? '미확인'} · 근거{' '}
                  {category?.reason ?? '고정 포함 정책'}
                </p>
                {l.unitCharge ? (
                  <>
                    <p>
                      명시 단위 산식: 수량 {l.unitCharge.input.quantity?.value ?? '미확인'}{' '}
                      {l.unitCharge.input.quantity?.unit?.id ?? '단위 미확인'} ÷ 단가 분모{' '}
                      {l.unitCharge.input.rate?.per?.quantity ?? '미확인'}{' '}
                      {l.unitCharge.input.rate?.per?.unit?.id ?? '단위 미확인'} × 단가{' '}
                      {l.unitCharge.input.rate?.price
                        ? `${l.unitCharge.input.rate.price.amount} ${l.unitCharge.input.rate.price.currency}`
                        : '미확인'}
                      .
                    </p>
                    <p>
                      고정 계산 분수{' '}
                      {l.unitCharge.calculation.exactAmount
                        ? `${l.unitCharge.calculation.exactAmount.numerator}/${l.unitCharge.calculation.exactAmount.denominator}`
                        : '미산정'}{' '}
                      · 반올림 {l.unitCharge.calculation.rounding.mode} /{' '}
                      {l.unitCharge.calculation.rounding.scale}
                    </p>
                    {[l.unitCharge.input.unitConversion, l.unitCharge.input.fxConversion].map(
                      (c, i) =>
                        c && (
                          <p key={i}>
                            고정 변환 {c.evidence.revisionId} / {c.evidence.payloadHash} ·{' '}
                            {c.factor.numerator}/{c.factor.denominator} · 채택{' '}
                            {c.evidence.adopted ? '예' : '아니오'}
                          </p>
                        ),
                    )}
                  </>
                ) : (
                  <p>
                    수량 {l.quantity ? `${l.quantity.value} ${l.quantity.unit}` : '미지정'} ÷ 단가
                    분모 {l.rateUnitQuantity ?? '미지정'} × 단가{' '}
                    {l.rate ? `${l.rate.amount} ${l.rate.currency}` : '미지정'} · 보고 원금의 인식
                    정책 {l.recognitionPolicy}
                  </p>
                )}
                <p>
                  서비스 기간 {l.servicePeriod.start} ~ {l.servicePeriod.end} /{' '}
                  {l.servicePeriod.timeZone} · 현금 일자 {l.cashDate ?? '미확인'} · 반복{' '}
                  {l.recurrence} · 회수 가능 세금{' '}
                  {l.taxRecoverable === null ? '미확인' : l.taxRecoverable ? '예' : '아니오'} · 환율{' '}
                  {l.fx
                    ? `${l.fx.revisionId} / ${l.fx.rate} ${l.fx.fromCurrency}→${l.fx.toCurrency}`
                    : '환율 적용 없음'}
                </p>
                <p>
                  배부 범위 {l.scope.kind} ·{' '}
                  {l.scope.kind === 'shared_pool'
                    ? `${l.scope.resourceId} / ${l.scope.resourceRevisionId}`
                    : l.scope.kind === 'direct_workload'
                      ? l.scope.projectWorkloadId
                      : '미배부 원천 유지'}
                </p>
                <p>고정 가정 {l.assumptions.join(' · ') || '명시 가정 없음'}</p>
                {doc.inputManifest.projectionBindings
                  ?.filter((p) => p.lineRevisionId === l.id)
                  .map((p) => (
                    <p key={p.projection.id}>
                      고정 엔진 원천 {p.source.runId} · {p.source.scenarioRevisionId} · 투영{' '}
                      {p.projection.id} / {p.projection.hash} · 행 {p.rowKey} · artifact{' '}
                      {p.projection.artifactHash}
                    </p>
                  ))}
                {doc.inputManifest.supportBindings
                  ?.filter((p) => p.lineRevisionId === l.id)
                  .map((p) => (
                    <p key={p.calculation.id}>
                      지원 산식 {p.formulaVersion} · 고정 계산 {p.calculation.id} /{' '}
                      {p.calculation.hash} · 정책 {p.policy.id} / {p.policy.hash} · 기초 고정 행{' '}
                      {p.baseLineRevisions.map((x) => x.id).join(', ')}
                    </p>
                  ))}
              </section>
            )
          })}
          {snapshot.allocation && (
            <section aria-label="고정 공유 원천 배부">
              <h4>고정 공유 원천 배부</h4>
              <p>
                원금 {formatTcaCost(snapshot.allocation.original)} · 미배부{' '}
                {formatTcaCost(snapshot.allocation.unallocated)} · 배부 개정{' '}
                {snapshot.allocation.allocationRevisionId} / {snapshot.allocation.allocationHash}
              </p>
              {snapshot.allocation.allocations.map((a) => (
                <p key={a.serviceRevisionId}>
                  {a.serviceId} / {a.serviceRevisionId} · {formatTcaCost(a.cost)}
                </p>
              ))}
              <p>용량 {snapshot.allocation.capacityStatus} · 실현 절감 주장 불가</p>
            </section>
          )}
          {doc.inputManifest.evidenceBindings
            .filter((b) => rows.some((r) => r.lineRevisionId === b.lineRevisionId))
            .map((b) => {
              const id = b.lineRevisionId + ':' + b.evidence.id
              return (
                <button
                  className={styles.button}
                  type="button"
                  key={id}
                  ref={(el) => {
                    if (el) sources.current.set(id, el)
                    else sources.current.delete(id)
                  }}
                  onClick={() => {
                    lastSource.current = id
                    onSource(b)
                  }}
                >
                  고정 원천 조회 · {b.evidence.id}
                </button>
              )
            })}
          {!doc.inputManifest.evidenceBindings.some((b) =>
            rows.some((r) => r.lineRevisionId === b.lineRevisionId),
          ) && <p>외부 근거 binding 없음. 고정 가정·엔진 투영·배부 proof를 확인합니다.</p>}
          {source?.evidence && (
            <section aria-label="현재 권한으로 읽은 고정 원천">
              <p>
                원천 상태 {source.evidence.current.state} · 현재 read 확인{' '}
                {source.evidence.current.checkedAt} · 새 채택{' '}
                {source.evidence.current.newAdoptionAllowed ? '허용' : '차단'}
              </p>
              <p>
                발행자 {source.evidence.fixed.source.publisher} · 방법{' '}
                {source.evidence.fixed.evidence.method ?? '미기록'} · 모집단{' '}
                {source.evidence.fixed.evidence.population ?? '미기록'} · 측정 경계{' '}
                {source.evidence.fixed.evidence.measurementBoundary ?? '미기록'} · 원단위{' '}
                {source.evidence.fixed.evidence.originalUnit ?? '미기록'}
              </p>
              <p>
                적용 {source.evidence.fixed.applicability.status} · 차이{' '}
                {source.evidence.fixed.applicability.differences.join(', ') || '없음'} · 사유{' '}
                {source.evidence.fixed.applicability.reason} · 고정 캡처 권리{' '}
                {source.binding.captureRights.id} · 고정 처리 권리{' '}
                {source.binding.processingRights.id} · 현재 권리{' '}
                {source.evidence.current.rightsRevisionId}
              </p>
              {source.evidence.current.reproduction === 'stored' ||
              source.evidence.current.reproduction === 'link_only' ? (
                <p>
                  원문 위치 {source.evidence.fixed.source.sourceLocation} · 캡처{' '}
                  {source.binding.capture.mode} · 원문 hash{' '}
                  {source.binding.capture.rawBytesHash ?? '링크 참조'}
                </p>
              ) : (
                <ScreenNotice warning title="원문 재현 제한">
                  현재 store·read 권리로 원문을 재현할 수 없습니다.
                </ScreenNotice>
              )}
              <ScreenAction onClick={onSourceBack}>비용 근거로 돌아가기</ScreenAction>
            </section>
          )}
        </>
      )}
      <ScreenAction onClick={onClose}>고정 근거 닫기</ScreenAction>
    </ScreenDialog>
  )
}
