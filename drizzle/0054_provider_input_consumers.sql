-- 고정 공급 입력의 원장·상품 소비. 기존 행과 실행 문서는 수정하지 않습니다.
CREATE FUNCTION provider_consumer_input(org uuid, mode text, ref jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE f provider_frozen_inputs%ROWTYPE; price provider_price_revisions%ROWTYPE; offering provider_offering_revisions%ROWTYPE; binding jsonb;
BEGIN
 PERFORM provider_require_keys(ref,ARRAY['inputId','inputHash','priceBasis']);
 SELECT * INTO f FROM provider_frozen_inputs WHERE organization_id=org AND data_mode=mode AND id=(ref->>'inputId')::uuid;
 IF f.id IS NULL OR f.payload_hash IS DISTINCT FROM ref->>'inputHash' OR f.payload->>'purpose'<>'calculation_input' THEN RAISE EXCEPTION 'fixed calculation provider input required' USING ERRCODE='23514'; END IF;
 SELECT * INTO price FROM provider_price_revisions WHERE organization_id=org AND data_mode=mode AND id=f.price_revision_id;
 SELECT * INTO offering FROM provider_offering_revisions WHERE organization_id=org AND data_mode=mode AND id=f.offering_revision_id;
 IF price.id IS NULL OR offering.id IS NULL OR price.payload->>'priceBasis' IS DISTINCT FROM ref->>'priceBasis' THEN RAISE EXCEPTION 'fixed provider price basis required' USING ERRCODE='23514'; END IF;
 FOR binding IN SELECT value FROM jsonb_array_elements(f.payload->'inputManifest'->'evidenceBindings') LOOP
  PERFORM provider_validate_binding(org,mode,f.offering_id,f.offering_revision_id,binding,binding->>'role');
 END LOOP;
 RETURN jsonb_build_object('input',f.payload,'price',price.payload,'offering',offering.payload);
END $$;
--> statement-breakpoint
CREATE FUNCTION provider_validate_consumer_line(org uuid, mode text, p jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE tags jsonb:=p->'tags'; ref_tag text; basis_tag text; ref jsonb; fixed jsonb; f jsonb; price jsonb; boundary tca_boundary_revisions%ROWTYPE; actual_period jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(tags) v WHERE v LIKE 'provider-input%' OR v LIKE 'provider-price-basis/%') THEN RETURN; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements_text(tags) v WHERE v LIKE 'provider-input%' OR v LIKE 'provider-price-basis/%')<>3 OR (SELECT count(*) FROM jsonb_array_elements_text(tags) v WHERE v='provider-input/1')<>1 OR (SELECT count(*) FROM jsonb_array_elements_text(tags) v WHERE v LIKE 'provider-input-ref/%')<>1 OR (SELECT count(*) FROM jsonb_array_elements_text(tags) v WHERE v LIKE 'provider-price-basis/%')<>1 THEN RAISE EXCEPTION 'exact provider consumer tags required' USING ERRCODE='23514'; END IF;
 SELECT v INTO ref_tag FROM jsonb_array_elements_text(tags) v WHERE v LIKE 'provider-input-ref/%';
 SELECT v INTO basis_tag FROM jsonb_array_elements_text(tags) v WHERE v LIKE 'provider-price-basis/%';
 IF ref_tag !~ '^provider-input-ref/[a-f0-9-]{36}/[a-f0-9]{64}$' THEN RAISE EXCEPTION 'canonical provider ref tag required' USING ERRCODE='23514'; END IF;
 ref:=jsonb_build_object('inputId',split_part(ref_tag,'/',2),'inputHash',split_part(ref_tag,'/',3),'priceBasis',replace(basis_tag,'provider-price-basis/',''));
 fixed:=provider_consumer_input(org,mode,ref); f:=fixed->'input'; price:=fixed->'price';
 SELECT * INTO boundary FROM tca_boundary_revisions WHERE organization_id=org AND data_mode=mode AND id=(p->>'boundaryRevisionId')::uuid;
 actual_period:=price->'period';
 PERFORM validate_tca_fixed_fx(boundary.id,org,mode,p,(p->>'createdAt')::timestamptz);
 IF p->>'economicEventId' IS DISTINCT FROM f->>'entityId' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(boundary.payload->'expectedInputs') v WHERE v->>'key'=p->>'sourceLineKey' AND v->>'categoryId'=p->>'categoryId') OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(boundary.payload->'categoryScope') v WHERE v->>'categoryId'=p->>'categoryId' AND v->>'status'='included' AND v->>'ownerRole' IS NOT DISTINCT FROM p->>'ownerRole') THEN RAISE EXCEPTION 'provider consumer event and included boundary input must be fixed' USING ERRCODE='23514'; END IF;
 IF boundary.id IS NULL OR p->'originalAmount'->>'status'<>'calculated' OR p->'originalAmount'->'value' IS DISTINCT FROM f->'priceSubtotal' OR
 p->'quantity' IS DISTINCT FROM jsonb_build_object('value',f->>'quantity','unit',f->>'unit') OR p->'rate'->>'currency' IS DISTINCT FROM price->'unitPrice'->>'currency' OR (p->'rate'->>'amount')::numeric IS DISTINCT FROM (price->'unitPrice'->>'amount')::numeric OR p->>'rateUnitQuantity'<>'1' OR
 (p->>'schemaVersion')::integer<>1 OR p ? 'unitCharge' OR p ? 'sourceProjection' OR p->>'origin'<>'manual_assumption' OR p->>'evidenceLevel'<>'assumed' OR p->'provenance' IS DISTINCT FROM '{"sourceKind":"user_assumption","syntheticDependency":true}'::jsonb OR
 p->>'chargeType'<>'charge' OR p->>'inclusion'<>'separate' OR p->'includedInLineId' IS DISTINCT FROM 'null'::jsonb OR p->'scope' IS DISTINCT FROM '{"kind":"unallocated"}'::jsonb OR p->'evidence' IS DISTINCT FROM '[]'::jsonb OR p->>'recurrence'<>'metered' OR p->>'recognitionPolicy'<>'as_reported' OR p->>'categoryId' NOT IN ('compute','model_api') OR p->>'legacyComponent'<>'compute' OR
 (p->'servicePeriod'->>'start')::timestamptz IS DISTINCT FROM (actual_period->>'start')::timestamptz OR (p->'servicePeriod'->>'end')::timestamptz IS DISTINCT FROM (actual_period->>'end')::timestamptz OR p->'servicePeriod'->>'timeZone' IS DISTINCT FROM actual_period->>'timeZone' OR boundary.period_start IS DISTINCT FROM (actual_period->>'start')::timestamptz OR boundary.period_end IS DISTINCT FROM (actual_period->>'end')::timestamptz OR boundary.time_zone IS DISTINCT FROM actual_period->>'timeZone' OR (p->>'createdAt')::timestamptz<(f->>'createdAt')::timestamptz THEN RAISE EXCEPTION 'provider quantity, subtotal, period and planning provenance must be preserved' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION provider_validate_consumer_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fixed jsonb; fields jsonb; scope_line record;
BEGIN
 IF TG_TABLE_NAME='tca_cost_line_revisions' THEN PERFORM provider_validate_consumer_line(NEW.organization_id,NEW.data_mode,NEW.payload);
 ELSIF TG_TABLE_NAME='tca_evaluations' THEN
  FOR scope_line IN SELECT l.payload FROM tca_ledger_lines m JOIN tca_cost_line_revisions l ON l.id=m.line_revision_id WHERE m.organization_id=NEW.organization_id AND m.data_mode=NEW.data_mode AND (m.ledger_revision_id=NEW.ledger_revision_id OR m.ledger_revision_id IN (SELECT (v->'sourceLedger'->>'id')::uuid FROM jsonb_array_elements(COALESCE(NEW.document->'inputManifest'->'supportBindings','[]'::jsonb)) v)) LOOP PERFORM provider_validate_consumer_line(NEW.organization_id,NEW.data_mode,scope_line.payload); END LOOP;
 ELSIF NEW.record_kind='commercial_plan' AND NEW.payload->'fields' ? 'providerInput' THEN
  fields:=NEW.payload->'fields';
  fixed:=provider_consumer_input(NEW.organization_id,NEW.data_mode,fields->'providerInput');
  IF fields->>'currency' IS DISTINCT FROM fixed->'input'->'priceSubtotal'->>'currency' OR
   fields->'cost' IS DISTINCT FROM jsonb_build_object('amount',fixed->'input'->'priceSubtotal'->>'amount','complete',false,'supportIncluded',fixed->'offering'->>'supportScope'='included') OR NEW.payload->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR
   (fields->'period'->>'start')::timestamptz IS DISTINCT FROM (fixed->'price'->'period'->>'start')::timestamptz OR (fields->'period'->>'end')::timestamptz IS DISTINCT FROM (fixed->'price'->'period'->>'end')::timestamptz OR fields->'period'->>'timeZone' IS DISTINCT FROM fixed->'price'->'period'->>'timeZone' OR NEW.created_at<(fixed->'input'->>'createdAt')::timestamptz THEN RAISE EXCEPTION 'commercial provider subtotal must remain incomplete and independent from customer sales price' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER provider_cost_line_consumer BEFORE INSERT ON tca_cost_line_revisions FOR EACH ROW EXECUTE FUNCTION provider_validate_consumer_write();
--> statement-breakpoint
CREATE TRIGGER provider_tca_consumer BEFORE INSERT ON tca_evaluations FOR EACH ROW EXECUTE FUNCTION provider_validate_consumer_write();
--> statement-breakpoint
CREATE TRIGGER provider_commercial_consumer BEFORE INSERT ON observation_revisions FOR EACH ROW EXECUTE FUNCTION provider_validate_consumer_write();
