'use client'
import { useState } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import {
  EnterpriseInvestmentWorkflowsApiClient,
  type InvestmentContractPrepayment,
} from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import {
  ScreenAction,
  ScreenPanel,
  ScreenTable,
  formatScreenAmount,
} from '@/presentation/enterprise/screen-primitives'
import styles from '@/presentation/enterprise/screens.module.css'
import { serverWorkspaceApi, useServerCommand } from './server-workspace-session'

type Contract = Extract<
  InvestmentServerView['revision'],
  { readonly paymentEvents: readonly unknown[] }
>
interface Props {
  readonly scope: EnterpriseScopeDto
  readonly contract: Contract
  readonly parentBusy?: boolean
}
const api = new EnterpriseInvestmentWorkflowsApiClient(serverWorkspaceApi)
const money = (value: { readonly amount: string; readonly currency: string }) =>
  `${formatScreenAmount(value.amount)} ${value.currency}`

/** 다른 조직·계약 개정으로 이동하면 입력과 요청을 함께 해제합니다. */
export function ServerContractPrepaymentPanel(props: Props) {
  return (
    <ContractPrepaymentForm
      key={`${props.scope.organizationId}:${props.scope.dataMode}:${props.contract.id}`}
      {...props}
    />
  )
}

function ContractPrepaymentForm({ scope, contract, parentBusy = false }: Props) {
  const payments = contract.paymentEvents.filter(
    (event) => event.kind === 'payment' && event.amount.amount.startsWith('-'),
  )
  const [prepaidEventId, setPrepaidEventId] = useState(payments[0]?.id ?? '')
  const [asOfMonth, setAsOfMonth] = useState(() => {
    const periodParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: contract.effectivePeriod.timeZone,
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(new Date(contract.effectivePeriod.start))
    return `${periodParts.find((row) => row.type === 'year')!.value}-${periodParts.find((row) => row.type === 'month')!.value}`
  })
  const [refundPolicy, setRefundPolicy] = useState<'unknown' | 'non_refundable'>('unknown')
  const [result, setResult] = useState<{
    readonly key: string
    readonly document: InvestmentContractPrepayment
  } | null>(null)
  const command = useServerCommand(() => setResult(null))
  const input = {
    contract: { entityId: contract.entityId, revisionId: contract.id },
    prepaidEventId,
    asOfMonth,
    refundPolicy,
  }
  const inputKey = JSON.stringify(input)
  const displayed = result?.key === inputKey ? result.document.result : null
  const busy = parentBusy || command.busy
  const ready = !!contract.recognitionPolicyRevisionId && !!prepaidEventId && !!asOfMonth
  const clear = () => setResult(null)
  return (
    <ScreenPanel title="선납 원가와 미사용 금액">
      <p>
        저장한 지급 계획과 서비스 기간에 따른 관리 원가입니다. 미사용 금액과 환급 조건을 구분해
        확인합니다.
      </p>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      {!contract.recognitionPolicyRevisionId && (
        <p>비용 인식 정책을 먼저 저장하면 월별 원가를 확인할 수 있습니다.</p>
      )}
      <fieldset disabled={busy} className={styles.form}>
        <label>
          원가를 나눌 지급 계획
          <select
            value={prepaidEventId}
            onChange={(event) => {
              clear()
              setPrepaidEventId(event.target.value)
            }}
          >
            <option value="">지급 계획 선택</option>
            {payments.map((event) => (
              <option key={event.id} value={event.id}>
                {new Intl.DateTimeFormat('ko-KR', {
                  timeZone: contract.effectivePeriod.timeZone,
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                }).format(new Date(event.at))}{' '}
                · {money({ ...event.amount, amount: event.amount.amount.slice(1) })} ·{' '}
                {event.paymentStatus === 'paid' && event.confidence === 'confirmed'
                  ? '지급 확인'
                  : '지급 계획'}
              </option>
            ))}
          </select>
        </label>
        <label>
          비용을 확인할 월
          <input
            type="month"
            value={asOfMonth}
            onChange={(event) => {
              clear()
              setAsOfMonth(event.target.value)
            }}
          />
        </label>
        <p>서비스 시간대인 {contract.effectivePeriod.timeZone}의 매월 1일 0시를 사용합니다.</p>
        <label>
          환급 조건 가정
          <select
            value={refundPolicy}
            onChange={(event) => {
              clear()
              setRefundPolicy(event.target.value as typeof refundPolicy)
            }}
          >
            <option value="unknown">조건 미확인</option>
            <option value="non_refundable">환급 불가로 검토</option>
          </select>
        </label>
      </fieldset>
      <ScreenAction
        unavailable={busy || !ready}
        unavailableReason={
          busy ? '요청을 처리하고 있습니다.' : '지급 계획과 비용 인식 정책을 먼저 확인하세요.'
        }
        onClick={() => {
          setResult(null)
          void command.run(async (signal) => {
            const document = await api.contractPrepayment(scope, input, signal)
            signal.throwIfAborted()
            setResult({ key: inputKey, document })
          })
        }}
      >
        선납 원가 미리보기
      </ScreenAction>
      {displayed && (
        <section aria-label="선납 원가 결과">
          <p>
            {displayed.paymentConfirmed ? '지급 확인 금액' : '지급 계획 금액'}{' '}
            {money(displayed.prepaidBasis)} · {displayed.elapsedMonths}/{displayed.serviceMonths}
            개월
          </p>
          <ScreenTable label="선납 원가·미사용·환급" headings={['구분', '금액']}>
            <tr>
              <td>경과 서비스 원가</td>
              <td>{money(displayed.recognized)}</td>
            </tr>
            <tr>
              <td>미사용 기간 금액</td>
              <td>{money(displayed.unused)}</td>
            </tr>
            <tr>
              <td>앞으로의 지급 계획</td>
              <td>{money(displayed.futurePayments)}</td>
            </tr>
            <tr>
              <td>미지급 계획 의무</td>
              <td>{money(displayed.contractObligations.hypothetical)}</td>
            </tr>
            <tr>
              <td>확정 미지급 의무</td>
              <td>{money(displayed.contractObligations.confirmed)}</td>
            </tr>
            <tr>
              <td>환급 조건 검토액</td>
              <td>
                {displayed.refundable.status === 'calculated'
                  ? money(displayed.refundable.value)
                  : '조건 미확인'}
              </td>
            </tr>
          </ScreenTable>
          <p>환급 조건은 검토 가정입니다. 미사용 금액을 현금 환급으로 처리하지 않습니다.</p>
          <ScreenTable label="선납 월별 원가" headings={['서비스 월', '월 원가']}>
            {displayed.monthlyRecognition.map((amount, index) => (
              <tr key={index}>
                <td>{index + 1}개월차</td>
                <td>{money(amount)}</td>
              </tr>
            ))}
          </ScreenTable>
        </section>
      )}
    </ScreenPanel>
  )
}
