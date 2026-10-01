ALTER TABLE "source_evidence" DROP CONSTRAINT "ck_source_evidence_bytes";--> statement-breakpoint
ALTER TABLE "source_evidence" ADD CONSTRAINT "ck_source_evidence_bytes" CHECK ("source_evidence"."byte_length" between 0 and 8388608 and octet_length("source_evidence"."raw_bytes") = "source_evidence"."byte_length" and encode(sha256("source_evidence"."raw_bytes"), 'hex') = "source_evidence"."raw_hash");
--> statement-breakpoint

-- models.dev 전체 JSON의 기존 8MiB HTTP 한도를 원문 저장에도 적용한다. 그 밖의 원문은 기존 5MiB다.
CREATE FUNCTION check_source_evidence_limit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.byte_length > 5242880 AND
    (NEW.source_url <> 'https://models.dev/api.json' OR NEW.content_type <> 'application/json' OR NOT EXISTS (
      SELECT 1 FROM catalog_sources WHERE id=NEW.source_id AND kind='model' AND connector_type='models-dev-api'
    )) THEN
    RAISE EXCEPTION '허용한 models.dev 모델 JSON만 5MiB를 넘는 원문을 보관할 수 있다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER source_evidence_limit BEFORE INSERT ON source_evidence
  FOR EACH ROW EXECUTE FUNCTION check_source_evidence_limit();
