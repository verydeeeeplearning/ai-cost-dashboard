CREATE TABLE "public_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_by" uuid,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "ck_public_links_token_hash" CHECK ("public_links"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ck_public_links_revoked_pair" CHECK (("public_links"."revoked_by" is null) = ("public_links"."revoked_at" is null))
);
--> statement-breakpoint
ALTER TABLE "public_links" ADD CONSTRAINT "public_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_links" ADD CONSTRAINT "public_links_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_links" ADD CONSTRAINT "fk_public_links_org_revision" FOREIGN KEY ("organization_id","revision_id") REFERENCES "public"."scenario_revisions"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_public_links_token_hash" ON "public_links" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "ix_public_links_revision" ON "public_links" USING btree ("revision_id") WHERE "public_links"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "ix_public_links_org" ON "public_links" USING btree ("organization_id","created_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE FUNCTION public_link_revoke_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '공개 링크는 삭제할 수 없다' USING ERRCODE = '55000';
  END IF;
  IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NEW.revoked_by IS NULL OR
     (to_jsonb(OLD) - ARRAY['revoked_at','revoked_by']) IS DISTINCT FROM
     (to_jsonb(NEW) - ARRAY['revoked_at','revoked_by']) THEN
    RAISE EXCEPTION '공개 링크는 첫 폐기만 허용한다' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER public_links_revoke_only BEFORE UPDATE OR DELETE ON public_links FOR EACH ROW EXECUTE FUNCTION public_link_revoke_only();
--> statement-breakpoint
CREATE TRIGGER public_links_reject_truncate BEFORE TRUNCATE ON public_links FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
