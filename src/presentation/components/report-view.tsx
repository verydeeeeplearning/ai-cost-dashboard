import { useId, type ReactNode } from 'react'
import type { ReportDto } from '@/application/dtos/report'
import type { ResultModelPerformanceDto } from '@/application/dtos/result-document'
import { COPY } from '@/presentation/copy'
import { periodSpanLabel } from '@/presentation/view-models/format'
import {
  hardwareReportEntries,
  type HardwareReportEntry,
} from '@/presentation/view-models/hardware-report'
import {
  reportAssumptionRows,
  reportBasis,
  reportConclusions,
  reportKpis,
  reportPeriodRows,
  reportWorkloadRows,
  type ReportEvidenceTarget,
  type ReportItem,
  type ReportStatement,
} from '@/presentation/view-models/report-view'
import { statementContextOf } from '@/presentation/view-models/statement-text'
import { tippingPointText } from '@/presentation/view-models/tipping-text'
import { ComparabilityChecklist } from './comparability-checklist'
import { EvidenceButton } from './evidence-button'
import styles from './report-view.module.css'
import { ScrollRegion } from './scroll-region'
import { DecisionPolicyEvidence } from './decision-policy-evidence'

const SECTIONS = COPY.reportPage.sections

/**
 * 보고서의 절이다. 결론과 핵심 지표를 먼저 두고, 계산 기준과 확인 사항은 끝에 둔다. 보고서 작업 영역의 목차가 절 제목의
 * ID로 연결한다.
 */
export const REPORT_SECTIONS = [
  { id: 'report-decisions', label: SECTIONS.decisions },
  { id: 'report-kpis', label: SECTIONS.kpis },
  { id: 'report-periods', label: SECTIONS.periods },
  { id: 'report-workloads', label: SECTIONS.workloads },
  { id: 'report-conditions', label: SECTIONS.conditions },
  { id: 'report-assumptions', label: SECTIONS.assumptions },
  { id: 'report-comparability', label: SECTIONS.comparability },
  { id: 'report-basis', label: SECTIONS.basis },
  { id: 'report-issues', label: SECTIONS.issues },
] as const

type SectionId = (typeof REPORT_SECTIONS)[number]['id']

/** 금액의 근거 보기를 연다. 지정하지 않으면 보고서에 조작 요소를 두지 않는다. */
type ShowEvidence = ((target: ReportEvidenceTarget) => void) | undefined

interface ReportViewProps {
  readonly report: ReportDto
  /** 지정하면 화면에서 금액 옆에 근거 보기 버튼을 둔다. 버튼은 인쇄하지 않는다. */
  readonly onShowEvidence?: ShowEvidence
}

/**
 * 인쇄용 보고서 문서다. 결론, 핵심 지표, 기간별 비용, 업무별 선택, 결론이 달라지는 조건, 가정, 비교 조건, 계산 기준,
 * 확인 사항을 차례로 보여준다. 결론은 요약 화면과 같은 배포 방식 선택 1개이고, 나머지 질문은 관련 결론 목록에 둔다.
 * 핵심 지표는 요약 화면과 같이 줄여 표기하고, 기간별·업무별 표와 가정 표는 전체 금액으로 표기한다. 화면에서는 금액 옆에 근거 보기 버튼을 둘 수 있으며, 인쇄물에는 조작 요소를 인쇄하지 않는다.
 */
export function ReportView({ report, onShowEvidence }: ReportViewProps) {
  const titleId = useId()
  const copy = COPY.reportPage
  const { overview, summary, record } = report
  const { optionName } = statementContextOf(summary, overview)
  const periodLabel = (periodId: string) =>
    overview.periods.find((period) => period.periodId === periodId)?.label ?? periodId
  const conclusions = reportConclusions(report)
  const mixStatement = summary.statements.find(
    ({ questionType }) => questionType === 'deployment_mix',
  )
  const tipping =
    summary.tippingPoint === undefined
      ? undefined
      : tippingPointText(summary.tippingPoint, optionName, periodLabel)
  const hardware = hardwareReportEntries(report.hardware ?? [], {
    workloadName: (workloadId) =>
      overview.workloads.find((workload) => workload.workloadId === workloadId)?.name ?? workloadId,
    periodLabel,
  })
  return (
    <article aria-labelledby={titleId} className={styles.sheet} data-print-document="report">
      <header className={styles.header}>
        {summary.exampleOrganization ? (
          <span className={styles.example}>{COPY.exampleNotice.badge}</span>
        ) : null}
        <h1 id={titleId} className={styles.title}>
          {copy.title}
        </h1>
        <p className={styles.subtitle}>
          {copy.subtitle(overview.workloadSet.name, periodSpanLabel(overview.periods))}
        </p>
        {/* 계산 기준 절은 보고서 끝에 있으므로, 인쇄한 첫 쪽에서도 계산을 식별할 수 있도록 실행 기록을 표시한다. */}
        <p className={styles.meta}>
          {copy.record(
            record.runId,
            record.priceAsOf,
            record.verification === 'verified' ? COPY.record.verified : COPY.record.unverified,
          )}
        </p>
      </header>

      <ReportSection id="report-decisions">
        <div className={styles.decisions}>
          {conclusions.primary === undefined ? null : <Decision statement={conclusions.primary} />}
          {conclusions.related.length === 0 ? null : (
            <ul aria-label={copy.relatedList} className={styles.related}>
              {conclusions.related.map((item) => (
                <li key={item.questionType}>{item.text}</li>
              ))}
            </ul>
          )}
        </div>
      </ReportSection>

      <ReportSection id="report-kpis">
        <ItemList
          items={reportKpis(report)}
          className={styles.kpis}
          onShowEvidence={onShowEvidence}
        />
      </ReportSection>

      <ReportSection id="report-periods">
        {onShowEvidence === undefined ? null : (
          <p className={styles.tools}>
            <EvidenceButton
              label={COPY.totalsEvidence.periodsButton()}
              onClick={() => onShowEvidence('selected')}
            />
          </p>
        )}
        <PeriodTable report={report} />
      </ReportSection>

      <ReportSection id="report-workloads">
        <WorkloadTable report={report} onShowEvidence={onShowEvidence} />
        <DecisionPolicyEvidence
          evidence={report.decisionEvidence}
          workloadName={(id) => overview.workloads.find((row) => row.workloadId === id)?.name ?? id}
          optionName={optionName}
          periodLabel={periodLabel}
        />
      </ReportSection>

      <ReportSection id="report-conditions">
        {tipping === undefined ? (
          hasHardwareTipping(hardware) ? null : (
            <p className={styles.text}>{COPY.tipping.noOption}</p>
          )
        ) : (
          <>
            <p className={styles.emphasis}>{tipping.headline}</p>
            {tipping.details.map((detail) => (
              <p key={detail} className={styles.text}>
                {detail}
              </p>
            ))}
          </>
        )}
        <HardwareTippingList entries={hardware} />
      </ReportSection>

      <ReportSection id="report-assumptions">
        <AssumptionTable report={report} />
      </ReportSection>

      <ReportSection id="report-comparability">
        {mixStatement === undefined ? null : (
          <ComparabilityChecklist
            comparability={summary.comparability}
            statement={mixStatement}
            workloadsWithoutQualityCondition={summary.workloadsWithoutQualityCondition}
            workloads={overview.workloads}
            options={overview.options}
            record={summary.record}
          />
        )}
      </ReportSection>

      <ReportSection id="report-basis">
        <ItemList items={reportBasis(report)} className={styles.basis} onShowEvidence={undefined} />
        <HardwareSources entries={hardware} />
        <PerformanceSources rows={report.decisionEvidence?.modelPerformance} />
      </ReportSection>

      <ReportSection id="report-issues">
        {overview.knownIssues.length === 0 ? (
          <p className={styles.text}>{copy.issues.empty}</p>
        ) : (
          <ul className={styles.issues}>
            {overview.knownIssues.map((issue) => (
              <li key={issue.id} className={styles.issue}>
                <strong>{issue.title}</strong>
                <span>{issue.detail}</span>
                {issue.refs.length === 0 ? null : (
                  <span className={styles.source}>{copy.issues.refs(issue.refs.join(', '))}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </ReportSection>

      <footer className={styles.footer}>
        <p className={styles.source}>{copy.source(overview.sourceNote)}</p>
      </footer>
    </article>
  )
}

/** 저장한 성능 근거만 표시한다. 과거에 없는 지표를 최신 자료로 보충하지 않는다. */
export function PerformanceSources({
  rows,
}: {
  readonly rows: readonly ResultModelPerformanceDto[] | undefined
}) {
  return (
    <div className={styles.hardware}>
      <h3 className={styles.subheading}>채택한 모델 성능 근거</h3>
      {rows === undefined ? (
        <p>당시 성능 근거 미보존</p>
      ) : rows.length === 0 ? (
        <p>채택한 성능 근거가 없다.</p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={`${row.modelId}:${row.snapshotId}`}>
              <p>
                <strong>{row.sourceModel}</strong> ·{' '}
                {row.scope.kind === 'public' ? '공개 자료' : '조직 내부 자료'}
              </p>
              <p>
                {row.scores
                  .map(
                    (score) =>
                      `${row.metrics.find((metric) => metric.id === score.metric)?.name ?? score.metric}: ${score.value}${score.low === null ? '' : ` (${score.low}~${score.high})`}`,
                  )
                  .join(' · ')}
              </p>
              <p>
                {row.source.citation} · {row.source.license} · 조회 {row.source.retrievedAt}
              </p>
              <p className={styles.source}>
                고정 스냅숏 {row.snapshotId} · 모델 개정 {row.modelRevisionId}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 하드웨어 대안 중 전환 조건을 계산한 대안이 있으면, true다. */
export function hasHardwareTipping(entries: readonly HardwareReportEntry[]): boolean {
  return entries.some(({ tipping }) => tipping !== undefined)
}

/**
 * 하드웨어 대안의 측정 자료와 출처다. 인쇄용 보고서, 저장 보고서, 공개 링크가 같은 항목으로 표시한다. 하드웨어 대안이
 * 없으면, 표시하지 않는다.
 */
export function HardwareSources({ entries }: { readonly entries: readonly HardwareReportEntry[] }) {
  return entries.map((entry) => <HardwareSource key={entry.optionId} entry={entry} />)
}

function HardwareSource({ entry }: { readonly entry: HardwareReportEntry }) {
  const headingId = useId()
  return (
    <div role="group" aria-labelledby={headingId} className={styles.hardware}>
      <h3 id={headingId} className={styles.subheading}>
        {entry.title}
      </h3>
      <ItemList items={entry.items} className={styles.basis} onShowEvidence={undefined} />
    </div>
  )
}

/** 하드웨어 대안별 전환 조건이다. 요약 화면의 카드와 같은 문장을 사용한다. 전환 조건이 없으면, 표시하지 않는다. */
export function HardwareTippingList({
  entries,
}: {
  readonly entries: readonly HardwareReportEntry[]
}) {
  const headingId = useId()
  const items = entries.flatMap(({ optionId, tipping }) =>
    tipping === undefined ? [] : [{ optionId, tipping }],
  )
  if (items.length === 0) {
    return null
  }
  return (
    <div className={styles.hardware}>
      <h3 id={headingId} className={styles.subheading}>
        {COPY.tipping.hardware.title}
      </h3>
      <ul aria-labelledby={headingId} className={styles.hardwareTipping}>
        {items.map(({ optionId, tipping }) => (
          <li key={optionId}>
            <p className={styles.text}>
              <strong>{tipping.name}</strong> <span className={styles.note}>{tipping.status}</span>
            </p>
            {tipping.details.map((detail) => (
              <p key={detail} className={styles.text}>
                {detail}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** 보고서의 절이다. 절 제목의 ID는 목차 링크의 대상이다. */
export function ReportSection({
  id,
  children,
}: {
  readonly id: SectionId
  readonly children: ReactNode
}) {
  const label = REPORT_SECTIONS.find((section) => section.id === id)?.label ?? id
  return (
    <section aria-labelledby={id} className={styles.section}>
      <h2 id={id} className={styles.heading}>
        {label}
      </h2>
      {children}
    </section>
  )
}

export function ItemList({
  items,
  className,
  onShowEvidence,
}: {
  readonly items: readonly ReportItem[]
  readonly className: string | undefined
  readonly onShowEvidence: ShowEvidence
}) {
  return (
    <dl className={className}>
      {items.map((item) => (
        <div
          key={item.label}
          className={styles.item}
          data-wide={item.wide === true ? 'true' : undefined}
        >
          <dt>{item.label}</dt>
          <dd>
            {item.value}
            {onShowEvidence === undefined || item.evidence === undefined ? null : (
              <EvidenceButton
                label={item.evidence.label}
                className={styles.evidence}
                onClick={() => {
                  if (item.evidence !== undefined) {
                    onShowEvidence(item.evidence.target)
                  }
                }}
              />
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * 결정 질문 하나의 결론이다. 결론 문장은 요약 화면과 같은 규칙 템플릿으로 만든다. 세 질문의 결론은 같은 선택 조합을
 * 사용하므로 업무별 선택은 질문마다 반복하지 않고 업무별 선택 표에만 표시한다.
 */
export function Decision({ statement }: { readonly statement: ReportStatement }) {
  const headingId = useId()
  const { text } = statement
  const reasonsLabel =
    statement.status === 'comparison_only'
      ? COPY.summaryPage.reasonsList
      : COPY.summaryPage.conditionalReasonsList
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className={styles.decision}
      data-status={statement.status}
    >
      <div className={styles.decisionHead}>
        <h3 id={headingId} className={styles.question}>
          {statement.question}
        </h3>
        <span className={styles.status}>{text.status}</span>
      </div>
      <p className={styles.headline}>{text.headline}</p>
      <LabeledList
        label={COPY.summaryPage.conditionsList}
        items={text.conditions}
        className={styles.conditions}
      />
      <LabeledList label={reasonsLabel} items={text.reasons} className={styles.list} />
    </div>
  )
}

/** 이름을 글자로 표시한 목록이다. 조건과 사유를 인쇄물에서도 구분할 수 있다. 항목이 없으면 표시하지 않는다. */
function LabeledList({
  label,
  items,
  className,
}: {
  readonly label: string
  readonly items: readonly string[]
  readonly className: string | undefined
}) {
  const labelId = useId()
  if (items.length === 0) {
    return null
  }
  return (
    <div className={styles.labeled}>
      <p id={labelId} className={styles.listLabel}>
        {label}
      </p>
      <ul aria-labelledby={labelId} className={className}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

function PeriodTable({ report }: { readonly report: ReportDto }) {
  const copy = COPY.reportPage.periodsTable
  const rows = reportPeriodRows(report)
  const withBudget = rows.some((row) => row.budget !== undefined)
  return (
    <ScrollRegion label={COPY.scrollRegion.table(SECTIONS.periods)} className={styles.scroll}>
      <table className={styles.table} data-dense={withBudget ? 'true' : undefined}>
        <caption className={styles.srOnly}>{SECTIONS.periods}</caption>
        <thead>
          <tr>
            <th scope="col">{copy.period}</th>
            <th scope="col" className={styles.number}>
              {copy.selected}
            </th>
            <th scope="col" className={styles.number}>
              {copy.cumulative}
            </th>
            <th scope="col" className={styles.number}>
              {copy.baseline}
            </th>
            <th scope="col" className={styles.number}>
              {copy.perUser}
            </th>
            <th scope="col" className={styles.number}>
              {copy.perRequest}
            </th>
            {withBudget ? (
              <>
                <th scope="col" className={styles.number}>
                  {copy.budget}
                </th>
                <th scope="col" className={styles.number}>
                  {copy.variance}
                </th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.periodId}>
              <th scope="row">{row.label}</th>
              <NumberCell text={row.total} />
              <NumberCell text={row.cumulative} />
              <NumberCell text={row.baseline} />
              <NumberCell text={row.perUser} />
              <NumberCell text={row.perRequest} />
              {withBudget ? (
                <>
                  <NumberCell text={row.budget ?? ''} />
                  <NumberCell text={row.variance ?? ''} />
                </>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  )
}

function WorkloadTable({
  report,
  onShowEvidence,
}: {
  readonly report: ReportDto
  readonly onShowEvidence: ShowEvidence
}) {
  const copy = COPY.reportPage.workloadsTable
  const labelId = useId()
  return (
    <ScrollRegion label={COPY.scrollRegion.table(SECTIONS.workloads)} className={styles.scroll}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>{SECTIONS.workloads}</caption>
        <thead>
          <tr>
            <th scope="col">{copy.workload}</th>
            <th scope="col">{copy.option}</th>
            <th scope="col">{copy.baselineOption}</th>
            {report.overview.periods.map((period) => (
              <th key={period.periodId} scope="col" className={styles.number}>
                {period.label}
              </th>
            ))}
            <th scope="col" className={styles.number}>
              {copy.cumulative}
            </th>
          </tr>
        </thead>
        <tbody>
          {reportWorkloadRows(report).map((row) => (
            <tr key={row.workloadId}>
              <th scope="row" aria-labelledby={`${labelId}-${row.workloadId}`}>
                <span id={`${labelId}-${row.workloadId}`}>{row.name}</span>
                {onShowEvidence === undefined ? null : (
                  <EvidenceButton
                    label={row.evidenceLabel}
                    className={styles.evidence}
                    onClick={() => onShowEvidence({ workloadId: row.workloadId })}
                  />
                )}
              </th>
              <td>{row.option}</td>
              <td>{row.baselineOption}</td>
              {row.periods.map((cost, index) => (
                <NumberCell key={report.overview.periods[index]?.periodId ?? index} text={cost} />
              ))}
              <NumberCell text={row.cumulative} />
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  )
}

/** 가정 표의 열 수다. 가정, 낮음 값, 기준 가정, 높음 값, 변화 폭, 결론이다. */
const ASSUMPTION_COLUMNS = 6

function AssumptionTable({ report }: { readonly report: ReportDto }) {
  const copy = COPY.reportPage.assumptionsTable
  const rows = reportAssumptionRows(report)
  if (rows.length === 0) {
    return <p className={styles.text}>{copy.empty}</p>
  }
  return (
    <>
      <p className={styles.note}>{copy.formula}</p>
      <ScrollRegion label={COPY.scrollRegion.table(SECTIONS.assumptions)} className={styles.scroll}>
        <table className={styles.table}>
          <caption className={styles.srOnly}>{SECTIONS.assumptions}</caption>
          <thead>
            <tr>
              <th scope="col">{copy.assumption}</th>
              <th scope="col" className={styles.number}>
                {copy.low}
              </th>
              <th scope="col" className={styles.number}>
                {copy.base}
              </th>
              <th scope="col" className={styles.number}>
                {copy.high}
              </th>
              <th scope="col" className={styles.number}>
                {copy.swing}
              </th>
              <th scope="col">{COPY.assumptions.decisionColumn}</th>
            </tr>
          </thead>
          {/* 가정마다 금액 행 다음에 설명 행을 두어 설명이 표 전체 폭을 사용하고, 두 행을 같은 쪽에 인쇄한다. */}
          {rows.map((row) => (
            <tbody key={row.assumptionId} className={styles.group}>
              <tr>
                <th scope="row">{row.label}</th>
                <NumberCell text={row.low} />
                <NumberCell text={row.base} />
                <NumberCell text={row.high} />
                <NumberCell text={row.swing} />
                <td>{row.decision}</td>
              </tr>
              <tr className={styles.noteRow}>
                <td colSpan={ASSUMPTION_COLUMNS}>
                  {row.note}
                  {row.sourceRef === undefined ? null : (
                    <span className={styles.cellNote}>{copy.source(row.sourceRef)}</span>
                  )}
                </td>
              </tr>
            </tbody>
          ))}
        </table>
      </ScrollRegion>
    </>
  )
}

/**
 * 금액과 비율을 표시하는 표 칸이다. 부호와 통화 기호 사이에서 줄을 바꾸면 음수를 양수로 읽을 수 있으므로, 부호가 있는
 * 값은 한 줄로 표시한다. 금액의 숫자 부분은 원래 줄을 바꾸지 않으므로, 칸의 최소 폭은 부호의 폭만큼만 늘어난다.
 */
function NumberCell({ text }: { readonly text: string }) {
  return (
    <td className={styles.number}>
      {/^[-+]/.test(text) ? <span className={styles.signed}>{text}</span> : text}
    </td>
  )
}
