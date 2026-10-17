'use client'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import type { ResultCostDto, ResultDocumentDto } from '@/application/dtos/result-document'
import type { StoredReportDto } from '@/application/platform/dtos/calculations'
import {
  storedReportView,
  storedStatements,
  storedCostOf,
  storedCostText,
  storedReportBrief,
} from '@/presentation/view-models/stored-report-view'
import { COPY } from '@/presentation/copy'
import { assumptionDecisionOf } from '@/presentation/view-models/assumption-decision'
import { formatLocalDateTime, formatTokens } from '@/presentation/view-models/format'
import { hardwareReportEntries } from '@/presentation/view-models/hardware-report'
import { CostValueCell } from '../cost-value-cell'
import {
  Decision,
  HardwareSources,
  HardwareTippingList,
  hasHardwareTipping,
  ItemList,
  ReportSection,
  PerformanceSources,
} from '../report-view'
import { PlatformTable } from './platform-table'
import reportStyles from '../report-view.module.css'
import styles from './platform-projects.module.css'
import { DecisionPolicyEvidence } from '../decision-policy-evidence'
import { ReportBrief } from '../report-brief'

export function StoredReport({
  report,
  approval,
  onPrint = () => window.print(),
}: {
  readonly report: StoredReportDto
  readonly approval?: ReactNode
  readonly onPrint?: () => void
}) {
  const [full, setFull] = useState(false)
  const [notice, setNotice] = useState<string>()
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link
          href={`/projects/${report.project.id}/scenarios/${report.scenario.id}?revision=${report.revision.id}`}
        >
          {report.project.name} · {report.scenario.name} · 개정 {report.revision.number}
        </Link>
      </header>
      <p>
        저장한 실행의 결과다. 개정 {report.revision.number} · 실행 {report.run.id} · 엔진{' '}
        {report.run.engineVersion}. 새 입력 검토는 별도로 연다.
      </p>
      <div className={styles.report}>
        {full ? (
          <StoredReportDocument document={report.resultDocument} record={report.run} />
        ) : (
          <ReportBrief brief={storedReportBrief(report.resultDocument)} />
        )}
        <aside className={`${styles.panel} ${styles.reportTools}`} aria-label="보고서 작업">
          <h2>보고서 작업</h2>
          <button type="button" onClick={() => setFull((value) => !value)}>
            {full ? '임원 요약 보기' : '전체 보고서 보기'}
          </button>
          <button type="button" onClick={onPrint}>
            인쇄
          </button>
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard
                .writeText(`${window.location.origin}/calculations/${report.run.id}/report`)
                .then(
                  () =>
                    setNotice('내부 검토 링크를 복사했다. 접근 권한이 있는 사용자에게 전달한다.'),
                  () => setNotice('링크를 복사하지 못했다. 다시 시도한다.'),
                )
            }
          >
            내부 검토 링크 복사
          </button>
          {notice === undefined ? null : <p role="status">{notice}</p>}
          {approval}
          <Link href={`/api/calculations/${report.run.id}/export?format=json`}>JSON 내려받기</Link>
          <Link href={`/api/calculations/${report.run.id}/export?format=csv`}>CSV 내려받기</Link>
          <Link href={`/?rev=${report.revision.id}`}>대시보드에서 열기</Link>
          {full ? null : (
            <p>저장한 결과로 만든 보고서다. 대시보드에서 연 입력은 별도로 검토한다.</p>
          )}
          <p>
            {report.project.name} · {report.scenario.name} · 개정 {report.revision.number}
          </p>
        </aside>
      </div>
    </div>
  )
}
function StoredCost({ cost }: { readonly cost: ResultCostDto }) {
  return cost.status === 'calculated' ? (
    <span>{storedCostText(cost)}</span>
  ) : (
    <CostValueCell cost={storedCostOf(cost)} />
  )
}
const COMPARISON_ISSUES: Readonly<Record<string, string>> = {
  DEMAND_BASIS: '업무 수요 기준이 다르다.',
  PRICING_CONDITION: '단가 조건이 다르다.',
  COST_BOUNDARY: '비용 포함 범위가 다르다.',
}

/** 보호 보고서와 공개 링크는 같은 저장 문서를 같은 금액 구성 요소로 표시한다. */
export function StoredReportDocument({
  document,
  record,
  heading = 'h1',
  publicView = false,
}: {
  readonly document: ResultDocumentDto
  readonly record: {
    readonly calculationKey: string | null
    readonly engineVersion: string
    readonly createdAt: string
    readonly resultHash: string | null
  }
  readonly heading?: 'h1' | 'h2'
  readonly publicView?: boolean
}) {
  const view = storedReportView(document),
    statements = storedStatements(document),
    tipping = document.tippingPoint,
    hardware = hardwareReportEntries(document.hardware ?? [], {
      workloadName: (id) => document.workloads.find((item) => item.workloadId === id)?.name ?? id,
      periodLabel: (id) => document.periods.find((item) => item.periodId === id)?.label ?? id,
    })
  const Heading = heading
  return (
    <article
      className={reportStyles.sheet}
      data-print-document="report"
      aria-label="저장한 계산 보고서"
    >
      <header className={reportStyles.header}>
        <Heading className={reportStyles.title}>저장한 계산 보고서</Heading>
        <p className={reportStyles.subtitle}>
          {document.workloadSet.name} · {document.periods.map((period) => period.label).join('~')}
        </p>
        <p className={reportStyles.meta}>
          계산 실행 {record.calculationKey} · 가격 기준 {document.record.priceAsOf} · 엔진{' '}
          {record.engineVersion} · {formatLocalDateTime(record.createdAt)} · 결과 해시{' '}
          {record.resultHash?.slice(0, 12) ?? '없음'}
        </p>
        <p className={reportStyles.note}>
          {publicView
            ? '저장한 결과로 만든 보고서다. 다시 계산하려면, 입력을 내 프로젝트나 브라우저에 복사한다.'
            : '저장한 결과로 만든 보고서다. 계산 근거는 대시보드에서 같은 개정본을 다시 계산해 확인한다.'}
        </p>
      </header>
      <ReportSection id="report-decisions">
        <div className={reportStyles.decisions}>
          {statements.map((statement) => (
            <Decision key={statement.questionType} statement={statement} />
          ))}
        </div>
      </ReportSection>
      <ReportSection id="report-kpis">
        <ItemList items={view.kpis} className={reportStyles.kpis} onShowEvidence={undefined} />
        {document.budget ? (
          <p>입력 예산 대비 차이: {storedCostText(document.budget.variance)}</p>
        ) : null}
      </ReportSection>
      <ReportSection id="report-periods">
        <PlatformTable label="기간별 비용">
          <thead>
            <tr>
              <th scope="col">기간</th>
              <th scope="col">선택 조합</th>
              <th scope="col">누적 비용</th>
              <th scope="col">기준안</th>
            </tr>
          </thead>
          <tbody>
            {document.selected.periods.map((period) => (
              <tr key={period.periodId}>
                <th scope="row">
                  {document.periods.find((item) => item.periodId === period.periodId)?.label ??
                    period.periodId}
                </th>
                <td>
                  <StoredCost cost={period.total} />
                </td>
                <td>
                  <StoredCost cost={period.cumulative} />
                </td>
                <td>
                  {document.baseline.periods.find((item) => item.periodId === period.periodId)
                    ?.total ? (
                    <StoredCost
                      cost={
                        document.baseline.periods.find((item) => item.periodId === period.periodId)!
                          .total
                      }
                    />
                  ) : (
                    '없음'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </PlatformTable>
      </ReportSection>
      <ReportSection id="report-workloads">
        <PlatformTable label="업무별 선택">
          <thead>
            <tr>
              <th scope="col">업무</th>
              <th scope="col">선택 대안</th>
              <th scope="col">기준안 대안</th>
              <th scope="col">누적 비용</th>
            </tr>
          </thead>
          <tbody>
            {document.workloads.map((workload) => (
              <tr key={workload.workloadId}>
                <th scope="row">{workload.name}</th>
                <td>{workload.optionName}</td>
                <td>{workload.baselineOptionName}</td>
                <td>
                  <StoredCost cost={workload.cumulative} />
                </td>
              </tr>
            ))}
          </tbody>
        </PlatformTable>
        <DecisionPolicyEvidence
          evidence={document.version === 2 ? document.decisionEvidence : undefined}
          workloadName={(id) => document.workloads.find((row) => row.workloadId === id)?.name ?? id}
          optionName={(id) =>
            [...document.selected.options, ...document.baseline.options].find(
              (row) => row.optionId === id,
            )?.name ?? id
          }
          periodLabel={(id) => document.periods.find((row) => row.periodId === id)?.label ?? id}
        />
      </ReportSection>
      <ReportSection id="report-conditions">
        {tipping === null ? (
          hasHardwareTipping(hardware) ? null : (
            <p>저장한 전환 기준이 없다.</p>
          )
        ) : (
          <>
            <p>
              기준 처리량: GPU당 월 {formatTokens(tipping.throughput.tokensPerGpuPerMonth)} · 월
              수요 {formatTokens(tipping.monthlyTokens)}
            </p>
            {tipping.result.status === 'found' && tipping.result.tokensPerGpuPerMonth !== null ? (
              <p>
                자체 운영 전환 기준: GPU당 월 {formatTokens(tipping.result.tokensPerGpuPerMonth)}
              </p>
            ) : (
              <p>
                {tipping.result.status === 'unknown'
                  ? '미산정 비용이 있어 전환 기준을 확인할 수 없다.'
                  : '입력한 범위에서 전환 기준을 찾지 못했다.'}
              </p>
            )}
            <p>월 운영 비용: {storedCostText(tipping.operatingCostPerMonth)}</p>
          </>
        )}
        <HardwareTippingList entries={hardware} />
      </ReportSection>
      <ReportSection id="report-assumptions">
        {document.assumptions.length === 0 ? (
          <p>저장한 가정이 없다.</p>
        ) : (
          <PlatformTable label="확인이 필요한 가정">
            <thead>
              <tr>
                {[
                  '가정',
                  '낮은 값의 비용',
                  '기준값의 비용',
                  '높은 값의 비용',
                  '변화 폭',
                  COPY.assumptions.decisionColumn,
                ].map((label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {document.assumptions.map((assumption) => (
                <tr key={assumption.assumptionId}>
                  <th scope="row">
                    {assumption.label}
                    <p>{assumption.note}</p>
                  </th>
                  <td>
                    <StoredCost cost={assumption.low.total} />
                  </td>
                  <td>
                    <StoredCost cost={assumption.base.total} />
                  </td>
                  <td>
                    <StoredCost cost={assumption.high.total} />
                  </td>
                  <td>
                    <StoredCost cost={assumption.swing} />
                  </td>
                  <td>{COPY.assumptions.decisions[assumptionDecisionOf(assumption)]}</td>
                </tr>
              ))}
            </tbody>
          </PlatformTable>
        )}
      </ReportSection>
      <ReportSection id="report-comparability">
        <p>
          {document.comparison.comparable
            ? '✓ 비용 비교 조건이 같다.'
            : '× 비용 비교 조건이 다르다.'}
        </p>
        {document.comparison.issues.length ? (
          <ul>
            {document.comparison.issues.map((issue, index) => (
              <li key={index}>
                {COMPARISON_ISSUES[issue.code] ?? '비교 조건을 확인해야 한다.'}
                {issue.optionId
                  ? ` (${document.workloads.find((workload) => workload.optionId === issue.optionId)?.optionName ?? issue.optionId})`
                  : ''}
              </li>
            ))}
          </ul>
        ) : null}
      </ReportSection>
      <ReportSection id="report-basis">
        <ItemList items={view.basis} className={reportStyles.basis} onShowEvidence={undefined} />
        <HardwareSources entries={hardware} />
        <PerformanceSources
          rows={document.version === 2 ? document.decisionEvidence.modelPerformance : undefined}
        />
      </ReportSection>
      <ReportSection id="report-issues">
        {document.knownIssues.length === 0 ? (
          <p>저장한 확인 사항이 없다.</p>
        ) : (
          <ul>
            {document.knownIssues.map((issue) => (
              <li key={issue.id}>
                <strong>{issue.title}</strong>
                <p>{issue.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </ReportSection>
    </article>
  )
}
