ALTER TABLE "audit_events" DROP CONSTRAINT "ck_audit_events_actor";--> statement-breakpoint
ALTER TABLE "catalog_release_manifests" DROP CONSTRAINT "ck_catalog_release_manifests_source";--> statement-breakpoint
ALTER TABLE "reference_revisions" DROP CONSTRAINT "ck_reference_revisions_creator";--> statement-breakpoint
ALTER TABLE "catalog_approvals" ALTER COLUMN "approver_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog_approvals" ADD COLUMN "approver_source" text;--> statement-breakpoint
ALTER TABLE "catalog_release_manifests" ADD COLUMN "published_by_source" text;--> statement-breakpoint
ALTER TABLE "catalog_sources" ADD COLUMN "auto_publish" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "ck_audit_events_actor" CHECK (("audit_events"."actor_kind" = 'user' and "audit_events"."actor_user_id" is not null and "audit_events"."actor_source" is null) or ("audit_events"."actor_kind" = 'system' and "audit_events"."actor_user_id" is null and "audit_events"."actor_source" in ('clerk_webhook','reference_seed','auto_publish_policy')));--> statement-breakpoint
ALTER TABLE "catalog_approvals" ADD CONSTRAINT "ck_catalog_approvals_approver" CHECK (("catalog_approvals"."approver_id" is not null and "catalog_approvals"."approver_source" is null) or ("catalog_approvals"."approver_id" is null and "catalog_approvals"."approver_source" = 'auto_publish_policy'));--> statement-breakpoint
ALTER TABLE "catalog_release_manifests" ADD CONSTRAINT "ck_catalog_release_manifests_source" CHECK (("catalog_release_manifests"."source" = 'bootstrap' and "catalog_release_manifests"."change_set_revision_id" is null and "catalog_release_manifests"."approval_id" is null and "catalog_release_manifests"."published_by" is null and "catalog_release_manifests"."published_by_source" is null) or ("catalog_release_manifests"."source" = 'publication' and "catalog_release_manifests"."change_set_revision_id" is not null and "catalog_release_manifests"."approval_id" is not null and (("catalog_release_manifests"."published_by" is not null and "catalog_release_manifests"."published_by_source" is null) or ("catalog_release_manifests"."published_by" is null and "catalog_release_manifests"."published_by_source" = 'auto_publish_policy'))));--> statement-breakpoint
ALTER TABLE "catalog_sources" ADD CONSTRAINT "ck_catalog_sources_auto_publish" CHECK (not "catalog_sources"."auto_publish" or "catalog_sources"."organization_id" is null);--> statement-breakpoint
ALTER TABLE "reference_revisions" ADD CONSTRAINT "ck_reference_revisions_creator" CHECK (("reference_revisions"."created_by" is null) <> ("reference_revisions"."created_by_source" is null) and ("reference_revisions"."created_by_source" is null or "reference_revisions"."created_by_source" in ('reference_seed','catalog_cron','auto_publish_policy')));--> statement-breakpoint

-- 출처 설정에서 자동 발행 허용(auto_publish)도 바꿀 수 있게 한다. 출처의 종류·범위·연결 방식은 계속 바꿀 수 없다.
CREATE OR REPLACE FUNCTION catalog_source_settings_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND
     (to_jsonb(NEW)-ARRAY['enabled','auto_publish','target_filter','parser_version','freshness_hours','warning_policy','credential_ref','updated_at'])
       IS NOT DISTINCT FROM
     (to_jsonb(OLD)-ARRAY['enabled','auto_publish','target_filter','parser_version','freshness_hours','warning_policy','credential_ref','updated_at']) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'IMMUTABLE_ROW:catalog_sources' USING ERRCODE='P0001';
END;
$$;
