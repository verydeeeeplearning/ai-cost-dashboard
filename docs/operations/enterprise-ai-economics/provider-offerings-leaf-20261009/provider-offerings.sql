-- Unnumbered proposal only. Not registered or executed. Integrator owns numbering, common E02 provider_offering target registration, current-rights SQL guard, backup, UoW and composition.
create table provider_offerings(organization_id uuid not null references organizations(id) on delete restrict, data_mode text not null check (data_mode in ('demo','customer')),id uuid primary key,current_revision_id uuid not null,generation integer not null check(generation>0),created_at timestamptz not null,created_by uuid not null references users(id) on delete restrict,unique(organization_id,data_mode,id));
create table provider_offering_revisions(organization_id uuid not null references organizations(id) on delete restrict, data_mode text not null check (data_mode in ('demo','customer')), id uuid primary key, entity_id uuid not null, revision_no integer not null check(revision_no>0), parent_revision_id uuid, schema_version integer not null check(schema_version=1), payload_hash text not null check(payload_hash ~ '^[a-f0-9]{64}$'), payload jsonb not null, created_at timestamptz not null, created_by uuid not null references users(id) on delete restrict, unique(organization_id,data_mode,id), unique(organization_id,data_mode,entity_id,id), unique(organization_id,data_mode,entity_id,revision_no), check((revision_no=1)=(parent_revision_id is null)), check(id<>entity_id),foreign key(organization_id,data_mode,entity_id) references provider_offerings(organization_id,data_mode,id) on delete restrict);
create table provider_price_revisions(organization_id uuid not null references organizations(id) on delete restrict, data_mode text not null check (data_mode in ('demo','customer')), id uuid primary key, entity_id uuid not null, revision_no integer not null check(revision_no>0), parent_revision_id uuid, schema_version integer not null check(schema_version=1), payload_hash text not null check(payload_hash ~ '^[a-f0-9]{64}$'), payload jsonb not null, created_at timestamptz not null, created_by uuid not null references users(id) on delete restrict, unique(organization_id,data_mode,id), unique(organization_id,data_mode,entity_id,id), unique(organization_id,data_mode,entity_id,revision_no), check((revision_no=1)=(parent_revision_id is null)), check(id<>entity_id),offering_id uuid not null, offering_revision_id uuid not null, foreign key(organization_id,data_mode,offering_id,offering_revision_id) references provider_offering_revisions(organization_id,data_mode,entity_id,id) on delete restrict);
create table provider_application_heads(organization_id uuid not null references organizations(id) on delete restrict, data_mode text not null check (data_mode in ('demo','customer')),entity_id uuid primary key,offering_id uuid not null, offering_revision_id uuid not null, foreign key(organization_id,data_mode,offering_id,offering_revision_id) references provider_offering_revisions(organization_id,data_mode,entity_id,id) on delete restrict,channel text not null check(channel in ('public_assessment','technical_measurement')),current_revision_id uuid not null,generation integer not null check(generation>0),unique(organization_id,data_mode,offering_revision_id,channel),unique(organization_id,data_mode,entity_id));
create table provider_application_revisions(organization_id uuid not null references organizations(id) on delete restrict, data_mode text not null check (data_mode in ('demo','customer')), id uuid primary key, entity_id uuid not null, revision_no integer not null check(revision_no>0), parent_revision_id uuid, schema_version integer not null check(schema_version=1), payload_hash text not null check(payload_hash ~ '^[a-f0-9]{64}$'), payload jsonb not null, created_at timestamptz not null, created_by uuid not null references users(id) on delete restrict, unique(organization_id,data_mode,id), unique(organization_id,data_mode,entity_id,id), unique(organization_id,data_mode,entity_id,revision_no), check((revision_no=1)=(parent_revision_id is null)), check(id<>entity_id),offering_id uuid not null, offering_revision_id uuid not null, foreign key(organization_id,data_mode,offering_id,offering_revision_id) references provider_offering_revisions(organization_id,data_mode,entity_id,id) on delete restrict,channel text not null check(channel in ('public_assessment','technical_measurement')),foreign key(organization_id,data_mode,entity_id) references provider_application_heads(organization_id,data_mode,entity_id) on delete restrict);
create table provider_frozen_inputs(organization_id uuid not null references organizations(id) on delete restrict, data_mode text not null check (data_mode in ('demo','customer')), id uuid primary key, entity_id uuid not null, revision_no integer not null check(revision_no>0), parent_revision_id uuid, schema_version integer not null check(schema_version=1), payload_hash text not null check(payload_hash ~ '^[a-f0-9]{64}$'), payload jsonb not null, created_at timestamptz not null, created_by uuid not null references users(id) on delete restrict, unique(organization_id,data_mode,id), unique(organization_id,data_mode,entity_id,id), unique(organization_id,data_mode,entity_id,revision_no), check((revision_no=1)=(parent_revision_id is null)), check(id<>entity_id),offering_id uuid not null, offering_revision_id uuid not null, foreign key(organization_id,data_mode,offering_id,offering_revision_id) references provider_offering_revisions(organization_id,data_mode,entity_id,id) on delete restrict,price_revision_id uuid not null,public_assessment_revision_id uuid,technical_measurement_revision_id uuid,foreign key(organization_id,data_mode,price_revision_id) references provider_price_revisions(organization_id,data_mode,id),foreign key(organization_id,data_mode,public_assessment_revision_id) references provider_application_revisions(organization_id,data_mode,id),foreign key(organization_id,data_mode,technical_measurement_revision_id) references provider_application_revisions(organization_id,data_mode,id));
create function provider_offering_reject_mutation() returns trigger language plpgsql as $ begin raise exception 'Immutable provider revision' using errcode='23514'; end $;
alter table provider_offerings add constraint fk_po_current foreign key(organization_id,data_mode,id,current_revision_id) references provider_offering_revisions(organization_id,data_mode,entity_id,id) deferrable initially deferred;
alter table provider_application_heads add constraint fk_pah_current foreign key(organization_id,data_mode,entity_id,current_revision_id) references provider_application_revisions(organization_id,data_mode,entity_id,id) deferrable initially deferred;
alter table provider_offering_revisions add constraint fk_provider_offering_revisions_parent foreign key(organization_id,data_mode,entity_id,parent_revision_id) references provider_offering_revisions(organization_id,data_mode,entity_id,id) deferrable initially deferred;
create trigger immutable_provider_offering_revisions before update or delete on provider_offering_revisions for each row execute function provider_offering_reject_mutation();
alter table provider_price_revisions add constraint fk_provider_price_revisions_parent foreign key(organization_id,data_mode,entity_id,parent_revision_id) references provider_price_revisions(organization_id,data_mode,entity_id,id) deferrable initially deferred;
create trigger immutable_provider_price_revisions before update or delete on provider_price_revisions for each row execute function provider_offering_reject_mutation();
alter table provider_application_revisions add constraint fk_provider_application_revisions_parent foreign key(organization_id,data_mode,entity_id,parent_revision_id) references provider_application_revisions(organization_id,data_mode,entity_id,id) deferrable initially deferred;
create trigger immutable_provider_application_revisions before update or delete on provider_application_revisions for each row execute function provider_offering_reject_mutation();
alter table provider_frozen_inputs add constraint fk_provider_frozen_inputs_parent foreign key(organization_id,data_mode,entity_id,parent_revision_id) references provider_frozen_inputs(organization_id,data_mode,entity_id,id) deferrable initially deferred;
create trigger immutable_provider_frozen_inputs before update or delete on provider_frozen_inputs for each row execute function provider_offering_reject_mutation();
-- Supplement: channel heads must remain on the same fixed offering revision and channel.
alter table provider_application_heads add constraint ux_pah_binding unique(organization_id,data_mode,entity_id,offering_revision_id,channel);
alter table provider_application_revisions add constraint ux_par_binding unique(organization_id,data_mode,entity_id,offering_revision_id,channel,id);
alter table provider_application_revisions add constraint fk_par_fixed_head foreign key(organization_id,data_mode,entity_id,offering_revision_id,channel) references provider_application_heads(organization_id,data_mode,entity_id,offering_revision_id,channel) deferrable initially deferred;
alter table provider_application_heads add constraint fk_pah_fixed_current foreign key(organization_id,data_mode,entity_id,offering_revision_id,channel,current_revision_id) references provider_application_revisions(organization_id,data_mode,entity_id,offering_revision_id,channel,id) deferrable initially deferred;
create function provider_offering_validate_revision() returns trigger language plpgsql as $$
declare p jsonb := new.payload; old_no integer; price_row provider_price_revisions%rowtype; app_row provider_application_revisions%rowtype; offering_hash text;
begin
  if (p->>'id') is distinct from new.id::text
     or (p->>'entityId') is distinct from new.entity_id::text
     or (p->>'organizationId') is distinct from new.organization_id::text
     or (p->>'dataMode') is distinct from new.data_mode
     or (p->>'revisionNo')::integer is distinct from new.revision_no
     or (p->>'parentRevisionId') is distinct from new.parent_revision_id::text
     or (p->>'schemaVersion')::integer is distinct from new.schema_version
     or (p->>'payloadHash') is distinct from new.payload_hash
     or (p->>'createdBy') is distinct from new.created_by::text
     or (p->>'createdAt')::timestamptz is distinct from new.created_at then
    raise exception 'Provider payload/column mismatch' using errcode='23514';
  end if;
  if new.parent_revision_id is not null then
    execute format('select revision_no from %I where organization_id=$1 and data_mode=$2 and entity_id=$3 and id=$4',tg_table_name)
      into old_no using new.organization_id,new.data_mode,new.entity_id,new.parent_revision_id;
    if old_no is null or old_no+1<>new.revision_no then
      raise exception 'Provider parent sequence mismatch' using errcode='23514';
    end if;
  end if;
  if tg_table_name<>'provider_offering_revisions' then
    if (p->>'offeringId') is distinct from (to_jsonb(new)->>'offering_id')
       or (p->>'offeringRevisionId') is distinct from (to_jsonb(new)->>'offering_revision_id') then
      raise exception 'Provider fixed offering mismatch' using errcode='23514';
    end if;
  end if;
  if tg_table_name='provider_application_revisions' and (p->>'channel') is distinct from new.channel then
    raise exception 'Provider channel mismatch' using errcode='23514';
  end if;
  if tg_table_name='provider_frozen_inputs' then
    if (p#>>'{inputManifest,offering,id}') is distinct from new.offering_revision_id::text
       or (p#>>'{inputManifest,price,id}') is distinct from new.price_revision_id::text
       or (p#>>'{inputManifest,publicAssessment,id}') is distinct from new.public_assessment_revision_id::text
       or (p#>>'{inputManifest,technicalMeasurement,id}') is distinct from new.technical_measurement_revision_id::text then
      raise exception 'Provider frozen IDs mismatch' using errcode='23514';
    end if;
    select * into price_row from provider_price_revisions where organization_id=new.organization_id and data_mode=new.data_mode and id=new.price_revision_id;
    select payload_hash into offering_hash from provider_offering_revisions where organization_id=new.organization_id and data_mode=new.data_mode and id=new.offering_revision_id and entity_id=new.offering_id;
    if price_row.id is null or offering_hash is null
       or price_row.offering_id<>new.offering_id or price_row.offering_revision_id<>new.offering_revision_id
       or (p#>>'{inputManifest,price,hash}') is distinct from price_row.payload_hash
       or (p#>>'{inputManifest,offering,hash}') is distinct from offering_hash
       or (p->>'unit') is distinct from (price_row.payload#>>'{unitPrice,unit}')
       or (p#>>'{priceSubtotal,currency}') is distinct from (price_row.payload#>>'{unitPrice,currency}')
       or (p#>>'{priceSubtotal,amount}')::numeric is distinct from ((price_row.payload#>>'{unitPrice,amount}')::numeric*(p->>'quantity')::numeric) then
      raise exception 'Provider frozen price/hash/subtotal mismatch' using errcode='23514';
    end if;
    if new.public_assessment_revision_id is not null then
      select * into app_row from provider_application_revisions where organization_id=new.organization_id and data_mode=new.data_mode and id=new.public_assessment_revision_id;
      if app_row.id is null or app_row.offering_id<>new.offering_id or app_row.offering_revision_id<>new.offering_revision_id or app_row.channel<>'public_assessment' or (p#>>'{inputManifest,publicAssessment,hash}') is distinct from app_row.payload_hash then raise exception 'Provider public channel mismatch' using errcode='23514'; end if;
    end if;
    if new.technical_measurement_revision_id is not null then
      select * into app_row from provider_application_revisions where organization_id=new.organization_id and data_mode=new.data_mode and id=new.technical_measurement_revision_id;
      if app_row.id is null or app_row.offering_id<>new.offering_id or app_row.offering_revision_id<>new.offering_revision_id or app_row.channel<>'technical_measurement' or (p#>>'{inputManifest,technicalMeasurement,hash}') is distinct from app_row.payload_hash then raise exception 'Provider technical channel mismatch' using errcode='23514'; end if;
    end if;
  end if;
  return new;
end $$;
create trigger validate_provider_offering_revision before insert on provider_offering_revisions for each row execute function provider_offering_validate_revision();
create trigger validate_provider_price_revision before insert on provider_price_revisions for each row execute function provider_offering_validate_revision();
create trigger validate_provider_application_revision before insert on provider_application_revisions for each row execute function provider_offering_validate_revision();
create trigger validate_provider_frozen_input before insert on provider_frozen_inputs for each row execute function provider_offering_validate_revision();
-- Required integrator gate: add E02 fixed target/current source/rights SQL check for these tables before enabling writes.
-- This proposal has not been parsed or executed by PostgreSQL/PGlite in this leaf task.
