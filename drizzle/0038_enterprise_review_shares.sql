CREATE TABLE "enterprise_review_share_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"share_id" uuid NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"logical_command_id" uuid NOT NULL,
	"command_hash" text NOT NULL,
	"action" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"payload" jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	CONSTRAINT "ck_review_share_event_action" CHECK ("enterprise_review_share_events"."action" in ('created','revoked')),
	CONSTRAINT "ck_review_share_event_hash" CHECK ("enterprise_review_share_events"."command_hash" ~ '^[a-f0-9]{64}$' and "enterprise_review_share_events"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "enterprise_review_shares" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"export_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"logical_command_id" uuid NOT NULL,
	"command_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"payload" jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	CONSTRAINT "ck_review_share_hash" CHECK ("enterprise_review_shares"."command_hash" ~ '^[a-f0-9]{64}$' and "enterprise_review_shares"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_review_share_scope" ON "enterprise_review_shares" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
ALTER TABLE "enterprise_review_share_events" ADD CONSTRAINT "enterprise_review_share_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_review_share_events" ADD CONSTRAINT "fk_review_share_event_scope" FOREIGN KEY ("organization_id","data_mode","share_id") REFERENCES "public"."enterprise_review_shares"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_review_shares" ADD CONSTRAINT "enterprise_review_shares_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_review_shares" ADD CONSTRAINT "fk_review_share_export" FOREIGN KEY ("organization_id","data_mode","export_id") REFERENCES "public"."enterprise_review_export_receipts"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_review_share_event_action" ON "enterprise_review_share_events" USING btree ("organization_id","data_mode","share_id","action");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_review_share_event_command" ON "enterprise_review_share_events" USING btree ("organization_id","data_mode","actor_user_id","logical_command_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_review_share_command" ON "enterprise_review_shares" USING btree ("organization_id","data_mode","created_by","logical_command_id");
--> statement-breakpoint
CREATE FUNCTION validate_review_share_metadata() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; keys text[]; parent enterprise_review_shares;
BEGIN
 SELECT array_agg(k ORDER BY k) INTO keys FROM jsonb_object_keys(p) k;
 IF TG_TABLE_NAME='enterprise_review_shares' THEN
  IF keys IS DISTINCT FROM ARRAY['commandHash','createdAt','createdBy','dataMode','exportId','id','logicalCommandId','organizationId','revocationEventId','revokedAt']
  OR (p->>'id',p->>'organizationId',p->>'dataMode',p->>'exportId',p->>'createdBy',p->>'logicalCommandId',p->>'commandHash') IS DISTINCT FROM (NEW.id::text,NEW.organization_id::text,NEW.data_mode,NEW.export_id::text,NEW.created_by::text,NEW.logical_command_id::text,NEW.command_hash)
  OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR p->'revokedAt' IS DISTINCT FROM 'null'::jsonb OR p->'revocationEventId' IS DISTINCT FROM 'null'::jsonb
  THEN RAISE EXCEPTION 'immutable review share metadata mismatch' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO parent FROM enterprise_review_shares WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.share_id;
  IF keys IS DISTINCT FROM ARRAY['action','actorUserId','commandHash','dataMode','id','logicalCommandId','occurredAt','organizationId','shareId']
  OR (p->>'id',p->>'organizationId',p->>'dataMode',p->>'shareId',p->>'actorUserId',p->>'logicalCommandId',p->>'commandHash',p->>'action') IS DISTINCT FROM (NEW.id::text,NEW.organization_id::text,NEW.data_mode,NEW.share_id::text,NEW.actor_user_id::text,NEW.logical_command_id::text,NEW.command_hash,NEW.action)
  OR (p->>'occurredAt')::timestamptz IS DISTINCT FROM NEW.occurred_at OR parent.id IS NULL OR NEW.actor_user_id IS DISTINCT FROM parent.created_by OR NEW.occurred_at<parent.created_at
  OR (NEW.action='created' AND (NEW.logical_command_id,NEW.command_hash,NEW.occurred_at) IS DISTINCT FROM (parent.logical_command_id,parent.command_hash,parent.created_at))
  THEN RAISE EXCEPTION 'immutable review share event mismatch' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER review_share_metadata BEFORE INSERT ON enterprise_review_shares FOR EACH ROW EXECUTE FUNCTION validate_review_share_metadata();
--> statement-breakpoint
CREATE TRIGGER review_share_event_metadata BEFORE INSERT ON enterprise_review_share_events FOR EACH ROW EXECUTE FUNCTION validate_review_share_metadata();
--> statement-breakpoint
CREATE FUNCTION require_review_share_creation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM enterprise_review_share_events WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND share_id=NEW.id AND action='created')
 THEN RAISE EXCEPTION 'atomic review share creation event required' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER review_share_creation_required AFTER INSERT ON enterprise_review_shares DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_review_share_creation();
--> statement-breakpoint
CREATE TRIGGER review_shares_immutable BEFORE UPDATE OR DELETE ON enterprise_review_shares FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER review_share_events_immutable BEFORE UPDATE OR DELETE ON enterprise_review_share_events FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER review_shares_no_truncate BEFORE TRUNCATE ON enterprise_review_shares FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER review_share_events_no_truncate BEFORE TRUNCATE ON enterprise_review_share_events FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
