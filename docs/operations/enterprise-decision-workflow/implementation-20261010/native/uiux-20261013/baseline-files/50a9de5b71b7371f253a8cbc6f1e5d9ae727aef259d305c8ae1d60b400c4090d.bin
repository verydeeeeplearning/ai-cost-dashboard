'use client'

import Link from 'next/link'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { ReportDto } from '@/application/dtos/report'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import type { ExportedFile } from '@/application/ports/result-exporter'
import { COPY } from '@/presentation/copy'
import { periodRangeLabel, periodSpanLabel } from '@/presentation/view-models/format'
import {
  reportBrief,
  reportEvidence,
  type ReportEvidenceTarget,
} from '@/presentation/view-models/report-view'
import { settle, type ScreenResult } from '@/presentation/view-models/screen-result'
import { downloadFile } from './download-file'
import { EvidenceDrawer } from './evidence-drawer'
import { evidenceSubjectNames } from '@/presentation/view-models/evidence-subject-names'
import { ReportBrief } from './report-brief'
import styles from './report-screen.module.css'
import { REPORT_SECTIONS, ReportView } from './report-view'
import { CalculationFailure } from './scenario-gate'

/** 보고서 화면이 사용하는 유스케이스다. 보고서 읽기 모델과 JSON 결과 문서를 만든다. */
export interface ReportServices {
  readonly buildReport: (input: ScenarioInput) => Promise<Result<ReportDto>>
  readonly exportJson: (input: ScenarioInput) => Promise<Result<ExportedFile>>
}

interface ReportScreenProps {
  readonly scenario: ScenarioInput
  readonly services: ReportServices
  /** 인쇄 창을 연다. 없으면 브라우저의 인쇄 창을 연다. */
  readonly print?: () => void
  readonly download?: (file: ExportedFile) => void
  readonly onStartWithDefault?: () => void
  /** full은 전체 보고서, brief는 임원 요약 1쪽이다. 기본값은 full이다. */
  readonly variant?: 'full' | 'brief'
  /** 다른 문서의 주소다. 전체 보고서에서는 임원 요약, 임원 요약에서는 전체 보고서의 주소다. */
  readonly alternateHref?: string
}

/** 시나리오 하나로 만든 보고서다. 유스케이스가 예외를 던지면 UNEXPECTED_ERROR 실패로 기록한다. */
interface Built {
  readonly scenario: ScenarioInput
  readonly result: ScreenResult<ReportDto>
}

/**
 * 비용 검토 보고서 화면이다. 현재 시나리오로 보고서를 만들어 표시하고, 보고서 작업 영역에서 인쇄, JSON 내보내기,
 * 절 목차를 제공한다. 넓은 화면에서는 보고서 오른쪽에, 좁은 화면에서는 보고서 위에 보고서 작업 영역을 둔다.
 */
export function ReportScreen({
  scenario,
  services,
  print = openPrintDialog,
  download = downloadFile,
  onStartWithDefault,
  variant = 'full',
  alternateHref,
}: ReportScreenProps) {
  const [built, setBuilt] = useState<Built>()
  const [evidenceTarget, setEvidenceTarget] = useState<ReportEvidenceTarget>()
  const closeEvidence = useCallback(() => setEvidenceTarget(undefined), [])

  useEffect(() => {
    let cancelled = false
    void settle(services.buildReport(scenario)).then((result) => {
      if (!cancelled) {
        setBuilt({ scenario, result })
      }
    })
    return () => {
      cancelled = true
    }
  }, [scenario, services])

  const copy = COPY.reportPage
  // 시나리오가 바뀌면 새 보고서를 만들 때까지 이전 보고서를 표시하지 않는다. 이전 계산 실행 ID와 금액을 새 시나리오의
  // 결과로 읽지 않게 하기 위해서다.
  if (built === undefined || built.scenario !== scenario) {
    return <p role="status">{copy.loading}</p>
  }
  const { result } = built
  if (!result.ok) {
    return (
      <CalculationFailure
        text={copy.failed(result.error.code, result.error.message)}
        error={result.error}
        {...(onStartWithDefault === undefined ? {} : { onStartWithDefault })}
      />
    )
  }
  const report = result.value
  if (variant === 'brief') {
    return (
      <div className={styles.screen}>
        <div className={styles.layout}>
          <BriefActions print={print} fullHref={alternateHref} />
          <div className={styles.document}>
            <ReportBrief brief={reportBrief(report)} />
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className={styles.screen}>
      <div className={styles.layout}>
        {/* 작업 영역을 보고서보다 먼저 두어, 키보드 사용자가 긴 보고서를 지나지 않고 인쇄와 내보내기에 도달한다. */}
        <ReportActions
          scenario={scenario}
          services={services}
          print={print}
          download={download}
          briefHref={alternateHref}
        />
        <div className={styles.document}>
          <ReportView report={report} onShowEvidence={setEvidenceTarget} />
        </div>
      </div>
      {evidenceTarget === undefined ? null : (
        <EvidenceDrawer
          {...reportEvidence(report, evidenceTarget, evidenceLabels(report))}
          record={report.record}
          names={evidenceSubjectNames(report.overview)}
          onClose={closeEvidence}
        />
      )}
    </div>
  )
}

/** 근거 보기의 기간, 대안, 업무 이름과 기간 범위 표기다. */
function evidenceLabels({ overview }: ReportDto) {
  return {
    period: (periodId: string) =>
      overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId,
    option: (optionId: string) =>
      overview.options.find((item) => item.optionId === optionId)?.name ?? optionId,
    workload: (workloadId: string) =>
      overview.workloads.find((item) => item.workloadId === workloadId)?.name ?? workloadId,
    range: periodRangeLabel(overview.periods),
    span: periodSpanLabel(overview.periods),
  }
}

function openPrintDialog() {
  window.print()
}

interface ReportActionsProps {
  readonly scenario: ScenarioInput
  readonly services: ReportServices
  readonly print: () => void
  readonly download: (file: ExportedFile) => void
  readonly briefHref: string | undefined
}

/** 임원 요약의 작업 영역이다. 인쇄와 전체 보고서 링크로 구성한다. 인쇄할 때는 표시하지 않는다. */
function BriefActions({
  print,
  fullHref,
}: {
  readonly print: () => void
  readonly fullHref: string | undefined
}) {
  const copy = COPY.reportPage.brief
  const titleId = useId()
  return (
    <aside aria-labelledby={titleId} className={styles.actions}>
      <p id={titleId} className={styles.title}>
        {copy.actions}
      </p>
      <div className={styles.buttons}>
        <button type="button" className={styles.primary} onClick={print}>
          {copy.print}
        </button>
        {fullHref === undefined ? null : (
          <Link className={styles.secondary} href={fullHref}>
            {copy.fullReport}
          </Link>
        )}
      </div>
      <ul className={styles.hints}>
        <li>{copy.printHint}</li>
      </ul>
    </aside>
  )
}

interface Notice {
  readonly text: string
  readonly id: number
}

/** 보고서 작업 영역이다. 인쇄, JSON 내보내기, 작업 결과 알림, 절 목차로 구성한다. 인쇄할 때는 표시하지 않는다. */
function ReportActions({ scenario, services, print, download, briefHref }: ReportActionsProps) {
  const copy = COPY.reportPage
  const titleId = useId()
  const [exporting, setExporting] = useState(false)
  // 상태 갱신이 반영되기 전에 버튼을 다시 눌러도 파일을 두 번 만들지 않도록, 진행 여부를 즉시 기록한다.
  const exportingRef = useRef(false)
  const cooldown = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(cooldown.current), [])
  const [notice, setNotice] = useState<Notice>()
  const noticeCount = useRef(0)

  const setMessage = (text: string) => {
    noticeCount.current += 1
    setNotice({ text, id: noticeCount.current })
  }

  const exportJson = async () => {
    if (exportingRef.current) {
      return
    }
    exportingRef.current = true
    setExporting(true)
    setMessage(copy.exporting)
    let downloaded = false
    try {
      const result = await services.exportJson(scenario)
      if (result.ok) {
        download(result.value)
        downloaded = true
        setMessage(copy.exported(result.value.fileName))
      } else {
        setMessage(copy.exportFailed(result.error.code))
      }
    } catch {
      setMessage(copy.exportUnexpected)
    } finally {
      const finish = () => {
        exportingRef.current = false
        setExporting(false)
      }
      if (downloaded) cooldown.current = setTimeout(finish, 1000)
      else finish()
    }
  }

  return (
    <aside aria-labelledby={titleId} className={styles.actions}>
      <p id={titleId} className={styles.title}>
        {copy.actions}
      </p>
      <div className={styles.buttons}>
        <button type="button" className={styles.primary} onClick={print}>
          {copy.print}
        </button>
        {/* 진행 중에는 disabled 대신 aria-disabled를 사용한다. 버튼의 초점을 유지해 키보드 사용자가 위치를 잃지 않는다. */}
        <button
          type="button"
          className={styles.secondary}
          aria-disabled={exporting}
          onClick={() => void exportJson()}
        >
          {copy.exportJson}
        </button>
        {briefHref === undefined ? null : (
          <Link className={styles.secondary} href={briefHref}>
            {copy.brief.open}
          </Link>
        )}
      </div>
      <p role="status" className={styles.status}>
        {/* 번호를 key로 사용해 같은 문구도 새 요소로 추가하므로, 화면 낭독기가 다시 읽는다. */}
        {notice === undefined ? null : <span key={notice.id}>{notice.text}</span>}
      </p>
      <ul className={styles.hints}>
        <li>{copy.printHint}</li>
        <li>{copy.exportHint}</li>
      </ul>
      <nav aria-label={copy.contents} className={styles.contents}>
        <ol>
          {REPORT_SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.label}</a>
            </li>
          ))}
        </ol>
      </nav>
    </aside>
  )
}
