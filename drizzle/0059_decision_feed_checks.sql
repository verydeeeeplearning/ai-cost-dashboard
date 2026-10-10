ALTER TABLE "enterprise_fact_batches" ADD COLUMN "requested_through" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enterprise_fact_batches" ADD CONSTRAINT "ck_fact_batch_requested_through" CHECK ("enterprise_fact_batches"."requested_through" is null or ("enterprise_fact_batches"."requested_through" <= "enterprise_fact_batches"."received_at" and ("enterprise_fact_batches"."watermark" is null or "enterprise_fact_batches"."watermark" <= "enterprise_fact_batches"."requested_through") and ("enterprise_fact_batches"."data_through" is null or "enterprise_fact_batches"."data_through" <= "enterprise_fact_batches"."requested_through")));
--> statement-breakpoint
-- 이전 batch hash는 유지하며 예약 수집의 요청 시점은 새 hash에 고정합니다.
CREATE OR REPLACE FUNCTION fact_require_complete_batch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE own_count integer; resolved_count integer; body jsonb;
BEGIN
 SELECT count(*) INTO own_count FROM enterprise_fact_records WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id AND batch_id=NEW.id;
 IF own_count<>NEW.accepted_count THEN RAISE EXCEPTION 'accepted count must equal inserted facts' USING ERRCODE='23514'; END IF;
 IF NEW.status='applied' THEN
  SELECT count(f.id), (NEW.manifest-'records')||jsonb_build_object('records',coalesce(jsonb_agg(f.payload ORDER BY r.ordinality),'[]'::jsonb))
   INTO resolved_count,body
   FROM jsonb_array_elements(NEW.manifest->'records') WITH ORDINALITY r(value,ordinality)
   LEFT JOIN enterprise_fact_records f ON f.organization_id=NEW.organization_id AND f.data_mode=NEW.data_mode AND f.source_id=NEW.source_id
    AND f.identity_hash=encode(sha256(convert_to(catalog_canonical_json(jsonb_build_array(r.value->>'key',r.value->>'revision')),'UTF8')),'hex')
    AND f.payload_hash=r.value->>'hash' AND f.source_record_key=r.value->>'key' AND f.source_revision=r.value->>'revision';
  IF NEW.requested_through IS NOT NULL THEN
   body := jsonb_build_object('batch',body,'through',to_char(NEW.requested_through AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  END IF;
  IF resolved_count<>NEW.accepted_count+NEW.duplicate_count OR
   NEW.batch_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(body),'UTF8')),'hex') OR
   NOT EXISTS(SELECT 1 FROM enterprise_fact_checkpoints WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id AND generation>=NEW.generation AND last_batch_id IS NOT NULL) OR
   EXISTS(SELECT 1 FROM enterprise_fact_records f WHERE f.batch_id=NEW.id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.manifest->'records') r WHERE r->>'key'=f.source_record_key AND r->>'revision'=f.source_revision AND r->>'hash'=f.payload_hash))
  THEN RAISE EXCEPTION 'batch facts, canonical hash and checkpoint must commit together' USING ERRCODE='23514'; END IF;
 ELSIF NEW.requested_through IS NOT NULL THEN
  IF ((NEW.quarantined_payload::jsonb)->>'through')::timestamptz IS DISTINCT FROM NEW.requested_through THEN
   RAISE EXCEPTION 'rejected check must preserve its requested through' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
