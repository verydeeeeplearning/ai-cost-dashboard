-- 현재 producer를 기존 역할 검증기에 연결합니다. 원문·금액·역할·범위 검사는 유지합니다.
DO $migration$
DECLARE definition text;
        previous text := 's->>''analysisEngineArtifactHash''=''042230ee10c9decd8c2e5058ff9795cdb5853322b5680696953626348fe40000''';
        current_hash text := '95e0d0a41a0a1dc0a59ce154a6b955910b2a77926e822f2b1be9fcb8aa0e55aa';
BEGIN
  SELECT pg_get_functiondef('validate_tca_decision_model_source_roles_v3(uuid,uuid,text,jsonb,timestamptz)'::regprocedure)
    INTO definition;
  IF position(previous IN definition) = 0 THEN
    RAISE EXCEPTION 'expected model cost source artifact registry is missing';
  END IF;
  EXECUTE replace(definition, previous,
    previous || ' OR s->>''analysisEngineArtifactHash''=''' || current_hash || '''');
END
$migration$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_tca_decision_model_source(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF line->'sourceDecisionModel'->>'analysisEngineArtifactHash' IS NULL THEN RAISE EXCEPTION 'explicit supported analysis artifact required' USING ERRCODE='23514';END IF;
 IF line->'sourceDecisionModel'->>'version'='3' OR line->'sourceDecisionModel'->>'analysisEngineArtifactHash' IN ('e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83','b7b562afbc7e1531b7380b4261b35d67371eec3171b2e27ae6eb34b6d1df7ef4','042230ee10c9decd8c2e5058ff9795cdb5853322b5680696953626348fe40000','95e0d0a41a0a1dc0a59ce154a6b955910b2a77926e822f2b1be9fcb8aa0e55aa') THEN
  PERFORM validate_tca_decision_model_source_roles_v3(boundary_id,org_id,mode,line,at_time);
 ELSE PERFORM validate_tca_decision_model_source_pre_roles(boundary_id,org_id,mode,line,at_time); END IF;
END $$;
