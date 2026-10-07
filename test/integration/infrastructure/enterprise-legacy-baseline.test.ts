import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  normalizeRevisionInput,
  normalizeStoredScenarioInput,
} from '@/application/scenario/normalize-scenario-input'
import { revisionInputHash } from '@/application/platform/revision-input-hash'
import { engineVersionOf } from '@/application/engine-version'
import { ApproveBudgetBaseline } from '@/application/platform/use-cases/budgets/approve-budget-baseline'
import { ListBudgetBaselines } from '@/application/platform/use-cases/budgets/list-budget-baselines'
import { createBaselineSnapshot } from '@/domain/platform/budgets/baseline-snapshot'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { UrlShareStateCodec } from '@/infrastructure/persistence/url-share-state-codec'
import { createProjectFakes } from '../../support/platform-project-fakes'
import { snapshotInput } from '../../support/budget-domain'
import {
  legacyBaselineInputs,
  expectedStoredInputs,
  expectedRevisionInput,
  expectedRevisionHashes,
  expectedLegacyRuns,
  releaseWithPrices,
} from '../../support/enterprise/legacy-baselines'

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

describe('전사 확장 전 기존 입력·결과·승인 금액 기준선', () => {
  it.each(legacyBaselineInputs())(
    '입력 $version의 이관·정규 JSON·해시·엔진·공유 왕복을 보존한다',
    async ({ version, source }) => {
      const input = new ScenarioInputParserAdapter().parse(structuredClone(source))
      expect(input.schemaVersion).toBe(version < 3 ? 3 : version)
      expect(normalizeStoredScenarioInput(input)).toEqual(expectedStoredInputs[version])
      expect(normalizeRevisionInput(input)).toEqual(expectedRevisionInput(version))
      const expectedJson = canonicalJson(expectedRevisionInput(version))
      expect(canonicalJson(normalizeRevisionInput(input))).toBe(expectedJson)
      expect(sha256(expectedJson)).toBe(expectedRevisionHashes[version])
      expect(await revisionInputHash(input, new Sha256Hasher())).toBe(
        expectedRevisionHashes[version],
      )
      expect(engineVersionOf(input)).toBe(version === 6 ? '2.0.0' : '1.3.0')
      const codec = new UrlShareStateCodec()
      expect(codec.decode(codec.encode({ version: 1, scenario: input })).scenario).toEqual(input)
    },
  )

  it('빈 하드웨어 입력 4를 입력 3으로 읽고 같은 고정 해시를 유지한다', async () => {
    const source = legacyBaselineInputs().find((row) => row.version === 3)!.source
    const input = new ScenarioInputParserAdapter().parse({
      ...source,
      schemaVersion: 4,
      hardwareOptions: [],
    })
    expect(normalizeStoredScenarioInput(input)).toEqual(expectedStoredInputs[3])
    expect(await revisionInputHash(input, new Sha256Hasher())).toBe(expectedRevisionHashes[3])
  })

  it.each([3, 6] as const)(
    '입력 %i의 실제 개정·결과 reader·승인 금액과 해시를 보존한다',
    async (version) => {
      const fixture = legacyBaselineInputs().find((row) => row.version === version)!
      const expected = expectedLegacyRuns[version]
      const f = createProjectFakes(['admin'], releaseWithPrices())
      const scenario = f.seedScenario()
      const saved = await f.unitOfWork.run(async (tx) =>
        f.writer.write(
          f.context,
          scenario,
          await f.writer.prepare({ input: fixture.source }, tx),
          tx,
        ),
      )
      const run = f.state.runs[0]!
      expect(f.state.revisions[0]!.input).toEqual(expectedStoredInputs[version])
      expect(f.state.revisions[0]!.inputHash).toBe(expectedRevisionHashes[version])
      expect(run.inputHash).toBe(expected.inputHash)
      expect(run.resultSchemaVersion).toBe(expected.resultVersion)
      expect(run.engineVersion).toBe(expected.engineVersion)
      expect(run.calculationKey).toBe(expected.calculationKey)
      expect(run.resultHash).toBe(expected.resultHash)
      const stored = JSON.parse(JSON.stringify(run.resultDocument))
      expect(sha256(canonicalJson(stored))).toBe(expected.documentHash)
      // 기존 resultHash는 scenario를 제외합니다. 전체 문서 해시는 위에서 별도로 보존합니다.
      const { scenario: _scenario, ...resultPayload } = stored
      void _scenario
      expect(sha256(canonicalJson(resultPayload))).toBe(expected.resultHash)
      expect(parseResultDocument(stored)).toBe(stored)
      expect(
        stored.selected.periods.map((period: { total: { amount: string } }) => period.total.amount),
      ).toEqual(expected.amounts)
      expect(stored.selected.cumulative.amount).toBe(expected.cumulative)
      expect(stored.baseline.cumulative.amount).toBe('20160')

      const approved = await new ApproveBudgetBaseline(f).execute(f.context, scenario.projectId, {
        runId: saved.run.id,
        reason: '합성 기준선 승인',
        expectedCurrentBaselineId: null,
      })
      const expectedSnapshot = {
        calculationCurrency: 'USD',
        periods: [
          { periodId: 'Y1', label: '1년차', amount: expected.amounts[0] },
          { periodId: 'Y2', label: '2년차', amount: expected.amounts[1] },
        ],
        cumulative: expected.cumulative,
        display: {
          currency: 'USD',
          exchangeRate: null,
          exchangeRateAsOf: null,
          userInput: false,
          periods: [
            { periodId: 'Y1', amount: expected.amounts[0] },
            { periodId: 'Y2', amount: expected.amounts[1] },
          ],
          cumulative: expected.cumulative,
        },
        calculationKey: expected.calculationKey,
        engineVersion: expected.engineVersion,
        catalogReleaseId: 'synthetic-release',
        resultHash: expected.resultHash,
      }
      expect(approved.baseline.snapshot).toEqual(expectedSnapshot)
      expect(f.state.baselines[0]!.snapshot).toEqual(expectedSnapshot)
      const listed = await new ListBudgetBaselines(f.unitOfWork).execute(
        f.context,
        scenario.projectId,
      )
      expect(listed.current!.snapshot).toEqual(expectedSnapshot)
      expect(listed.history[0]!.snapshot).toEqual(expectedSnapshot)
      expect(() => parseResultDocument({ ...stored, version: 3 })).toThrow()
      const historicalEngine = {
        ...stored,
        record: { ...stored.record, engineVersion: 'historical-engine' },
      }
      if (version === 6) expect(() => parseResultDocument(historicalEngine)).toThrow()
      else expect(parseResultDocument(historicalEngine)).toBe(historicalEngine)
    },
  )

  it('승인 원통화 100 USD와 표시 금액 140000 KRW를 같은 스냅숏에 보존한다', () => {
    const snapshot = createBaselineSnapshot(structuredClone(snapshotInput))
    expect(snapshot.cumulative).toBe('100')
    expect(snapshot.calculationCurrency).toBe('USD')
    expect(snapshot.display).toEqual({
      currency: 'KRW',
      exchangeRate: '1400',
      exchangeRateAsOf: '2026-09-28',
      userInput: true,
      periods: [{ periodId: 'Y1', amount: '140000' }],
      cumulative: '140000',
    })
    expect(snapshot.calculationKey).toBe('run-one')
    expect(snapshot.resultHash).toBe('hash-one')
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot)
  })
})
