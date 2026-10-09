import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  foreignKey,
  uniqueIndex,
  check,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
type ScopedRevisionColumns = [AnyPgColumn, AnyPgColumn, AnyPgColumn, AnyPgColumn]
const offeringRevisionColumns = (): ScopedRevisionColumns => [
  providerOfferingRevisions.organizationId,
  providerOfferingRevisions.dataMode,
  providerOfferingRevisions.entityId,
  providerOfferingRevisions.id,
]
const priceRevisionColumns = (): ScopedRevisionColumns => [
  providerPriceRevisions.organizationId,
  providerPriceRevisions.dataMode,
  providerPriceRevisions.entityId,
  providerPriceRevisions.id,
]
const applicationRevisionColumns = (): ScopedRevisionColumns => [
  providerApplicationRevisions.organizationId,
  providerApplicationRevisions.dataMode,
  providerApplicationRevisions.entityId,
  providerApplicationRevisions.id,
]
const frozenRevisionColumns = (): ScopedRevisionColumns => [
  providerFrozenInputs.organizationId,
  providerFrozenInputs.dataMode,
  providerFrozenInputs.entityId,
  providerFrozenInputs.id,
]
const applicationBindingColumns = (): [
  AnyPgColumn,
  AnyPgColumn,
  AnyPgColumn,
  AnyPgColumn,
  AnyPgColumn,
  AnyPgColumn,
] => [
  providerApplicationRevisions.organizationId,
  providerApplicationRevisions.dataMode,
  providerApplicationRevisions.entityId,
  providerApplicationRevisions.offeringRevisionId,
  providerApplicationRevisions.channel,
  providerApplicationRevisions.id,
]
const scope = () => ({
  organizationId: uuid('organization_id').notNull(),
  dataMode: text('data_mode').notNull(),
})
const meta = () => ({
  ...scope(),
  id: uuid('id').primaryKey(),
  entityId: uuid('entity_id').notNull(),
  revisionNo: integer('revision_no').notNull(),
  parentRevisionId: uuid('parent_revision_id'),
  schemaVersion: integer('schema_version').notNull(),
  payloadHash: text('payload_hash').notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  createdBy: uuid('created_by').notNull(),
})
const scoped = (
  name: string,
  t: { organizationId: AnyPgColumn; dataMode: AnyPgColumn; createdBy?: AnyPgColumn },
) => [
  foreignKey({
    name: 'fk_' + name + '_org',
    columns: [t.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete('restrict'),
  check('ck_' + name + '_mode', sql`${t.dataMode} in ('demo','customer')`),
  ...(t.createdBy
    ? [
        foreignKey({
          name: 'fk_' + name + '_actor',
          columns: [t.createdBy],
          foreignColumns: [users.id],
        }).onDelete('restrict'),
      ]
    : []),
]
const history = (
  name: string,
  t: {
    organizationId: AnyPgColumn
    dataMode: AnyPgColumn
    createdBy: AnyPgColumn
    id: AnyPgColumn
    entityId: AnyPgColumn
    revisionNo: AnyPgColumn
    parentRevisionId: AnyPgColumn
    schemaVersion: AnyPgColumn
    payloadHash: AnyPgColumn
  },
) => [
  ...scoped(name, t),
  uniqueIndex('ux_' + name + '_scope').on(t.organizationId, t.dataMode, t.id),
  uniqueIndex('ux_' + name + '_entity_id').on(t.organizationId, t.dataMode, t.entityId, t.id),
  uniqueIndex('ux_' + name + '_revision').on(
    t.organizationId,
    t.dataMode,
    t.entityId,
    t.revisionNo,
  ),
  check(
    'ck_' + name + '_revision',
    sql`${t.schemaVersion}=1 and ${t.revisionNo}>0 and (${t.revisionNo}=1)=(${t.parentRevisionId} is null) and ${t.id}<>${t.entityId} and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
  ),
]
export const providerOfferings = pgTable(
  'provider_offerings',
  {
    ...scope(),
    id: uuid('id').primaryKey(),
    currentRevisionId: uuid('current_revision_id').notNull(),
    generation: integer('generation').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by').notNull(),
  },
  (t) => [
    ...scoped('po', t),
    uniqueIndex('ux_po_scope').on(t.organizationId, t.dataMode, t.id),
    check('ck_po_generation', sql`${t.generation}>0`),
    foreignKey({
      name: 'fk_po_current',
      columns: [t.organizationId, t.dataMode, t.id, t.currentRevisionId],
      foreignColumns: offeringRevisionColumns(),
    }).onDelete('restrict'),
  ],
)
export const providerOfferingRevisions = pgTable(
  'provider_offering_revisions',
  { ...meta() },
  (t) => [
    ...history('por', t),
    foreignKey({
      name: 'fk_por_parent',
      columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
      foreignColumns: offeringRevisionColumns(),
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_por_owner',
      columns: [t.organizationId, t.dataMode, t.entityId],
      foreignColumns: [
        providerOfferings.organizationId,
        providerOfferings.dataMode,
        providerOfferings.id,
      ],
    }).onDelete('restrict'),
  ],
)
const offeringColumns = () => ({
  offeringId: uuid('offering_id').notNull(),
  offeringRevisionId: uuid('offering_revision_id').notNull(),
})
const offeringFk = (
  name: string,
  t: {
    organizationId: AnyPgColumn
    dataMode: AnyPgColumn
    offeringId: AnyPgColumn
    offeringRevisionId: AnyPgColumn
  },
) =>
  foreignKey({
    name: 'fk_' + name + '_offering',
    columns: [t.organizationId, t.dataMode, t.offeringId, t.offeringRevisionId],
    foreignColumns: [
      providerOfferingRevisions.organizationId,
      providerOfferingRevisions.dataMode,
      providerOfferingRevisions.entityId,
      providerOfferingRevisions.id,
    ],
  }).onDelete('restrict')
export const providerPriceRevisions = pgTable(
  'provider_price_revisions',
  { ...meta(), ...offeringColumns() },
  (t) => [
    ...history('ppr', t),
    offeringFk('ppr', t),
    foreignKey({
      name: 'fk_ppr_parent',
      columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
      foreignColumns: priceRevisionColumns(),
    }).onDelete('restrict'),
    uniqueIndex('ux_ppr_fixed').on(
      t.organizationId,
      t.dataMode,
      t.offeringId,
      t.offeringRevisionId,
      t.id,
    ),
  ],
)
export const providerApplicationHeads = pgTable(
  'provider_application_heads',
  {
    ...scope(),
    entityId: uuid('entity_id').primaryKey(),
    ...offeringColumns(),
    channel: text('channel').notNull(),
    currentRevisionId: uuid('current_revision_id').notNull(),
    generation: integer('generation').notNull(),
  },
  (t) => [
    ...scoped('pah', t),
    uniqueIndex('ux_pah_channel').on(t.organizationId, t.dataMode, t.offeringRevisionId, t.channel),
    uniqueIndex('ux_pah_scope').on(t.organizationId, t.dataMode, t.entityId),
    uniqueIndex('ux_pah_binding').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.offeringRevisionId,
      t.channel,
    ),
    offeringFk('pah', t),
    foreignKey({
      name: 'fk_pah_fixed_current',
      columns: [
        t.organizationId,
        t.dataMode,
        t.entityId,
        t.offeringRevisionId,
        t.channel,
        t.currentRevisionId,
      ],
      foreignColumns: applicationBindingColumns(),
    }).onDelete('restrict'),
    check(
      'ck_pah_channel',
      sql`${t.channel} in ('public_assessment','technical_measurement') and ${t.generation}>0`,
    ),
  ],
)
export const providerApplicationRevisions = pgTable(
  'provider_application_revisions',
  { ...meta(), ...offeringColumns(), channel: text('channel').notNull() },
  (t) => [
    ...history('par', t),
    foreignKey({
      name: 'fk_par_parent',
      columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
      foreignColumns: applicationRevisionColumns(),
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_par_fixed_head',
      columns: [t.organizationId, t.dataMode, t.entityId, t.offeringRevisionId, t.channel],
      foreignColumns: [
        providerApplicationHeads.organizationId,
        providerApplicationHeads.dataMode,
        providerApplicationHeads.entityId,
        providerApplicationHeads.offeringRevisionId,
        providerApplicationHeads.channel,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_par_fixed_channel').on(
      t.organizationId,
      t.dataMode,
      t.offeringId,
      t.offeringRevisionId,
      t.channel,
      t.id,
    ),
    uniqueIndex('ux_par_binding').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.offeringRevisionId,
      t.channel,
      t.id,
    ),
    offeringFk('par', t),
    foreignKey({
      name: 'fk_par_head',
      columns: [t.organizationId, t.dataMode, t.entityId],
      foreignColumns: [
        providerApplicationHeads.organizationId,
        providerApplicationHeads.dataMode,
        providerApplicationHeads.entityId,
      ],
    }).onDelete('restrict'),
    check('ck_par_channel', sql`${t.channel} in ('public_assessment','technical_measurement')`),
  ],
)
export const providerFrozenInputs = pgTable(
  'provider_frozen_inputs',
  {
    ...meta(),
    ...offeringColumns(),
    priceRevisionId: uuid('price_revision_id').notNull(),
    publicAssessmentRevisionId: uuid('public_assessment_revision_id'),
    technicalMeasurementRevisionId: uuid('technical_measurement_revision_id'),
    publicAssessmentChannel: text('public_assessment_channel').generatedAlwaysAs(
      sql`'public_assessment'::text`,
    ),
    technicalMeasurementChannel: text('technical_measurement_channel').generatedAlwaysAs(
      sql`'technical_measurement'::text`,
    ),
  },
  (t) => [
    ...history('pfi', t),
    foreignKey({
      name: 'fk_pfi_parent',
      columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
      foreignColumns: frozenRevisionColumns(),
    }).onDelete('restrict'),
    offeringFk('pfi', t),
    foreignKey({
      name: 'fk_pfi_price',
      columns: [
        t.organizationId,
        t.dataMode,
        t.offeringId,
        t.offeringRevisionId,
        t.priceRevisionId,
      ],
      foreignColumns: [
        providerPriceRevisions.organizationId,
        providerPriceRevisions.dataMode,
        providerPriceRevisions.offeringId,
        providerPriceRevisions.offeringRevisionId,
        providerPriceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_pfi_public',
      columns: [
        t.organizationId,
        t.dataMode,
        t.offeringId,
        t.offeringRevisionId,
        t.publicAssessmentChannel,
        t.publicAssessmentRevisionId,
      ],
      foreignColumns: [
        providerApplicationRevisions.organizationId,
        providerApplicationRevisions.dataMode,
        providerApplicationRevisions.offeringId,
        providerApplicationRevisions.offeringRevisionId,
        providerApplicationRevisions.channel,
        providerApplicationRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_pfi_technical',
      columns: [
        t.organizationId,
        t.dataMode,
        t.offeringId,
        t.offeringRevisionId,
        t.technicalMeasurementChannel,
        t.technicalMeasurementRevisionId,
      ],
      foreignColumns: [
        providerApplicationRevisions.organizationId,
        providerApplicationRevisions.dataMode,
        providerApplicationRevisions.offeringId,
        providerApplicationRevisions.offeringRevisionId,
        providerApplicationRevisions.channel,
        providerApplicationRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
// 순환 head FK의 deferred 검사와 불변·권리 검증은 정식 append migration에서 등록한다.
