'use client'

import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import {
  MODEL_WEIGHTS,
  SUPPLY_CHANNELS,
  type CatalogModelDto,
  type ModelCatalogDto,
  type ModelCatalogQuery,
  type ModelProfileDto,
  type ModelWeights,
  type SupplyChannel,
  type UnlinkedNameDto,
} from '@/application/dtos/model-catalog'
import { QUALITY_TIERS, type QualityTier } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import {
  agreementText,
  channelLabel,
  channelPriceRows,
  metricLabel,
  tokenPriceText,
  priceRecordCount,
  displayTokenPrice,
  latestObservedPriceDate,
} from '@/presentation/view-models/catalog-view'
import { tierLabel } from '@/presentation/view-models/format'
import { settle, type ScreenErrorDto } from '@/presentation/view-models/screen-result'
import styles from './catalog-screen.module.css'
import { ScrollRegion } from './scroll-region'
import { VendorPriceTable, type VendorPriceChoice } from './vendor-price-table'
import {
  CATALOG_SORTS,
  visibleModels,
  type CatalogSort,
} from '@/presentation/view-models/catalog-list'

const copy = COPY.catalogPage

/** 모델 목록 화면이 사용하는 유스케이스다. */
export interface CatalogServices {
  readonly listModelCatalog: (query: ModelCatalogQuery) => Promise<Result<ModelCatalogDto>>
}

interface CatalogScreenProps {
  readonly services: CatalogServices
  /** 모델 목록의 릴리스다. 없으면 기본 릴리스의 모델 목록을 표시한다. */
  readonly releaseId: string | undefined
  /** 전환 지점 화면의 주소다. 현재 시나리오를 유지한다. */
  readonly crossoverHref: string
  /** 현재 시나리오의 공급업체 가격 선택이다(2D 7-5). 없으면 비교표에서 계산 가격을 선택할 수 없다. */
  readonly vendorChoice?: VendorPriceChoice
}

type Filters = Pick<ModelCatalogQuery, 'qualityTier' | 'channel' | 'weights'>

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly catalog: ModelCatalogDto }
  | { readonly status: 'error'; readonly error: ScreenErrorDto }

/**
 * 모델·가격 목록 화면이다. 필터를 바꿀 때마다 유스케이스로 목록을 다시 조회하고, 늦게 도착한 이전 조회 결과는 버린다.
 * 넓은 화면에서는 모델 표 오른쪽에 고른 모델의 상세를 고정해 표시한다.
 */
export function CatalogScreen({
  services,
  releaseId,
  crossoverHref,
  vendorChoice,
}: CatalogScreenProps) {
  const [filters, setFilters] = useState<Filters>({})
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<CatalogSort>('catalog')
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [selectedId, setSelectedId] = useState<string>()
  // 모델을 고른 횟수다. 이미 고른 모델을 다시 골라도 상세로 초점을 옮기도록 고른 모델 대신 횟수로 효과를 실행한다.
  const [reveal, setReveal] = useState(0)
  const detailRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const tableRef = useRef<HTMLTableElement>(null)
  const emptyRef = useRef<HTMLParagraphElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const retried = useRef(false)

  useEffect(() => {
    let current = true
    const query: ModelCatalogQuery = {
      ...(releaseId === undefined ? {} : { releaseId }),
      ...filters,
    }
    // 유스케이스가 예외를 던져도 불러오는 중 상태에 남지 않도록 실패 결과로 바꾼다.
    void settle(services.listModelCatalog(query)).then((result) => {
      if (current) {
        setState(
          result.ok
            ? { status: 'ready', catalog: result.value }
            : { status: 'error', error: result.error },
        )
      }
    })
    return () => {
      current = false
    }
  }, [services, releaseId, filters, attempt])

  const catalog = state.status === 'ready' ? state.catalog : undefined
  const models = catalog === undefined ? [] : visibleModels(catalog.models, search, sort)
  const shown = models.find(({ id }) => id === selectedId) ?? models[0]

  // 고른 모델의 상세가 화면 밖에 있으면(좁은 화면에서 표 아래에 있을 때) 상세 제목으로 초점을 옮긴다.
  useEffect(() => {
    if (reveal === 0) {
      return
    }
    detailRef.current?.scrollTo?.({ top: 0 })
    const heading = headingRef.current
    if (heading !== null && !inViewport(heading)) {
      heading.focus()
    }
  }, [reveal])

  // 다시 불러오기 버튼은 오류 영역과 함께 사라지므로, 결과가 오면 다시 표시한 목록이나 새 버튼으로 초점을 옮긴다.
  useEffect(() => {
    if (!retried.current || state.status === 'loading') {
      return
    }
    retried.current = false
    const target =
      state.status === 'ready' ? (tableRef.current ?? emptyRef.current) : retryRef.current
    target?.focus()
  }, [state])

  const select = (id: string) => {
    setSelectedId(id)
    setReveal((count) => count + 1)
  }
  const changeFilter = <K extends keyof Filters>(key: K, value: Filters[K] | undefined) => {
    // 다시 불러오는 중에 필터를 바꾸면 사용자가 다른 조작을 시작한 것이므로, 결과가 와도 초점을 표로 옮기지 않는다.
    retried.current = false
    // 조건을 풀면 항목을 지우고, 고르면 바꾼다. 빈 항목(undefined)을 남기지 않아야 조건이 없는 조회와 같다.
    setFilters((current) => {
      const rest = Object.fromEntries(
        Object.entries(current).filter(([name]) => name !== key),
      ) as Filters
      return value === undefined ? rest : { ...rest, [key]: value }
    })
  }
  const retry = () => {
    retried.current = true
    setState({ status: 'loading' })
    setAttempt((count) => count + 1)
  }

  return (
    <div className={styles.screen}>
      <div className={styles.toolbar} aria-label={copy.filters} role="group">
        <FilterGroup
          label={copy.tierFilter}
          values={QUALITY_TIERS}
          value={filters.qualityTier}
          labelOf={tierLabel}
          onChange={(value: QualityTier | undefined) => changeFilter('qualityTier', value)}
        />
        <FilterGroup
          label={copy.channelFilter}
          values={SUPPLY_CHANNELS}
          value={filters.channel}
          labelOf={channelLabel}
          onChange={(value: SupplyChannel | undefined) => changeFilter('channel', value)}
        />
        <FilterGroup
          label={copy.weightsFilter}
          values={MODEL_WEIGHTS}
          value={filters.weights}
          labelOf={(weights: ModelWeights) => copy.weights[weights]}
          onChange={(value: ModelWeights | undefined) => changeFilter('weights', value)}
        />
        <label className={styles.search}>
          {copy.search}
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className={styles.search}>
          {copy.sort.label}
          <select value={sort} onChange={(event) => setSort(event.target.value as CatalogSort)}>
            {CATALOG_SORTS.map((value) => (
              <option key={value} value={value}>
                {copy.sort[value]}
              </option>
            ))}
          </select>
        </label>
        <p role="status" className={styles.count}>
          {catalog === undefined
            ? state.status === 'loading'
              ? copy.loading
              : ''
            : countText(catalog, models)}
        </p>
      </div>
      {state.status === 'error' ? (
        <div role="alert" className={styles.failure}>
          <p>
            {state.error.code === 'REFERENCE_DATA_UNAVAILABLE'
              ? copy.unavailable
              : copy.failed(state.error.code, state.error.message)}
          </p>
          <button ref={retryRef} type="button" className={styles.retry} onClick={retry}>
            {copy.retry}
          </button>
        </div>
      ) : null}
      {catalog === undefined ? null : (
        <div className={styles.results}>
          <PriceAsOf catalog={catalog} />
          <div className={styles.board}>
            <section className={styles.card}>
              {models.length === 0 ? (
                <p ref={emptyRef} tabIndex={-1} className={styles.empty}>
                  {copy.empty}
                </p>
              ) : (
                <ModelTable
                  models={models}
                  shownId={shown?.id}
                  onSelect={select}
                  tableRef={tableRef}
                  modern={catalog.schemaVersion !== undefined}
                />
              )}
            </section>
            {shown === undefined ? null : (
              <ModelDetail
                key={shown.id}
                model={shown}
                crossoverHref={crossoverHref}
                panelRef={detailRef}
                headingRef={headingRef}
                vendorChoice={vendorChoice}
              />
            )}
          </div>
          <UnlinkedNames names={catalog.unlinkedNames} />
          <p className={styles.sourceNote}>{catalog.sourceNote}</p>
        </div>
      )}
    </div>
  )
}

/** 목록의 가격 기준 릴리스, 검증 상태, 수집 가격의 최근 확인일이다. 필터와 관계없이 전체 모델을 기준으로 한다. */
function PriceAsOf({ catalog }: { readonly catalog: ModelCatalogDto }) {
  const observedDate = latestObservedPriceDate(catalog.models)
  const { release } = catalog
  return (
    <section aria-label={copy.asOf.label} className={styles.asOf}>
      <dl>
        <div>
          <dt>{copy.asOf.priceBasis}</dt>
          <dd>{copy.asOf.priceBasisValue(release.title, release.priceAsOf)}</dd>
        </div>
        <div>
          <dt>{copy.asOf.verification}</dt>
          <dd>{COPY.record[release.verification]}</dd>
        </div>
        <div>
          <dt>{copy.asOf.observed}</dt>
          <dd>
            {observedDate === undefined
              ? copy.asOf.noObserved
              : copy.asOf.observedDate(observedDate)}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function countText(catalog: ModelCatalogDto, models: readonly CatalogModelDto[]): string {
  const inconsistent = models.filter(
    ({ priceAgreement }) => priceAgreement === 'inconsistent',
  ).length
  const count = copy.count(models.length, catalog.totalModels)
  return inconsistent === 0 ? count : `${count} · ${copy.inconsistentCount(inconsistent)}`
}

function inViewport(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect()
  return rect.top >= 0 && rect.bottom <= window.innerHeight
}

interface FilterGroupProps<T extends string> {
  readonly label: string
  readonly values: readonly T[]
  readonly value: T | undefined
  readonly labelOf: (value: T) => string
  readonly onChange: (value: T | undefined) => void
}

/** 필터 하나의 선택지다. '전체'를 고르면 조건을 뺀다. */
function FilterGroup<T extends string>({
  label,
  values,
  value,
  labelOf,
  onChange,
}: FilterGroupProps<T>) {
  const labelId = useId()
  const choices: readonly { readonly key: string; readonly value: T | undefined }[] = [
    { key: 'all', value: undefined },
    ...values.map((item) => ({ key: item, value: item })),
  ]
  return (
    <div role="group" aria-labelledby={labelId} className={styles.filter}>
      <span id={labelId} className={styles.filterLabel}>
        {label}
      </span>
      <span className={styles.segmented}>
        {choices.map((choice) => (
          <button
            key={choice.key}
            type="button"
            className={styles.segment}
            aria-pressed={choice.value === value}
            onClick={() => onChange(choice.value)}
          >
            {choice.value === undefined ? copy.all : labelOf(choice.value)}
          </button>
        ))}
      </span>
    </div>
  )
}

interface ModelTableProps {
  readonly models: readonly CatalogModelDto[]
  readonly shownId: string | undefined
  readonly onSelect: (id: string) => void
  /** 다시 불러온 뒤 초점을 옮길 표다. 표는 초점 순서에 넣지 않고 코드로만 초점을 받는다. */
  readonly tableRef: RefObject<HTMLTableElement | null>
  readonly modern: boolean
}

function ModelTable({ models, shownId, onSelect, tableRef, modern }: ModelTableProps) {
  return (
    <ScrollRegion label={COPY.scrollRegion.table(copy.table.caption)} className={styles.tableWrap}>
      <table ref={tableRef} tabIndex={-1} className={styles.table}>
        <caption className={styles.caption}>{copy.table.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{copy.table.model}</th>
            <th scope="col">{copy.table.tier}</th>
            <th scope="col" className={styles.number}>
              {copy.table.input}
            </th>
            <th scope="col" className={styles.number}>
              {copy.table.output}
            </th>
            <th scope="col">{copy.table.channels}</th>
            <th scope="col">{copy.table.agreement}</th>
          </tr>
        </thead>
        <tbody>
          {models.map((model) => {
            const selected = model.id === shownId
            return (
              <tr key={model.id} data-selected={selected}>
                <th scope="row">
                  <button
                    type="button"
                    className={styles.modelButton}
                    aria-pressed={selected}
                    onClick={() => onSelect(model.id)}
                  >
                    {model.name}
                  </button>
                  <span className={styles.sub}>
                    {copy.table.companyLine(
                      model.company,
                      model.weights === null
                        ? copy.unconfirmedWeights
                        : copy.weights[model.weights],
                    )}
                  </span>
                </th>
                <td>{tierLabel(model.qualityTier)}</td>
                <td className={styles.number}>
                  {displayTokenPrice(model, 'inputPerMillion').text}
                  {displayTokenPrice(model, 'inputPerMillion').observed ? (
                    <small className={styles.sub}>수집 가격</small>
                  ) : null}
                </td>
                <td className={styles.number}>
                  {displayTokenPrice(model, 'outputPerMillion').text}
                  {displayTokenPrice(model, 'outputPerMillion').observed ? (
                    <small className={styles.sub}>수집 가격</small>
                  ) : null}
                </td>
                <td>
                  <span className={styles.chips}>
                    {model.channels.map((channel) => (
                      <span key={channel} className={styles.chip}>
                        {channelLabel(channel)}
                      </span>
                    ))}
                  </span>
                </td>
                <td
                  data-tone={model.priceAgreement === 'inconsistent' ? 'warn' : undefined}
                  className={styles.agreement}
                >
                  {agreementText(model)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className={styles.note}>{modern ? copy.table.currentNote : copy.table.note}</p>
    </ScrollRegion>
  )
}

interface ModelDetailProps {
  readonly model: CatalogModelDto
  readonly crossoverHref: string
  readonly panelRef: RefObject<HTMLElement | null>
  readonly headingRef: RefObject<HTMLHeadingElement | null>
  readonly vendorChoice: VendorPriceChoice | undefined
}

function ModelDetail({
  model,
  crossoverHref,
  panelRef,
  headingRef,
  vendorChoice,
}: ModelDetailProps) {
  const headingId = useId()
  const pricesId = useId()
  const metricsId = useId()
  const optionsId = useId()
  const rows = channelPriceRows(model)
  return (
    <section ref={panelRef} aria-labelledby={headingId} className={styles.detail}>
      <header className={styles.detailHead}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.detailTitle}>
          {model.name}
        </h2>
        <p className={styles.meta}>
          {copy.detail.meta(
            model.company,
            model.weights === null ? copy.unconfirmedWeights : copy.weights[model.weights],
            tierLabel(model.qualityTier),
          )}
        </p>
        {model.aliases.length === 0 ? null : (
          <p className={styles.meta}>
            {copy.detail.aliases(model.aliases.map(({ name }) => name).join(', '))}
          </p>
        )}
        <p className={styles.ref}>{copy.detail.source(model.sourceRef)}</p>
        {(model.externalIds?.length ?? 0) === 0 ? null : (
          <p className={styles.ref}>발행 대응의 외부 ID: {model.externalIds!.join(', ')}</p>
        )}
      </header>
      {model.useCase === undefined && model.capabilities === undefined ? null : (
        <dl className={styles.facts}>
          {model.useCase === undefined ? null : (
            <div>
              <dt>{copy.detail.useCase}</dt>
              <dd>{model.useCase}</dd>
            </div>
          )}
          {model.capabilities === undefined ? null : (
            <div>
              <dt>{copy.detail.capabilities}</dt>
              <dd>{model.capabilities}</dd>
            </div>
          )}
        </dl>
      )}
      <div className={styles.detailColumn}>
        <div className={styles.block}>
          <h3 id={pricesId} className={styles.blockTitle}>
            {copy.detail.pricesTitle}
          </h3>
          {model.priceSelectionRequired ? (
            <p role="note" className={styles.note}>
              {copy.detail.selectPrice}
            </p>
          ) : null}
          {model.priceAgreement === 'inconsistent' ? (
            <p role="note" className={styles.warning}>
              {model.priceSelectionRequired === undefined
                ? copy.detail.inconsistent(priceRecordCount(model))
                : copy.detail.calculationInconsistent(priceRecordCount(model))}
            </p>
          ) : null}
          {rows.length === 0 ? (
            <p className={styles.empty}>{copy.detail.noPrices}</p>
          ) : (
            <ScrollRegion
              label={COPY.scrollRegion.table(copy.detail.pricesTitle)}
              className={styles.tableWrap}
            >
              <table aria-labelledby={pricesId} className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{copy.detail.channelColumn}</th>
                    <th scope="col">{copy.detail.recordColumn}</th>
                    <th scope="col" className={styles.number}>
                      {copy.detail.priceColumn}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key}>
                      <td>{row.channel}</td>
                      <th scope="row" className={styles.record}>
                        <span>{row.record}</span>
                        {row.details.map((detail) => (
                          <span key={detail} className={styles.sub}>
                            {detail}
                          </span>
                        ))}
                      </th>
                      <td className={styles.price}>
                        <span>{row.price}</span>
                        <span className={styles.sub}>{row.unit}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
          )}
          <p className={styles.note}>
            {copy.detail.unitNote} <a href={crossoverHref}>{copy.detail.crossoverLink}</a>
            {copy.detail.unitNoteEnd}
          </p>
        </div>
        {model.vendorPrices === undefined ? null : (
          <VendorPriceTable
            comparison={model.vendorPrices}
            {...(vendorChoice === undefined
              ? {}
              : {
                  choice: {
                    ...vendorChoice,
                    onSelect: (selections) =>
                      vendorChoice.onModelSelect === undefined
                        ? vendorChoice.onSelect(selections)
                        : vendorChoice.onModelSelect(model.id, selections),
                    onClear: (ids) =>
                      vendorChoice.onModelClear === undefined
                        ? vendorChoice.onClear(ids)
                        : vendorChoice.onModelClear(model.id, ids),
                  },
                })}
          />
        )}
      </div>
      <div className={styles.detailColumn}>
        <div className={styles.block}>
          <h3 id={metricsId} className={styles.blockTitle}>
            {copy.detail.metricsTitle}
          </h3>
          {model.metrics.length === 0 ? (
            <p className={styles.empty}>{copy.detail.noMetrics}</p>
          ) : (
            <ScrollRegion
              label={COPY.scrollRegion.table(copy.detail.metricsTitle)}
              className={styles.tableWrap}
            >
              <table aria-labelledby={metricsId} className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{copy.detail.metricColumn}</th>
                    <th scope="col">{copy.detail.valueColumn}</th>
                    <th scope="col">{copy.detail.sourceColumn}</th>
                    <th scope="col">{copy.detail.measuredAtColumn}</th>
                  </tr>
                </thead>
                <tbody>
                  {model.metrics.map((metric, index) => (
                    <tr key={`${metric.kind}-${index}`}>
                      <th scope="row">{metricLabel(metric)}</th>
                      <td className={styles.value}>{metric.value}</td>
                      <td className={styles.ref}>{metric.sourceRef}</td>
                      <td>{metric.measuredAt ?? copy.detail.notRecorded}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
          )}
          <p className={styles.note}>{copy.detail.metricsNote}</p>
        </div>
        <div className={styles.block}>
          <h3 id={optionsId} className={styles.blockTitle}>
            {copy.detail.optionsTitle}
          </h3>
          {model.options.length === 0 ? (
            <p className={styles.empty}>{copy.detail.noOptions}</p>
          ) : (
            <ul aria-labelledby={optionsId} className={styles.options}>
              {model.options.map((option) => (
                <li key={option.id}>
                  {copy.detail.option(option.name, channelLabel(option.channel))}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={styles.block}>
          <h3 className={styles.blockTitle}>{copy.detail.profileTitle}</h3>
          {model.profiles.length === 0 ? (
            <p className={styles.empty}>{copy.detail.noProfile}</p>
          ) : (
            model.profiles.map((profile) => (
              <ProfileRecord key={profile.sourceRef} profile={profile} />
            ))
          )}
        </div>
      </div>
    </section>
  )
}

const PROFILE_FIELDS = Object.keys(copy.detail.profileFields) as readonly (keyof Omit<
  ModelProfileDto,
  'recordedName' | 'sourceRef'
>)[]

function ProfileRecord({ profile }: { readonly profile: ModelProfileDto }) {
  return (
    <details className={styles.profile}>
      <summary>{copy.detail.profileSummary(profile.recordedName)}</summary>
      <dl className={styles.facts}>
        {PROFILE_FIELDS.map((field) => {
          const value = profile[field]
          return value === undefined ? null : (
            <div key={field}>
              <dt>{copy.detail.profileFields[field]}</dt>
              <dd>{value}</dd>
            </div>
          )
        })}
      </dl>
      <p className={styles.ref}>{copy.detail.source(profile.sourceRef)}</p>
    </details>
  )
}

function UnlinkedNames({ names }: { readonly names: readonly UnlinkedNameDto[] }) {
  const titleId = useId()
  if (names.length === 0) {
    return null
  }
  return (
    <section aria-labelledby={titleId} className={styles.card}>
      <h2 id={titleId} className={styles.sectionTitle}>
        {copy.unlinked.title}
      </h2>
      <p className={styles.note}>{copy.unlinked.description}</p>
      <ScrollRegion
        label={COPY.scrollRegion.table(copy.unlinked.title)}
        className={styles.tableWrap}
      >
        <table aria-labelledby={titleId} className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{copy.unlinked.nameColumn}</th>
              <th scope="col">{copy.unlinked.pricesColumn}</th>
              <th scope="col">{copy.unlinked.optionsColumn}</th>
              <th scope="col">{copy.unlinked.noteColumn}</th>
              <th scope="col">{copy.unlinked.refsColumn}</th>
            </tr>
          </thead>
          <tbody>
            {names.map((name) => (
              <tr key={name.name}>
                <th scope="row">{name.name}</th>
                <td className={styles.unit}>
                  {name.tokenPrices.length === 0
                    ? copy.unlinked.none
                    : name.tokenPrices.map((price, index) => (
                        <span key={index} className={styles.line}>
                          {copy.unlinked.price(
                            copy.price.sources[price.source],
                            [
                              price.recordPurpose === undefined
                                ? ''
                                : copy.price.purposes[price.recordPurpose],
                              tokenPriceText(price),
                            ]
                              .filter(Boolean)
                              .join(' · '),
                          )}
                        </span>
                      ))}
                </td>
                <td className={styles.unit}>
                  {name.options.length === 0
                    ? copy.unlinked.none
                    : name.options.map(({ name: optionName }) => optionName).join(', ')}
                </td>
                <td className={styles.text}>{name.note ?? copy.unlinked.none}</td>
                <td className={styles.ref}>{name.sourceRefs.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  )
}
