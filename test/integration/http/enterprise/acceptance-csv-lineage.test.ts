import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'
import { laborTimeChange } from '@/domain/enterprise/actuals-comparison'
import type { MeasurementKind } from '@/domain/enterprise/measurement-dataset'
import type {
  MeasurementImportViewDto,
  MeasurementDatasetViewDto,
} from '@/application/enterprise/dtos/observations'
import { createNumericHttpFixture } from '../../../support/enterprise-acceptance/numeric-http'
import { recordFollowup } from '../../../support/enterprise-acceptance/followup-evidence'

describe('EE-DATA-07 후속: 실제 CSV 원량·결합 미입수 lineage', () => {
  it('[EE-DATA-07] CSV 공수160000/154800분과 주변품질20000건을 확정해도 결합량과 실현 가치를 만들지 않는다', async () => {
    const f = await createNumericHttpFixture()
    try {
      const common = [
        'sourceRecordKey',
        'serviceId',
        'definitionRevisionId',
        'populationId',
        'periodStart',
        'periodEnd',
        'timeZone',
        'occurredAt',
      ]
      const commonRow = (key: string) => [
        key,
        f.service.entityId,
        f.definition.id,
        f.definition.populationId!,
        f.definition.period.start,
        f.definition.period.end,
        f.definition.period.timeZone,
        '2026-10-31T00:00:00.000Z',
      ]
      const laborHeader = [
        ...common,
        'phase',
        'roleId',
        'economicEventId',
        'valueStatus',
        'quantity',
        'unit',
        'reasonCode',
      ]
      const entries = [
        ['baseline', '160000'],
        ['alternative', '60000'],
        ['alternative', '42000'],
        ['alternative', '48000'],
        ['alternative', '4800'],
      ] as const
      const labor = [
        laborHeader.join(','),
        ...entries.map(([phase, quantity], index) =>
          [
            ...commonRow('csv-labor-' + index),
            phase,
            'synthetic-operator',
            'synthetic-labor-event-' + index,
            'known',
            quantity,
            'person_minute',
            '',
          ].join(','),
        ),
      ].join('\r\n')
      const qualityHeader = [
        ...common,
        'evaluationStage',
        'populationCount',
        'eligibleCount',
        'missingCount',
        'qualityPassedCount',
        'sloPassedCount',
        'jointPassedCount',
        'jointBasis',
        'sampleMethod',
      ]
      const quality = [
        qualityHeader.join(','),
        [
          ...commonRow('csv-quality'),
          'joint_quality_slo',
          '20000',
          '20000',
          '0',
          '14000',
          '19000',
          '',
          'marginal_only',
          'full_population',
        ].join(','),
      ].join('\r\n')
      const importCsv = async (kind: MeasurementKind, sourceText: string) => {
        const fields = {
          ...f.measurementFields(20000),
          measurementKind: kind,
          unit: kind === 'labor' ? ('person_minute' as const) : f.definition.unit,
          parserVersion: 'enterprise-measurement-csv/1',
        }
        const preview = await f.http(f.observationRoutes.measurementPreview, {
          dataMode: 'demo',
          fields,
          sourceText,
          sourceLocation: 'upload:acceptance-' + kind + '.csv',
        })
        expect(preview.status, JSON.stringify(preview.body)).toBe(201)
        const imported = preview.body as MeasurementImportViewDto
        const hash = createHash('sha256').update(sourceText, 'utf8').digest('hex')
        expect(imported.import.sourceHash).toBe(hash)
        expect(imported.import.capture).toMatchObject({
          mode: 'stored',
          rawBytesHash: hash,
          mimeType: 'text/csv',
          byteLength: Buffer.byteLength(sourceText, 'utf8'),
        })
        expect(imported.import.provenance.syntheticDependency).toBe(true)
        expect(imported.import.errors).toEqual([])
        const validated = await f.http(
          f.observationRoutes.measurementValidate,
          { dataMode: 'demo', expectedGeneration: 0, mappingRevisionId: fields.mappingRevisionId },
          { importId: imported.import.id },
        )
        expect(validated.status).toBe(200)
        const confirmed = await f.http(
          f.observationRoutes.measurementConfirm,
          {
            dataMode: 'demo',
            expectedImportGeneration: 1,
            validationHash: (validated.body as { validationHash: string }).validationHash,
            expectedRevisionId: null,
            expectedGeneration: 0,
          },
          { importId: imported.import.id },
        )
        expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(201)
        return {
          sourceText,
          hash,
          imported,
          validated,
          confirmed: confirmed.body as MeasurementDatasetViewDto,
        }
      }
      const laborResult = await importCsv('labor', labor),
        qualityResult = await importCsv('quality', quality)
      const laborRecords = laborResult.confirmed.revision.records
      const minutes = (phase: 'baseline' | 'alternative') =>
        laborRecords.reduce(
          (total, row) =>
            row.kind === 'labor' && row.phase === phase && row.value.status === 'known'
              ? total + BigInt(row.value.quantity) * (row.value.unit === 'person_hour' ? 60n : 1n)
              : total,
          0n,
        )
      const baseline = minutes('baseline'),
        alternative = minutes('alternative')
      expect(baseline).toBe(160000n)
      expect(alternative).toBe(154800n)
      const change = laborTimeChange(String(baseline), String(alternative), 'person_minute', null)
      expect(change).toMatchObject({
        saved: '5200',
        unit: 'person_minute',
        cashSaving: null,
        estimatedValue: null,
      })
      const joint = summarizeOutcomeMeasurements(qualityResult.confirmed.revision, f.definition)
      expect(joint).toEqual({ status: 'unknown', reasonCode: 'JOINT_NOT_OBSERVED' })
      const record = qualityResult.confirmed.revision.records[0]!
      expect(record.kind).toBe('quality')
      if (record.kind !== 'quality') throw new Error('quality CSV')
      expect(record.jointPassedCount).toBeNull()
      expect(record.qualityPassedCount).toBe('14000')
      expect(record.sloPassedCount).toBe('19000')
      const raw = (
        await f.database.client.query(
          'select id,source_hash,payload_hash,payload::text from measurement_dataset_revisions where id in ($1,$2) order by id',
          [laborResult.confirmed.revision.id, qualityResult.confirmed.revision.id],
        )
      ).rows
      expect(raw).toHaveLength(2)
      await recordFollowup('csv-labor-quality-lineage', {
        criterion: 'EE-DATA-07',
        fullCriterionStatus: 'PARTIAL',
        dataMode: 'demo',
        syntheticDependency: true,
        customerObservation: false,
        labor: laborResult,
        quality: qualityResult,
        expected: {
          baselineMinutes: '160000',
          alternativeMinutes: '154800',
          deltaMinutes: '5200',
          joint: 'unknown',
        },
        actual: {
          baselineMinutes: String(baseline),
          alternativeMinutes: String(alternative),
          change,
          joint,
        },
        raw,
        limitations: [
          'contract/effect CSV import from section7 not exercised as one coupled dataset',
          'no inferred quality*SLO joint',
          'no realized value created',
        ],
      })
    } finally {
      await f.close()
    }
  }, 90_000)
})
