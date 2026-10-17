CREATE TABLE "source_evidence_blobs" (
	"scope_key" text NOT NULL,
	"raw_hash" text NOT NULL,
	"raw_bytes" "bytea" NOT NULL,
	"byte_length" integer NOT NULL,
	CONSTRAINT "source_evidence_blobs_scope_key_raw_hash_pk" PRIMARY KEY("scope_key","raw_hash"),
	CONSTRAINT "ck_source_evidence_blob_bytes" CHECK ("source_evidence_blobs"."byte_length" between 0 and 8388608 and octet_length("source_evidence_blobs"."raw_bytes")="source_evidence_blobs"."byte_length" and encode(sha256("source_evidence_blobs"."raw_bytes"),'hex')="source_evidence_blobs"."raw_hash")
);
--> statement-breakpoint
ALTER TABLE "source_evidence" ALTER COLUMN "raw_bytes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "source_evidence" ADD COLUMN "raw_blob_hash" text;--> statement-breakpoint
ALTER TABLE "source_evidence" ADD CONSTRAINT "fk_source_evidence_blob" FOREIGN KEY ("scope_key","raw_blob_hash") REFERENCES "public"."source_evidence_blobs"("scope_key","raw_hash") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_evidence" ADD CONSTRAINT "ck_source_evidence_blob_reference" CHECK (("source_evidence"."raw_bytes" is not null and "source_evidence"."raw_blob_hash" is null) or ("source_evidence"."raw_bytes" is null and "source_evidence"."raw_blob_hash"="source_evidence"."raw_hash" and "source_evidence"."raw_blob_hash" is not null));
--> statement-breakpoint
CREATE TRIGGER source_evidence_blobs_immutable BEFORE UPDATE OR DELETE ON source_evidence_blobs FOR EACH ROW EXECUTE FUNCTION reference_pipeline_immutable();
--> statement-breakpoint
CREATE FUNCTION check_source_evidence_blob() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NEW.raw_blob_hash IS NOT NULL AND NOT EXISTS(SELECT 1 FROM source_evidence_blobs b WHERE b.scope_key=NEW.scope_key AND b.raw_hash=NEW.raw_blob_hash AND b.byte_length=NEW.byte_length) THEN RAISE EXCEPTION 'SOURCE_EVIDENCE_BLOB_INVALID' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER source_evidence_blob_integrity BEFORE INSERT ON source_evidence FOR EACH ROW EXECUTE FUNCTION check_source_evidence_blob();
