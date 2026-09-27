CREATE TABLE "audit_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"organization_id" uuid,
	"actor_kind" text NOT NULL,
	"actor_user_id" uuid,
	"actor_source" text,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"request_id" text NOT NULL,
	"before_revision_id" uuid,
	"after_revision_id" uuid,
	"reason" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_audit_events_actor" CHECK (("audit_events"."actor_kind" = 'user' and "audit_events"."actor_user_id" is not null and "audit_events"."actor_source" is null) or ("audit_events"."actor_kind" = 'system' and "audit_events"."actor_user_id" is null and "audit_events"."actor_source" in ('clerk_webhook','reference_seed'))),
	CONSTRAINT "ck_audit_events_reason" CHECK ("audit_events"."reason" is null or char_length("audit_events"."reason") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"actor_user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"route" text NOT NULL,
	"request_hash" text NOT NULL,
	"status" text NOT NULL,
	"response_status" integer,
	"response_body" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pk_idempotency_keys_actor_key" PRIMARY KEY("actor_user_id","key"),
	CONSTRAINT "ck_idempotency_keys_key" CHECK ("idempotency_keys"."key" ~ '^[A-Za-z0-9_-]{8,200}$'),
	CONSTRAINT "ck_idempotency_keys_request_hash" CHECK ("idempotency_keys"."request_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ck_idempotency_keys_status" CHECK ("idempotency_keys"."status" in ('in_progress','completed')),
	CONSTRAINT "ck_idempotency_keys_response" CHECK (("idempotency_keys"."status" = 'completed') = ("idempotency_keys"."response_status" is not null))
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"email" text,
	"roles" text[] NOT NULL,
	"status" text NOT NULL,
	"invited_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"responded_by" uuid,
	"responded_at" timestamp with time zone,
	CONSTRAINT "ck_invitations_roles" CHECK (cardinality("invitations"."roles") between 1 and 4 and "invitations"."roles" <@ array['viewer','editor','budget_approver','admin']::text[]),
	CONSTRAINT "ck_invitations_status" CHECK ("invitations"."status" in ('pending','accepted','declined','revoked')),
	CONSTRAINT "ck_invitations_pending_email" CHECK ("invitations"."status" <> 'pending' or "invitations"."email" is not null),
	CONSTRAINT "ck_invitations_email_lowercase" CHECK ("invitations"."email" is null or "invitations"."email" = lower("invitations"."email")),
	CONSTRAINT "ck_invitations_responded_at" CHECK (("invitations"."responded_by" is null) = ("invitations"."responded_at" is null))
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"roles" text[] NOT NULL,
	"status" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "pk_memberships_org_user" PRIMARY KEY("organization_id","user_id"),
	CONSTRAINT "ck_memberships_roles" CHECK (cardinality("memberships"."roles") between 1 and 4 and "memberships"."roles" <@ array['viewer','editor','budget_approver','admin']::text[]),
	CONSTRAINT "ck_memberships_status" CHECK ("memberships"."status" in ('active', 'removed')),
	CONSTRAINT "ck_memberships_removed_at" CHECK (("memberships"."status" = 'removed') = ("memberships"."removed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "organization_usage" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"revision_count" integer DEFAULT 0 NOT NULL,
	"stored_bytes" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_organization_usage_revision_count" CHECK ("organization_usage"."revision_count" >= 0),
	CONSTRAINT "ck_organization_usage_stored_bytes" CHECK ("organization_usage"."stored_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_organizations_name" CHECK (char_length("organizations"."name") between 1 and 80),
	CONSTRAINT "ck_organizations_kind" CHECK ("organizations"."kind" in ('personal', 'team'))
);
--> statement-breakpoint
CREATE TABLE "platform_roles" (
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"source" text NOT NULL,
	"granted_by" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_platform_roles_user_role" PRIMARY KEY("user_id","role"),
	CONSTRAINT "ck_platform_roles_role" CHECK ("platform_roles"."role" in ('price_publisher', 'platform_admin')),
	CONSTRAINT "ck_platform_roles_source" CHECK ("platform_roles"."source" in ('environment', 'admin')),
	CONSTRAINT "ck_platform_roles_granted_by" CHECK (("platform_roles"."source" = 'admin') = ("platform_roles"."granted_by" is not null))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"clerk_user_id" text NOT NULL,
	"email" text,
	"display_name" text,
	"profile_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "ck_users_display_name" CHECK ("users"."display_name" is null or char_length("users"."display_name") between 1 and 100),
	CONSTRAINT "ck_users_deleted_profile" CHECK ("users"."deleted_at" is null or ("users"."email" is null and "users"."display_name" is null)),
	CONSTRAINT "ck_users_email_lowercase" CHECK ("users"."email" is null or "users"."email" = lower("users"."email"))
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"svix_id" text PRIMARY KEY NOT NULL,
	"event_type" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_responded_by_users_id_fk" FOREIGN KEY ("responded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_usage" ADD CONSTRAINT "organization_usage_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_roles" ADD CONSTRAINT "platform_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_roles" ADD CONSTRAINT "platform_roles_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_audit_events_org_time" ON "audit_events" USING btree ("organization_id","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_audit_events_org_action" ON "audit_events" USING btree ("organization_id","action","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "ux_invitations_pending" ON "invitations" USING btree ("organization_id","email") WHERE "invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "ix_invitations_email_pending" ON "invitations" USING btree ("email") WHERE "invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "ix_memberships_user_active" ON "memberships" USING btree ("user_id") WHERE "memberships"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "ux_users_clerk_user_id" ON "users" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE INDEX "ix_users_email" ON "users" USING btree ("email") WHERE "users"."deleted_at" is null;
--> statement-breakpoint
-- [직접 작성] 감사 기록은 추가만 허용한다. 기반 마이그레이션 0000의 공통 거부 함수를 사용한다.
CREATE TRIGGER audit_events_append_only
BEFORE UPDATE OR DELETE ON audit_events
FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
-- [직접 작성] 전체 삭제도 막아 감사 기록의 보존 규칙을 유지한다.
CREATE TRIGGER audit_events_no_truncate
BEFORE TRUNCATE ON audit_events
FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
