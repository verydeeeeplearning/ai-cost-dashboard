'use client'

import {
  READINESS_FIELDS,
  type HardwareOptionDto,
  type OptionOverviewDto,
  type ReadinessDto,
  type ReadinessField,
} from '@/application/dtos/scenario-overview'
import {
  BOUNDARY_STATUS_LABELS,
  COMPONENT_LABELS,
  COPY,
  DATA_ENVIRONMENT_LABELS,
  HOSTING_LABELS,
  PRICING_CONDITION_LABELS,
  SEAT_BILLING_LABELS,
} from '@/presentation/copy'
import { formatMoneyFull, formatSpeed, groupDigits } from '@/presentation/view-models/format'
import { gpuPriceSourceText } from '@/presentation/view-models/gpu-price-source'
import styles from './option-conditions-drawer.module.css'
import { SideDrawer } from './side-drawer'

interface OptionConditionsDrawerProps {
  readonly option: OptionOverviewDto
  readonly onClose: () => void
  /** 하드웨어 대안의 업무별 곡선에 표시할 업무 이름이다. 없으면, 업무 ID를 표시한다. */
  readonly workloadName?: (workloadId: string) => string
}

/** 비용 포함 범위를 표시하는 순서다. 산정 요소, 가격 포함 요소, 미포함 요소 순서로 나열한다. */
const BOUNDARY_ORDER = ['calculated', 'bundled', 'excluded'] as const

/** 좌석형 대안이 결제 방식별 단가를 표시하는 순서다. */
const SEAT_BILLING_ORDER = ['monthly', 'annual'] as const

/**
 * 대안의 운영 준비 조건이다. 필요 인력, 도입 기간, 약정 기간, 최대 응답 속도를 원본 위치와 함께 표시하고, 값이
 * 없는 항목은 미확인으로 표시한다. 비교에 필요한 모델 목록, 처리 환경, 비용 포함 범위도 함께 보여준다. 좌석형
 * 대안은 결제 방식별 좌석당 월 단가와 최소 좌석 수를 함께 보여준다. 하드웨어 대안은 공통 최대 응답 속도 대신
 * 하드웨어, 호스팅, 가격과 출처, 측정 출처, 업무별 측정 곡선을 보여준다.
 */
export function OptionConditionsDrawer({
  option,
  onClose,
  workloadName = (workloadId) => workloadId,
}: OptionConditionsDrawerProps) {
  const copy = COPY.readiness
  return (
    <SideDrawer title={copy.title(option.name)} onClose={onClose}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>{copy.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{copy.itemColumn}</th>
            <th scope="col">{copy.valueColumn}</th>
            <th scope="col">{copy.sourceColumn}</th>
          </tr>
        </thead>
        <tbody>
          {READINESS_FIELDS.map((field) => (
            <ConditionRow
              key={field}
              label={copy.fields[field]}
              item={option.readiness[field]}
              format={(value) => readinessValue(field, value)}
              notes={field === 'commitmentMonths' ? commitmentNote(option) : []}
            />
          ))}
          {option.hardwareOption === undefined ? (
            <ConditionRow
              label={copy.responseSpeed}
              item={option.responseSpeed}
              format={(value) => copy.speedValue(formatSpeed(value))}
              unknownNotes={SPEED_UNKNOWN_NOTES[option.kind]}
            />
          ) : (
            <HardwareRows
              option={option}
              hardware={option.hardwareOption}
              workloadName={workloadName}
            />
          )}
          {option.subscription === undefined ? null : (
            <SeatRows subscription={option.subscription} />
          )}
          <tr>
            <th scope="row">{copy.model}</th>
            <td colSpan={2}>{option.model}</td>
          </tr>
          <tr>
            <th scope="row">{copy.environment}</th>
            <td colSpan={2}>
              {DATA_ENVIRONMENT_LABELS[option.dataEnvironment] ?? option.dataEnvironment}
            </td>
          </tr>
          <tr>
            <th scope="row">{copy.boundary}</th>
            <td colSpan={2}>
              <ul className={styles.boundary}>
                {boundaryGroups(option).map((group) => (
                  <li key={group}>{group}</li>
                ))}
                {option.kind === 'seat' ? <li>{copy.usageLimitExcluded}</li> : null}
              </ul>
            </td>
          </tr>
        </tbody>
      </table>
      <p className={styles.note}>{copy.note}</p>
    </SideDrawer>
  )
}

/** 최대 응답 속도가 없을 때 대안 종류별로 표시하는 사유다. API 대안은 기준정보의 설명을 표시한다. */
const SPEED_UNKNOWN_NOTES: Readonly<Record<OptionOverviewDto['kind'], readonly string[]>> = {
  api: [],
  gpu: [COPY.readiness.noCurve],
  seat: [COPY.readiness.noSeatSpeed],
}

interface ConditionRowProps {
  readonly label: string
  readonly item: ReadinessDto
  readonly format: (value: string) => string
  /** 값이 있을 때 원본 위치와 설명 다음에 표시하는 설명이다. */
  readonly notes?: readonly string[]
  /** 값이 없을 때 원본 위치와 설명 다음에 표시하는 설명이다. */
  readonly unknownNotes?: readonly string[]
}

/** 조건 한 행이다. 값이 있으면 원본 위치를, 값이 없으면 미확인과 관련 자료의 위치를 표시한다. */
function ConditionRow({ label, item, format, notes = [], unknownNotes = [] }: ConditionRowProps) {
  const copy = COPY.readiness
  const known = item.status === 'known'
  const details = [
    ...(item.sourceRef === undefined
      ? []
      : [known ? item.sourceRef : copy.related(item.sourceRef)]),
    ...(item.note === undefined ? [] : [item.note]),
    ...(known ? notes : unknownNotes),
  ]
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className={known ? styles.value : styles.unknown}>
        {known ? format(item.value) : copy.unknown}
      </td>
      <td className={styles.source}>
        {details.map((detail) => (
          <span key={detail} className={styles.detail}>
            {detail}
          </span>
        ))}
      </td>
    </tr>
  )
}

function readinessValue(field: ReadinessField, value: string): string {
  if (field === 'commitmentMonths' && Number(value) === 0) {
    return COPY.readiness.noCommitment
  }
  return COPY.readiness.values[field](groupDigits(value))
}

/**
 * 임대 대안의 약정 기간은 시나리오의 단가 조건으로, 좌석형 대안의 약정 기간은 단가 조건으로 정한 결제 방식으로
 * 정하므로 그 조건을 함께 표시한다.
 */
function commitmentNote(option: OptionOverviewDto): string[] {
  const subscription = option.subscription
  if (subscription !== undefined) {
    const { billing, pricingCondition } = subscription
    return [
      COPY.readiness.byBilling(
        PRICING_CONDITION_LABELS[pricingCondition] ?? pricingCondition,
        SEAT_BILLING_LABELS[billing] ?? billing,
      ),
    ]
  }
  const condition = option.pricingCondition
  return condition === undefined || condition === 'purchase'
    ? []
    : [COPY.readiness.byPricing(PRICING_CONDITION_LABELS[condition] ?? condition)]
}

/** https 주소이면, 링크로 표시할 주소다. 다른 형식은 문구로만 표시한다. */
function httpsUrl(url: string | undefined): string | undefined {
  return url !== undefined && /^https:\/\/\S+$/.test(url) ? url : undefined
}

/**
 * 하드웨어 대안의 하드웨어, 가격, 측정 출처와 업무별 측정 곡선이다. 업무마다 계산에 사용한 운영점과 운영점의 출처(비교
 * 화면의 운영점 또는 업무의 응답 속도 목표), 곡선의 측정 범위, 근사 여부, 곡선 출처와 측정 실행 기록을 표시한다.
 */
/**
 * 값 여러 개를 줄마다 표시한다. 하드웨어 대안의 값은 길어서, 1줄로 표시하면, 값 열이 넓어지고, 원본 위치와 설명 열이
 * 좁아지므로, 값마다 줄을 나누고, 좁은 창에서는 값 안에서도 줄을 바꾼다. 빈 값은 표시하지 않는다.
 */
function ValueLines({ lines }: { readonly lines: readonly string[] }) {
  return (
    <ul className={styles.lines}>
      {lines
        .filter((line) => line !== '')
        .map((line) => (
          <li key={line}>{line}</li>
        ))}
    </ul>
  )
}

function HardwareRows({
  option,
  hardware,
  workloadName,
}: {
  readonly option: OptionOverviewDto
  readonly hardware: HardwareOptionDto
  readonly workloadName: (workloadId: string) => string
}) {
  const copy = COPY.readiness
  const { price, snapshot } = hardware
  const priceUrl = httpsUrl(price.sourceRef)
  return (
    <>
      <tr>
        <th scope="row">{copy.hardware}</th>
        <td className={styles.wrappingValue}>
          <ValueLines
            lines={[
              option.hardware ?? hardware.hardwareId,
              option.hosting === undefined
                ? ''
                : (HOSTING_LABELS[option.hosting] ?? option.hosting),
              copy.rentalUnit(groupDigits(hardware.gpusPerUnit)),
            ]}
          />
        </td>
        <td className={styles.source}>
          <span className={styles.detail}>
            {copy.hardwareDetail(option.model, hardware.precision.toUpperCase())}
          </span>
        </td>
      </tr>
      <tr>
        <th scope="row">{copy.gpuPrice}</th>
        <td className={styles.wrappingValue}>
          <ValueLines
            lines={[
              copy.gpuPriceValue(formatMoneyFull(price.hourlyPerGpu)),
              PRICING_CONDITION_LABELS[price.pricingCondition] ?? price.pricingCondition,
            ]}
          />
        </td>
        <td className={styles.source}>
          <span className={styles.detail}>
            {gpuPriceSourceText({
              source: price.source,
              ...(price.asOf === undefined ? {} : { asOf: price.asOf }),
            })}
          </span>
          {price.sourceRef === undefined ? null : (
            <span className={styles.detail}>
              {priceUrl === undefined ? (
                price.sourceRef
              ) : (
                <a href={priceUrl} target="_blank" rel="noreferrer noopener">
                  {priceUrl}
                </a>
              )}
            </span>
          )}
        </td>
      </tr>
      <tr>
        <th scope="row">{copy.measurement}</th>
        <td className={styles.wrappingValue}>{snapshot.name}</td>
        <td className={styles.source}>
          <span className={styles.detail}>
            {copy.snapshotDetail(snapshot.snapshotId, snapshot.retrievedAt)}
          </span>
        </td>
      </tr>
      {hardware.workloads.map((curve) => {
        const runUrl = httpsUrl(curve.runUrl)
        return (
          <tr key={curve.workloadId}>
            <th scope="row">{copy.workloadCurve(workloadName(curve.workloadId))}</th>
            <td className={styles.wrappingValue}>
              <ValueLines
                lines={[
                  copy.operatingPoint(
                    formatSpeed(curve.operatingPoint),
                    copy.operatingPointSources[curve.operatingPointSource],
                  ),
                  copy.measuredRange(formatSpeed(curve.range.min), formatSpeed(curve.range.max)),
                ]}
              />
            </td>
            <td className={styles.source}>
              {curve.approximated ? (
                <span className={styles.detail}>
                  {copy.approximated(
                    groupDigits(String(curve.measuredLength.isl)),
                    groupDigits(String(curve.measuredLength.osl)),
                  )}
                </span>
              ) : null}
              <span className={styles.detail}>{curve.sourceRef}</span>
              {runUrl === undefined ? null : (
                <span className={styles.detail}>
                  <a href={runUrl} target="_blank" rel="noreferrer noopener">
                    {copy.runLink}
                  </a>
                </span>
              )}
            </td>
          </tr>
        )
      })}
    </>
  )
}

type Subscription = NonNullable<OptionOverviewDto['subscription']>

/**
 * 좌석형 대안의 결제 방식별 좌석당 월 단가와 최소 좌석 수다. 단가가 없는 결제 방식은 미확인으로 표시하고, 단가
 * 조건으로 정한 결제 방식에는 적용 표시를 붙인다.
 */
function SeatRows({ subscription }: { readonly subscription: Subscription }) {
  const copy = COPY.readiness
  const prices = SEAT_BILLING_ORDER.map((billing) => {
    const price = subscription.prices.find((item) => item.billing === billing)
    const label = SEAT_BILLING_LABELS[billing] ?? billing
    const value = price === undefined ? copy.unknown : formatMoneyFull(price.pricePerSeatPerMonth)
    const applied = billing === subscription.billing ? copy.applied : ''
    return { billing, text: `${copy.seatPriceItem(label, value)}${applied}`, price }
  })
  const details = prices.flatMap(({ price }) => [
    ...(price?.sourceRef === undefined ? [] : [price.sourceRef]),
    ...(price?.note === undefined ? [] : [price.note]),
  ])
  const { minimumSeats } = subscription
  const minimumDetails =
    minimumSeats === undefined
      ? []
      : [
          ...(minimumSeats.sourceRef === undefined ? [] : [minimumSeats.sourceRef]),
          ...(minimumSeats.note === undefined ? [] : [minimumSeats.note]),
        ]
  return (
    <>
      <tr>
        <th scope="row">{copy.seatPrice}</th>
        <td className={styles.value}>
          <ul className={styles.lines}>
            {prices.map(({ billing, text }) => (
              <li key={billing}>{text}</li>
            ))}
          </ul>
        </td>
        <td className={styles.source}>
          {[...new Set(details)].map((detail) => (
            <span key={detail} className={styles.detail}>
              {detail}
            </span>
          ))}
        </td>
      </tr>
      <tr>
        <th scope="row">{copy.minimumSeats}</th>
        <td className={minimumSeats === undefined ? styles.unknown : styles.value}>
          {minimumSeats === undefined
            ? copy.noMinimumSeats
            : copy.minimumSeatsValue(groupDigits(minimumSeats.value))}
        </td>
        <td className={styles.source}>
          {minimumDetails.map((detail) => (
            <span key={detail} className={styles.detail}>
              {detail}
            </span>
          ))}
        </td>
      </tr>
    </>
  )
}

function boundaryGroups(option: OptionOverviewDto): string[] {
  return BOUNDARY_ORDER.flatMap((status) => {
    const components = Object.entries(option.boundary)
      .filter(([, value]) => value === status)
      .map(([component]) => COMPONENT_LABELS[component] ?? component)
    return components.length === 0
      ? []
      : [
          COPY.readiness.boundaryGroup(
            BOUNDARY_STATUS_LABELS[status] ?? status,
            components.join(', '),
          ),
        ]
  })
}
