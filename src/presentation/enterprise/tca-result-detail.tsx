'use client'
import { useState } from 'react'
import type { TcaLedgerDetailDto } from '@/application/enterprise/dtos/ui-editing'
import type { ResultDocument3 } from '@/application/tca/documents'
import { ScreenAction, ScreenNotice, ScreenTable, formatScreenAmount } from './screen-primitives'
import { ScreenDialog } from './screen-dialog'

export function formatTcaCost(value: ResultDocument3['result']['total']): string {
  const money = (amount: string, currency: string) => `${formatScreenAmount(amount)} ${currency}`
  return value.status === 'calculated'
    ? money(value.value.amount, value.value.currency)
    : value.status === 'unknown'
      ? `미산정 · ${value.reasonCode}${value.knownPartial ? ` · 확인 부분 ${money(value.knownPartial.amount, value.knownPartial.currency)}` : ''}`
      : `해당 없음 · ${value.reasonCode}`
}
/** 서버가 현재 read 허용한 동일 Result3만 표시하며 drawer state에는 금액 복사본을 남기지 않는다. */
export function TcaResultDetail({
  document: doc,
  preview = false,
  discloseInputOrigin = true,
  ledger,
}: {
  readonly document: ResultDocument3
  readonly preview?: boolean
  readonly discloseInputOrigin?: boolean
  readonly ledger?: TcaLedgerDetailDto | null
}) {
  const [detail, setDetail] = useState<string | null>(null)
  const result = doc.result,
    outcome = result.outcome,
    fixedLedger =
      ledger?.revision.id === doc.scenario.tca.ledgerRevisionId &&
      ledger.revision.payloadHash === doc.scenario.tca.ledgerHash &&
      ledger.boundary.id === doc.scenario.tca.boundaryRevisionId &&
      ledger.boundary.payloadHash === doc.scenario.tca.boundaryHash
        ? ledger
        : null
  const rows =
    detail === 'total' ? result.rows : result.rows.filter((row) => row.lineRevisionId === detail)
  const bindings = doc.inputManifest.evidenceBindings.filter(
    (binding) => detail === 'total' || binding.lineRevisionId === detail,
  )
  return (
    <>
      <p>
        비용 기준 {result.recognitionBasis} · 포함 범위{' '}
        {result.completeness.status === 'complete' ? '확인' : '부분'} · 누락{' '}
        {result.completeness.missingFields.length}개
        {discloseInputOrigin && (
          <> · 예시 입력 의존 {result.syntheticDependency ? '있음' : '없음'}</>
        )}
      </p>
      <p data-testid={preview ? 'tc-preview-total' : 'tc-fixed-total'}>
        총비용 {formatTcaCost(result.total)}
      </p>
      <p>
        {outcome.status === 'calculated' &&
        new Date(outcome.quantity.period.end).getTime() -
          new Date(outcome.quantity.period.start).getTime() <=
          31 * 86400000
          ? '월 TCA'
          : '고정 기간 TCA'}{' '}
        분자 / Goodput 분모 · 같은 고정 정의·기간의 유효 결과당 비용
      </p>
      <p>
        Goodput{' '}
        {outcome.status === 'calculated'
          ? `${formatScreenAmount(outcome.quantity.value)} ${outcome.quantity.unit} · ${outcome.measurementKind} · ${outcome.quantity.period.start} ~ ${outcome.quantity.period.end} · ${outcome.quantity.populationId} · ${outcome.cohortComplete ? '코호트 완료' : '코호트 미완료'}${discloseInputOrigin ? ' · 예시 입력' : ''}`
          : `${outcome.status} · ${outcome.reasonCode}`}
      </p>
      <p data-testid={preview ? 'tc-preview-unit-cost' : 'tc-fixed-unit-cost'}>
        유효 결과당 단가 {formatTcaCost(result.unitCost)}
      </p>
      <p>미배분 {formatTcaCost(result.unallocated)} · 실현 절감 주장 불가</p>
      <ScreenAction onClick={() => setDetail('total')}>총비용 근거 상세</ScreenAction>
      <ScreenTable
        label={preview ? '서버 미리보기 TC 비용 행' : '서버 고정 TC 비용 행'}
        headings={['고정 행', '비용', '총비용 포함', '근거']}
      >
        {result.rows.map((row) => (
          <tr key={row.lineRevisionId}>
            <th scope="row">
              {row.sourceLineKey}
              <br />
              {row.lineRevisionId}
            </th>
            <td>{formatTcaCost(row.cost)}</td>
            <td>{row.includedInTotal ? '포함' : '제외'}</td>
            <td>
              <ScreenAction onClick={() => setDetail(row.lineRevisionId)}>
                근거 상세 · {row.sourceLineKey}
              </ScreenAction>
            </td>
          </tr>
        ))}
      </ScreenTable>
      {result.completeness.missingFields.length > 0 && (
        <ScreenNotice warning title="미확인 비용 확인 필요">
          {result.completeness.missingFields.join(', ')}. 확인 부분은 전체 TCA가 아닙니다.
        </ScreenNotice>
      )}
      <ScreenDialog
        open={detail !== null}
        title="고정 비용 근거 상세"
        onCancel={() => setDetail(null)}
      >
        <p>
          고정 지문 {doc.fingerprint} · 원장 {doc.inputManifest.ledgerRevisionId} · 경계{' '}
          {doc.inputManifest.boundaryRevisionId} · 계산 정책 {doc.policyVersion}
        </p>
        <p>
          산식: 고정 행의 인식 금액에 포함 관계와 기간·세금 정책을 적용해 한 번씩 합산합니다. 유효
          결과당 비용은 동일 총비용 ÷ 동일 정의·기간의 Goodput입니다.
        </p>
        <p>
          포함·제외 근거와 배부 범위: {result.recognitionBasis} · 미배분{' '}
          {formatTcaCost(result.unallocated)} · 제외 분류{' '}
          {result.excludedCategories.join(', ') || '없음'}
        </p>
        {rows.map((row) => (
          <section key={row.lineRevisionId}>
            <h3>{row.sourceLineKey}</h3>
            <p>
              금액 {formatTcaCost(row.cost)} · {row.includedInTotal ? '총비용 포함' : '총비용 제외'}{' '}
              · 원천 사건 {row.economicEventId}
            </p>
            {(() => {
              const line = fixedLedger?.revision.lines.find(
                (item) =>
                  item.id === row.lineRevisionId &&
                  item.payloadHash ===
                    doc.inputManifest.costLineRevisions.find(
                      (binding) => binding.id === row.lineRevisionId,
                    )?.hash,
              )
              return line ? (
                <div data-testid={`fixed-line-details-${line.sourceLineKey}`}>
                  <p>
                    원장 ID {fixedLedger!.ledgerId} · 원장 개정 {fixedLedger!.revision.id} · 행 이름{' '}
                    {line.sourceLineKey} · 분류 {line.categoryId} · 책임 역할 {line.ownerRole}
                  </p>
                  <p>
                    출처 {line.origin} · 근거 수준 {line.evidenceLevel} · 원래 금액{' '}
                    {formatTcaCost(line.originalAmount)}
                  </p>
                  <p>
                    수량 {line.quantity ? `${line.quantity.value} ${line.quantity.unit}` : '미지정'}{' '}
                    · 단가 {line.rate ? `${line.rate.amount} ${line.rate.currency}` : '미지정'} ·
                    단가 기준 수량 {line.rateUnitQuantity ?? '미지정'}
                  </p>
                  <p>
                    서비스 기간 {line.servicePeriod.start} ~ {line.servicePeriod.end} ·{' '}
                    {line.servicePeriod.timeZone} · 현금 일자 {line.cashDate ?? '미확인'} · 인식
                    정책 {line.recognitionPolicy} · 반복 {line.recurrence}
                  </p>
                  <p>
                    포함 관계 {line.inclusion} · 포함 부모 {line.includedInLineId ?? '없음'} · 배부
                    범위 {line.scope.kind} ·{' '}
                    {line.scope.kind === 'direct_workload'
                      ? line.scope.projectWorkloadId
                      : line.scope.kind === 'shared_pool'
                        ? `${line.scope.resourceId} / ${line.scope.resourceRevisionId}`
                        : '미배부 원천 유지'}
                  </p>
                  <p>
                    세금 정책 {fixedLedger!.boundary.taxPolicy} · 회수 가능 세금{' '}
                    {line.taxRecoverable === null
                      ? '미확인'
                      : line.taxRecoverable
                        ? '예'
                        : '아니오'}{' '}
                    · 고정 환율{' '}
                    {line.fx
                      ? `${line.fx.revisionId} / ${line.fx.rate} ${line.fx.fromCurrency}→${line.fx.toCurrency}`
                      : '환율 적용 없음'}
                  </p>
                  <p>고정 가정 {line.assumptions.join(' · ') || '명시 가정 없음'}</p>
                  {line.sourceProjection && (
                    <p>
                      고정 원천 증명 {line.sourceProjection.projectionId} · 원천 행{' '}
                      {line.sourceProjection.rowKey}
                    </p>
                  )}
                </div>
              ) : (
                <p>
                  이 결과와 같은 고정 원장 개정의 현재 읽기가 필요합니다. 현재 편집값으로 과거 근거
                  상세를 대체하지 않습니다.
                </p>
              )
            })()}
            <p>
              고정 행 hash{' '}
              {
                doc.inputManifest.costLineRevisions.find((line) => line.id === row.lineRevisionId)
                  ?.hash
              }
            </p>
          </section>
        ))}
        {bindings.length ? (
          bindings.map((binding) => (
            <section key={binding.lineRevisionId + binding.evidence.id}>
              <h3>고정 근거 {binding.evidence.id}</h3>
              <p>
                원천 {binding.source.id} · {binding.ref.dataType} · {binding.ref.scope} · 원문 캡처{' '}
                {binding.capture.mode} · {binding.capture.capturedAt ?? '시각 미기록'}
              </p>
              <p>
                적용 개정 {binding.applicability.id} · 처리 권리 개정 {binding.processingRights.id}{' '}
                · 원문 hash {binding.capture.rawBytesHash ?? '링크 참조'}
              </p>
            </section>
          ))
        ) : (
          <p>
            이 행은 사용자 입력 가정입니다. 외부 원문 근거를 임의로 만들지 않습니다. 구체
            담당·가정·인식 정책은 이 고정 원장 개정을 조회해 확인합니다.
          </p>
        )}
        <ScreenAction onClick={() => setDetail(null)}>근거 상세 닫기</ScreenAction>
      </ScreenDialog>
    </>
  )
}
