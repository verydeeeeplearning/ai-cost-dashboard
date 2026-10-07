-- E03-2 leaf 제안: 통합 담당이 0034 이후 numbered 0035 및 schema/index에 등록합니다.
--> statement-breakpoint
CREATE TABLE enterprise_decision_case_external_targets (
 organization_id uuid NOT NULL, data_mode text NOT NULL,
 case_revision_id uuid NOT NULL,
 target_type text NOT NULL, target_id uuid NOT NULL,
 resource_revision_id uuid, contract_revision_id uuid, portfolio_revision_id uuid,
 CONSTRAINT decision_case_external_pk PRIMARY KEY (case_revision_id,target_type,target_id),
 CONSTRAINT decision_case_external_type CHECK (
  (target_type='resource' AND resource_revision_id IS NOT NULL AND contract_revision_id IS NULL AND portfolio_revision_id IS NULL) OR
  (target_type='contract' AND resource_revision_id IS NULL AND contract_revision_id IS NOT NULL AND portfolio_revision_id IS NULL) OR
  (target_type='portfolio' AND resource_revision_id IS NULL AND contract_revision_id IS NULL AND portfolio_revision_id IS NOT NULL)
 ),
 CONSTRAINT decision_case_external_owner_fk FOREIGN KEY (organization_id,case_revision_id,data_mode) REFERENCES enterprise_decision_case_revisions(organization_id,id,data_mode) ON DELETE RESTRICT,
 CONSTRAINT decision_case_external_resource_fk FOREIGN KEY (organization_id,data_mode,target_id,resource_revision_id) REFERENCES enterprise_resource_pool_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT,
 CONSTRAINT decision_case_external_contract_fk FOREIGN KEY (organization_id,data_mode,target_id,contract_revision_id) REFERENCES enterprise_commercial_contract_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT,
 CONSTRAINT decision_case_external_portfolio_fk FOREIGN KEY (organization_id,data_mode,target_id,portfolio_revision_id) REFERENCES enterprise_portfolio_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX ix_case_external_target ON enterprise_decision_case_external_targets(organization_id,data_mode,target_type,target_id);
--> statement-breakpoint
CREATE TRIGGER decision_case_external_immutable BEFORE UPDATE OR DELETE ON enterprise_decision_case_external_targets FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER decision_case_external_no_truncate BEFORE TRUNCATE ON enterprise_decision_case_external_targets FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
-- E03-2 leaf 제안: 통합 담당이 0034 이후 numbered 0035 및 schema/index에 등록합니다.
--> statement-breakpoint
CREATE TABLE enterprise_decision_component_external_targets (
 organization_id uuid NOT NULL, data_mode text NOT NULL,
 alternative_revision_id uuid NOT NULL, component_id uuid NOT NULL,
 target_type text NOT NULL, target_id uuid NOT NULL,
 resource_revision_id uuid, contract_revision_id uuid, portfolio_revision_id uuid,
 CONSTRAINT decision_component_external_pk PRIMARY KEY (alternative_revision_id,component_id),
 CONSTRAINT decision_component_external_type CHECK (
  (target_type='resource' AND resource_revision_id IS NOT NULL AND contract_revision_id IS NULL AND portfolio_revision_id IS NULL) OR
  (target_type='contract' AND resource_revision_id IS NULL AND contract_revision_id IS NOT NULL AND portfolio_revision_id IS NULL) OR
  (target_type='portfolio' AND resource_revision_id IS NULL AND contract_revision_id IS NULL AND portfolio_revision_id IS NOT NULL)
 ),
 CONSTRAINT decision_component_external_owner_fk FOREIGN KEY (organization_id,alternative_revision_id,data_mode,component_id) REFERENCES enterprise_decision_alternative_components(organization_id,alternative_revision_id,data_mode,id) ON DELETE RESTRICT,
 CONSTRAINT decision_component_external_resource_fk FOREIGN KEY (organization_id,data_mode,target_id,resource_revision_id) REFERENCES enterprise_resource_pool_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT,
 CONSTRAINT decision_component_external_contract_fk FOREIGN KEY (organization_id,data_mode,target_id,contract_revision_id) REFERENCES enterprise_commercial_contract_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT,
 CONSTRAINT decision_component_external_portfolio_fk FOREIGN KEY (organization_id,data_mode,target_id,portfolio_revision_id) REFERENCES enterprise_portfolio_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX ix_component_external_target ON enterprise_decision_component_external_targets(organization_id,data_mode,target_type,target_id);
--> statement-breakpoint
CREATE TRIGGER decision_component_external_immutable BEFORE UPDATE OR DELETE ON enterprise_decision_component_external_targets FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER decision_component_external_no_truncate BEFORE TRUNCATE ON enterprise_decision_component_external_targets FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
-- typed FK의 존재뿐 아니라 고정 부모 JSON·기간·통화의 대응을 검사합니다.
--> statement-breakpoint
CREATE FUNCTION validate_decision_external_target() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_row record; target_row record; expected jsonb; component_service uuid;
BEGIN
 IF TG_TABLE_NAME='enterprise_decision_case_external_targets' THEN
  SELECT * INTO owner_row FROM enterprise_decision_case_revisions WHERE id=NEW.case_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
 ELSE
  SELECT * INTO owner_row FROM enterprise_decision_alternative_revisions WHERE id=NEW.alternative_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
  SELECT service_id INTO component_service FROM enterprise_decision_alternative_components WHERE alternative_revision_id=NEW.alternative_revision_id AND id=NEW.component_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
  IF component_service IS NOT NULL THEN RAISE EXCEPTION 'component target types overlap' USING ERRCODE='23514'; END IF;
 END IF;
 IF owner_row.id IS NULL THEN RAISE EXCEPTION 'fixed target owner missing' USING ERRCODE='23503'; END IF;
 IF NEW.target_type='resource' THEN
  SELECT * INTO target_row FROM enterprise_resource_pool_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.target_id AND id=NEW.resource_revision_id;
  expected=jsonb_build_object('type','resource','resourceId',NEW.target_id,'resourceRevisionId',NEW.resource_revision_id);
 ELSIF NEW.target_type='contract' THEN
  SELECT * INTO target_row FROM enterprise_commercial_contract_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.target_id AND id=NEW.contract_revision_id;
  expected=jsonb_build_object('type','contract','contractId',NEW.target_id,'contractRevisionId',NEW.contract_revision_id);
 ELSIF NEW.target_type='portfolio' THEN
  SELECT * INTO target_row FROM enterprise_portfolio_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.target_id AND id=NEW.portfolio_revision_id;
  expected=jsonb_build_object('type','portfolio','portfolioId',NEW.target_id,'portfolioRevisionId',NEW.portfolio_revision_id);
 ELSE RAISE EXCEPTION 'unsupported target type' USING ERRCODE='23514';
 END IF;
 IF target_row.id IS NULL THEN RAISE EXCEPTION 'fixed target revision missing' USING ERRCODE='23503'; END IF;
 expected=expected||jsonb_build_object('organizationId',NEW.organization_id,'dataMode',NEW.data_mode);
 IF TG_TABLE_NAME='enterprise_decision_case_external_targets' THEN
  IF NOT (owner_row.payload->'targets' @> jsonb_build_array(expected)) THEN RAISE EXCEPTION 'target payload mismatch' USING ERRCODE='23514'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM enterprise_decision_case_revisions c WHERE c.id=owner_row.case_revision_id AND c.organization_id=NEW.organization_id AND c.data_mode=NEW.data_mode AND c.payload->'targets' @> jsonb_build_array(expected)) THEN RAISE EXCEPTION 'component target outside fixed case' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(owner_row.payload->'components') c WHERE c->>'id'=NEW.component_id::text AND c->'target'=expected) THEN RAISE EXCEPTION 'component target payload mismatch' USING ERRCODE='23514'; END IF;
 END IF;
 IF target_row.currency<>owner_row.currency OR target_row.time_zone<>owner_row.time_zone OR target_row.period_start>owner_row.period_start OR target_row.period_end<owner_row.period_end THEN
  RAISE EXCEPTION 'target period or currency mismatch' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER decision_case_external_validate BEFORE INSERT ON enterprise_decision_case_external_targets FOR EACH ROW EXECUTE FUNCTION validate_decision_external_target();
--> statement-breakpoint
CREATE TRIGGER decision_component_external_validate BEFORE INSERT ON enterprise_decision_component_external_targets FOR EACH ROW EXECUTE FUNCTION validate_decision_external_target();

-- 같은 transaction의 부모·링크 삽입을 허용하고 commit에서 빠진 링크를 거부합니다.
--> statement-breakpoint
CREATE FUNCTION validate_decision_external_completeness() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target jsonb; source jsonb; expected_count integer; actual_count integer;
BEGIN
 IF TG_TABLE_NAME='enterprise_decision_case_revisions' THEN
  SELECT count(*) INTO expected_count FROM jsonb_array_elements(NEW.payload->'targets') t WHERE t->>'type' IN ('resource','contract','portfolio');
  SELECT count(*) INTO actual_count FROM enterprise_decision_case_external_targets WHERE case_revision_id=NEW.id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
  IF actual_count<>expected_count THEN RAISE EXCEPTION 'case external targets incomplete' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='enterprise_decision_alternative_revisions' THEN
  SELECT count(*) INTO expected_count FROM jsonb_array_elements(NEW.payload->'components') c WHERE c->'target'->>'type' IN ('resource','contract','portfolio');
  SELECT count(*) INTO actual_count FROM enterprise_decision_component_external_targets WHERE alternative_revision_id=NEW.id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
  IF actual_count<>expected_count THEN RAISE EXCEPTION 'alternative external targets incomplete' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT payload INTO source FROM enterprise_decision_alternative_revisions WHERE id=NEW.alternative_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
  SELECT c->'target' INTO target FROM jsonb_array_elements(source->'components') c WHERE c->>'id'=NEW.id::text;
  expected_count=CASE WHEN target->>'type' IN ('resource','contract','portfolio') THEN 1 ELSE 0 END;
  SELECT count(*) INTO actual_count FROM enterprise_decision_component_external_targets WHERE alternative_revision_id=NEW.alternative_revision_id AND component_id=NEW.id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
  IF actual_count<>expected_count OR (actual_count=1 AND NEW.service_id IS NOT NULL) THEN RAISE EXCEPTION 'component external target incomplete' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER decision_case_external_complete AFTER INSERT ON enterprise_decision_case_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_decision_external_completeness();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER decision_component_external_complete AFTER INSERT ON enterprise_decision_alternative_components DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_decision_external_completeness();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER decision_alternative_external_complete AFTER INSERT ON enterprise_decision_alternative_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_decision_external_completeness();
