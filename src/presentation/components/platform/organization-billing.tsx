'use client'

import { useId, useState } from 'react'
import {
  ACTUAL_COMPONENT_LABELS,
  ACTUAL_COST_KIND_LABELS,
} from '@/application/mappers/actuals-export'
import type {
  ActualComponent,
  ActualCostKind,
  BillingMappingListDto,
} from '@/application/platform/dtos/actuals'
import type {
  BillingConnectionListDto,
  BillingImportDetailDto,
  BillingImportSummaryDto,
} from '@/application/platform/dtos/billing'
import { SideDrawer } from '@/presentation/components/side-drawer'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { PlatformTable } from './platform-table'
import actualsStyles from './budget-actuals.module.css'
import styles from './organization-settings.module.css'

const PROVIDER_LABELS: Readonly<Record<string, string>> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  aws: 'AWS',
  azure: 'Azure',
  gcp: 'Google Cloud',
}
const STATUS_LABELS = { previewed: '미리보기', confirmed: '확정', rejected: '반려' } as const
/** 행 문제 코드의 표시 이름이다. 모르는 코드는 코드를 그대로 표시한다. */
const ISSUE_LABELS: Readonly<Record<string, string>> = {
  RECORD_KIND_INVALID: '레코드 종류 오류',
  PERIOD_INVALID: '기간 오류',
  PERIOD_GRAIN_UNSUPPORTED: '일·월 단위가 아닌 기간',
  COST_KIND_INVALID: '비용 종류 오류',
  COMPONENT_INVALID: '구성 요소 오류',
  AMOUNT_REQUIRED: '금액 없음',
  AMOUNT_INVALID: '금액 형식 오류',
  CREDIT_SIGN: '크레딧·환불 부호 오류',
  NEGATIVE_AMOUNT: '음수 금액',
  CURRENCY_INVALID: '통화 코드 오류',
  COST_FIELDS_IN_USAGE: '사용량 행의 비용 값',
  QUANTITY_REQUIRED: '수량 없음',
  QUANTITY_INVALID: '수량 형식 오류',
  UNIT_REQUIRED: '단위 없음',
  DUPLICATE_RECORD: '중복 행',
  ACCOUNT_REQUIRED: '계정 없음',
  SOURCE_RECORD_ID_REQUIRED: '원본 행 ID 없음',
  BOOLEAN_INVALID: '참·거짓 값 오류',
  SECRET_VALUE: '비밀 값으로 보이는 값',
}
const DATE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

const providerText = (provider: string) => PROVIDER_LABELS[provider] ?? provider
const rangeText = (start: string, end: string) =>
  `${start} ~ ${new Date(Date.parse(`${end}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10)}`
const totalsText = (item: BillingImportSummaryDto) =>
  [
    ...item.totals.costs.map(
      ({ component, currency, amount }) =>
        `${ACTUAL_COMPONENT_LABELS[component as ActualComponent] ?? component} ${currency} ${amount}`,
    ),
    ...item.totals.usage.map(({ unit, quantity }) => `${unit} ${quantity}`),
  ].join(', ') || '-'

export interface BillingSyncInput {
  readonly connectionId: string
  readonly expectedVersion: number
  readonly start: string
  readonly end: string
  readonly recordKind: 'cost' | 'usage'
}

export interface BillingConfirmInput {
  readonly importId: string
  /** complete는 전체 확정, partial은 정상 행만 확정이다. */
  readonly mode: 'complete' | 'partial'
  readonly replace: boolean
}

export interface BillingMappingInput {
  readonly expectedMappingVersion: number
  readonly provider: string
  readonly externalAccountId: string
  readonly dimensionType: 'project' | 'workspace'
  readonly dimensionId: string
  readonly projectId: string
  readonly validFrom: string
}

export interface OrganizationBillingProps {
  readonly connections: BillingConnectionListDto
  readonly imports: readonly BillingImportSummaryDto[]
  readonly mappings: BillingMappingListDto
  readonly projects: readonly { readonly id: string; readonly name: string }[]
  /** 연 배치의 상세다. 없으면 상세 창을 닫는다. */
  readonly detail: BillingImportDetailDto | null
  /** 오늘 날짜(YYYY-MM-DD)다. */
  readonly today: string
  readonly onUpload: (input: {
    readonly provider: string
    readonly fileName: string
    readonly content: string
  }) => Promise<void>
  readonly onOpenImport: (importId: string) => Promise<void>
  readonly onCloseImport: () => void
  readonly onConfirm: (input: BillingConfirmInput) => Promise<void>
  readonly onReject: (importId: string, reason: string) => Promise<void>
  readonly onSync: (input: BillingSyncInput) => Promise<void>
  readonly onMap: (input: BillingMappingInput) => Promise<void>
}

/** 비동기 동작의 진행·오류 상태다. 실패하면 화면 오류 문구를 표시한다. */
function useAction() {
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const run = async (work: () => Promise<void>) => {
    setPending(true)
    setFailure(null)
    try {
      await work()
    } catch (cause) {
      setFailure(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }
  return { pending, failure, setFailure, run }
}

/**
 * 조직 설정의 실적 자료 탭이다(2C 7-9). 청구 연결과 API 수집, 실적 CSV 입력, 배치 목록과 상세(확정·반려), 외부 차원의
 * 프로젝트 매핑을 한 화면에서 처리한다. 키 입력란은 제공하지 않고, 같은 범위의 CSV와 API 자료는 대체를 명시해야 확정한다.
 */
export function OrganizationBilling(props: OrganizationBillingProps) {
  const projectName = (id: string) => props.projects.find((item) => item.id === id)?.name ?? id
  return (
    <>
      <h2>실적 자료</h2>
      <p>
        공급업체 비용 API와 청구 CSV를 미리보기 배치로 입력하고, 확인한 배치만 확정해 예산 대비
        실적에 사용한다. 이전 배치는 삭제하지 않는다.
      </p>
      <Connections {...props} />
      <Upload onUpload={props.onUpload} />
      <Imports imports={props.imports} onOpenImport={props.onOpenImport} />
      <Mappings {...props} projectName={projectName} />
      {props.detail === null ? null : (
        <ImportDetail
          key={props.detail.import.id}
          detail={props.detail}
          onClose={props.onCloseImport}
          onConfirm={props.onConfirm}
          onReject={props.onReject}
        />
      )}
    </>
  )
}

function Connections(props: OrganizationBillingProps) {
  const id = useId()
  const { items, liveSyncAllowed } = props.connections
  const [chosen, setChosen] = useState(items[0]?.id ?? '')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [recordKind, setRecordKind] = useState<'cost' | 'usage'>('cost')
  const action = useAction()
  const connection = items.find((item) => item.id === chosen) ?? null
  const blocked = !liveSyncAllowed
    ? '이 배포에서는 공급업체 API 수집을 하지 않는다. 운영 배포에서 수집한다.'
    : connection === null
      ? null
      : !connection.enabled
        ? '중지한 연결은 수집하지 않는다.'
        : !connection.credentialConfigured
          ? '운영자가 서버에 이 연결의 관리자 키를 등록해야 수집할 수 있다.'
          : null

  const sync = () => {
    if (connection === null) return
    if (!DATE.test(start) || !DATE.test(end) || end <= start)
      return action.setFailure('수집 기간을 YYYY-MM-DD로 입력하고, 종료일을 시작일보다 뒤로 한다.')
    void action.run(() =>
      props.onSync({
        connectionId: connection.id,
        expectedVersion: connection.version,
        start,
        end,
        recordKind,
      }),
    )
  }

  return (
    <>
      <h3>청구 연결</h3>
      {items.length === 0 ? (
        <p>
          등록한 청구 연결이 없다. 운영자가 서버에 관리자 키를 등록해야 연결할 수 있다. 연결 전에는
          청구 CSV로 실적을 입력한다.
        </p>
      ) : (
        <PlatformTable label="청구 연결">
          <thead>
            <tr>
              <th scope="col">공급업체</th>
              <th scope="col">계정</th>
              <th scope="col">수집 차원</th>
              <th scope="col">상태</th>
              <th scope="col">마지막 성공</th>
              <th scope="col">마지막 오류</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <th scope="row">{providerText(item.provider)}</th>
                <td>{item.externalAccountId}</td>
                <td>{item.allowedDimensions.join(', ') || '없음'}</td>
                <td>
                  {!item.enabled ? '중지' : item.credentialConfigured ? '사용' : '서버 설정 필요'}
                </td>
                <td>
                  {item.lastSuccessAt === null ? '-' : formatLocalDateTime(item.lastSuccessAt)}
                </td>
                <td>{item.lastErrorCode ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </PlatformTable>
      )}
      {items.length === 0 && liveSyncAllowed ? null : blocked === null ? null : <p>{blocked}</p>}
      {items.length === 0 ? null : (
        <form
          className={actualsStyles.row}
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            sync()
          }}
        >
          {items.length > 1 ? (
            <label className={actualsStyles.field}>
              수집할 연결
              <select value={chosen} onChange={(event) => setChosen(event.target.value)}>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {`${providerText(item.provider)} · ${item.externalAccountId}`}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className={actualsStyles.field} htmlFor={`${id}-start`}>
            수집 시작일
            <input
              id={`${id}-start`}
              placeholder="YYYY-MM-DD"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label className={actualsStyles.field} htmlFor={`${id}-end`}>
            수집 종료일(제외)
            <input
              id={`${id}-end`}
              placeholder="YYYY-MM-DD"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </label>
          <label className={actualsStyles.field}>
            수집 자료
            <select
              value={recordKind}
              onChange={(event) => setRecordKind(event.target.value as 'cost' | 'usage')}
            >
              <option value="cost">비용</option>
              <option value="usage">사용량</option>
            </select>
          </label>
          <button type="submit" disabled={action.pending || blocked !== null}>
            {recordKind === 'cost' ? '비용 수집' : '사용량 수집'}
          </button>
        </form>
      )}
      {items.length > 0 ? (
        <p>
          한 번에 31일까지 수집하고, 수집한 자료는 미리보기 배치가 된다. 확정 전에는 실적에 반영하지
          않는다.
        </p>
      ) : null}
      {action.failure === null ? null : <p role="alert">{action.failure}</p>}
    </>
  )
}

function Upload({ onUpload }: Pick<OrganizationBillingProps, 'onUpload'>) {
  const id = useId()
  const [provider, setProvider] = useState('openai')
  const [file, setFile] = useState<File | null>(null)
  const action = useAction()
  const submit = () => {
    if (file === null) return action.setFailure('실적 CSV 파일을 선택한다.')
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(provider.trim()))
      return action.setFailure('공급업체 이름은 소문자·숫자·하이픈으로 입력한다.')
    void action.run(async () => {
      await onUpload({ provider: provider.trim(), fileName: file.name, content: await file.text() })
      setFile(null)
    })
  }
  return (
    <>
      <h3>실적 CSV 입력</h3>
      <p>
        공통 실적 CSV(계정·기간·레코드 종류·비용 종류·금액·통화)를 올리면, 행 오류와 합계를 확인할
        수 있는 미리보기 배치를 만든다. 파일은 2MiB·5,000행까지 입력한다.
      </p>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <label htmlFor={`${id}-provider`}>공급업체</label>
        <input
          id={`${id}-provider`}
          value={provider}
          onChange={(event) => setProvider(event.target.value)}
        />
        <label htmlFor={`${id}-file`}>실적 CSV 파일</label>
        <input
          id={`${id}-file`}
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <button type="submit" disabled={action.pending}>
          미리보기 만들기
        </button>
      </form>
      {action.failure === null ? null : <p role="alert">{action.failure}</p>}
    </>
  )
}

function Imports({
  imports,
  onOpenImport,
}: Pick<OrganizationBillingProps, 'imports' | 'onOpenImport'>) {
  const action = useAction()
  return (
    <>
      <h3>실적 배치</h3>
      <PlatformTable label="실적 배치">
        <thead>
          <tr>
            <th scope="col">파일·출처</th>
            <th scope="col">공급업체·계정</th>
            <th scope="col">기간</th>
            <th scope="col">비용 종류</th>
            <th scope="col">상태</th>
            <th scope="col">행</th>
            <th scope="col">합계</th>
            <th scope="col">등록</th>
            <th scope="col">작업</th>
          </tr>
        </thead>
        <tbody>
          {imports.length === 0 ? (
            <tr>
              <td colSpan={9}>입력한 실적 배치가 없다.</td>
            </tr>
          ) : (
            imports.map((item) => (
              <tr key={item.id}>
                <th scope="row">{item.fileName ?? 'API 수집'}</th>
                <td>{`${providerText(item.provider)} · ${item.externalAccountId}`}</td>
                <td>{rangeText(item.periodStart, item.periodEnd)}</td>
                <td>
                  {item.costKind === null
                    ? '사용량'
                    : (ACTUAL_COST_KIND_LABELS[item.costKind as ActualCostKind] ?? item.costKind)}
                </td>
                <td>{STATUS_LABELS[item.status]}</td>
                <td>
                  {item.errorCount === 0
                    ? `${item.rowCount}행`
                    : `${item.rowCount}행 · 오류 ${item.errorCount}행`}
                </td>
                <td>{totalsText(item)}</td>
                <td>{formatLocalDateTime(item.createdAt)}</td>
                <td>
                  <button
                    type="button"
                    disabled={action.pending}
                    onClick={() => void action.run(() => onOpenImport(item.id))}
                  >
                    상세
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </PlatformTable>
      {action.failure === null ? null : <p role="alert">{action.failure}</p>}
    </>
  )
}

function ImportDetail({
  detail,
  onClose,
  onConfirm,
  onReject,
}: {
  readonly detail: BillingImportDetailDto
  readonly onClose: () => void
  readonly onConfirm: OrganizationBillingProps['onConfirm']
  readonly onReject: OrganizationBillingProps['onReject']
}) {
  const id = useId()
  const item = detail.import
  const [replace, setReplace] = useState(false)
  const [reason, setReason] = useState('')
  const action = useAction()
  const overlap = detail.overlap.currentImportIds.length > 0
  const open = item.status === 'previewed'
  const ready = open && (!overlap || replace)
  const confirm = (mode: 'complete' | 'partial') =>
    void action.run(() => onConfirm({ importId: item.id, mode, replace }))
  const reject = () => {
    if (reason.trim() === '') return action.setFailure('반려 사유를 입력한다.')
    void action.run(() => onReject(item.id, reason.trim()))
  }

  return (
    <SideDrawer title={`실적 배치 상세 · ${item.fileName ?? 'API 수집'}`} onClose={onClose}>
      <p>
        {`${providerText(item.provider)} · ${item.externalAccountId} · ${rangeText(item.periodStart, item.periodEnd)} · ${STATUS_LABELS[item.status]}`}
      </p>
      <p>{`합계: ${totalsText(item)} · 정상 ${item.validRowCount}행 · 오류 ${item.errorCount}행`}</p>
      <p>{`파일 해시 ${item.fileHash}`}</p>
      {detail.duplicate ? <p>같은 원문을 이미 입력해 기존 배치를 표시한다.</p> : null}
      {overlap ? (
        <>
          <p>
            현재 실적과 기간이 겹치는 배치가 있다. 확정하면 겹치는 기간의 현재 실적을 이 배치로
            대체하고, 이전 배치는 보존한다.
          </p>
          <ul>
            {detail.overlap.currentImportIds.map((current) => (
              <li key={current}>{current}</li>
            ))}
          </ul>
          <label>
            <input
              type="checkbox"
              checked={replace}
              onChange={(event) => setReplace(event.target.checked)}
            />{' '}
            현재 실적을 이 배치로 대체한다
          </label>
        </>
      ) : null}
      {item.errorCount > 0 ? (
        <p>
          오류가 있는 행이 있어 전체 확정을 할 수 없다. 정상 행만 확정하거나 파일을 고쳐 다시
          올린다.
        </p>
      ) : null}
      {open ? (
        <div className={actualsStyles.row}>
          <button
            type="button"
            disabled={action.pending || !ready || !detail.confirmable.complete}
            onClick={() => confirm('complete')}
          >
            전체 확정
          </button>
          {item.errorCount > 0 ? (
            <button
              type="button"
              disabled={action.pending || !ready || !detail.confirmable.partial}
              onClick={() => confirm('partial')}
            >
              정상 행만 확정
            </button>
          ) : null}
          <label className={actualsStyles.field} htmlFor={`${id}-reason`}>
            반려 사유
            <input
              id={`${id}-reason`}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button type="button" disabled={action.pending} onClick={reject}>
            반려
          </button>
        </div>
      ) : null}
      {action.failure === null ? null : <p role="alert">{action.failure}</p>}
      <PlatformTable label="배치 행">
        <thead>
          <tr>
            <th scope="col">행</th>
            <th scope="col">기간</th>
            <th scope="col">외부 프로젝트·workspace</th>
            <th scope="col">구성 요소</th>
            <th scope="col">금액·수량</th>
            <th scope="col">문제</th>
          </tr>
        </thead>
        <tbody>
          {detail.records.map((record) => (
            <tr key={record.rowNumber}>
              <th scope="row">{record.rowNumber}</th>
              <td>{rangeText(record.periodStart, record.periodEnd)}</td>
              <td>{record.externalProjectId ?? record.workspaceId ?? '-'}</td>
              <td>
                {record.component === null
                  ? '-'
                  : (ACTUAL_COMPONENT_LABELS[record.component as ActualComponent] ??
                    record.component)}
              </td>
              <td>
                {record.amount !== null
                  ? `${record.currency ?? ''} ${record.amount}`
                  : record.quantity !== null
                    ? `${record.quantity} ${record.unit ?? ''}`
                    : '-'}
              </td>
              <td>
                {record.issues.length === 0
                  ? '없음'
                  : record.issues.map(({ code }) => ISSUE_LABELS[code] ?? code).join(', ')}
              </td>
            </tr>
          ))}
        </tbody>
      </PlatformTable>
      {detail.nextCursor === null ? null : (
        <p>처음 100행만 표시한다. 전체 행은 파일에서 확인한다.</p>
      )}
    </SideDrawer>
  )
}

function Mappings(
  props: OrganizationBillingProps & { readonly projectName: (id: string) => string },
) {
  const [choices, setChoices] = useState<Record<string, { projectId: string; validFrom: string }>>(
    {},
  )
  const action = useAction()
  const key = (item: BillingMappingListDto['unmapped'][number]) =>
    [item.provider, item.externalAccountId, item.dimensionType, item.dimensionId].join('|')
  const map = (item: BillingMappingListDto['unmapped'][number]) => {
    const choice = choices[key(item)]
    if (choice === undefined || choice.projectId === '' || !DATE.test(choice.validFrom))
      return action.setFailure('프로젝트와 적용 시작일(YYYY-MM-DD)을 입력한다.')
    void action.run(() =>
      props.onMap({
        expectedMappingVersion: props.mappings.version,
        provider: item.provider,
        externalAccountId: item.externalAccountId,
        dimensionType: item.dimensionType,
        dimensionId: item.dimensionId,
        projectId: choice.projectId,
        validFrom: choice.validFrom,
      }),
    )
  }
  const choose = (itemKey: string, field: 'projectId' | 'validFrom', value: string) =>
    setChoices((current) => ({
      ...current,
      [itemKey]: { projectId: '', validFrom: '', ...current[itemKey], [field]: value },
    }))

  return (
    <>
      <h3>프로젝트 매핑</h3>
      <p>
        외부 프로젝트·workspace ID를 서비스 프로젝트와 정확히 연결한다. 이름이 비슷해도 자동으로
        연결하지 않고, 매핑하지 않은 비용은 미배분으로 남는다.
      </p>
      <PlatformTable label="미배분 외부 차원">
        <thead>
          <tr>
            <th scope="col">외부 ID</th>
            <th scope="col">공급업체·계정</th>
            <th scope="col">종류</th>
            <th scope="col">현재 실적</th>
            <th scope="col">프로젝트</th>
            <th scope="col">적용 시작일</th>
            <th scope="col">작업</th>
          </tr>
        </thead>
        <tbody>
          {props.mappings.unmapped.length === 0 ? (
            <tr>
              <td colSpan={7}>미배분 외부 차원이 없다.</td>
            </tr>
          ) : (
            props.mappings.unmapped.map((item) => {
              const itemKey = key(item)
              return (
                <tr key={itemKey}>
                  <th scope="row">{item.dimensionId}</th>
                  <td>{`${providerText(item.provider)} · ${item.externalAccountId}`}</td>
                  <td>{item.dimensionType === 'project' ? '외부 프로젝트' : 'workspace'}</td>
                  <td>
                    {item.costs
                      .map(
                        ({ costKind, currency, amount }) =>
                          `${ACTUAL_COST_KIND_LABELS[costKind]} ${currency} ${amount}`,
                      )
                      .join(', ')}
                  </td>
                  <td>
                    <select
                      aria-label={`${item.dimensionId} 프로젝트`}
                      value={choices[itemKey]?.projectId ?? ''}
                      onChange={(event) => choose(itemKey, 'projectId', event.target.value)}
                    >
                      <option value="">선택</option>
                      {props.projects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      aria-label={`${item.dimensionId} 적용 시작일`}
                      placeholder="YYYY-MM-DD"
                      value={choices[itemKey]?.validFrom ?? ''}
                      onChange={(event) => choose(itemKey, 'validFrom', event.target.value)}
                    />
                  </td>
                  <td>
                    <button type="button" disabled={action.pending} onClick={() => map(item)}>
                      매핑
                    </button>
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </PlatformTable>
      {action.failure === null ? null : <p role="alert">{action.failure}</p>}
      <PlatformTable label="프로젝트 매핑">
        <thead>
          <tr>
            <th scope="col">외부 ID</th>
            <th scope="col">공급업체·계정</th>
            <th scope="col">프로젝트</th>
            <th scope="col">적용 기간</th>
            <th scope="col">개정</th>
          </tr>
        </thead>
        <tbody>
          {props.mappings.items.length === 0 ? (
            <tr>
              <td colSpan={5}>매핑이 없다.</td>
            </tr>
          ) : (
            props.mappings.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">{item.dimensionId}</th>
                <td>{`${providerText(item.provider)} · ${item.externalAccountId}`}</td>
                <td>{props.projectName(item.projectId)}</td>
                <td>
                  {item.validUntil === null
                    ? `${item.validFrom}부터`
                    : rangeText(item.validFrom, item.validUntil)}
                </td>
                <td>{item.version}</td>
              </tr>
            ))
          )}
        </tbody>
      </PlatformTable>
    </>
  )
}
