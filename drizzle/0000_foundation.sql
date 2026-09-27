-- Custom SQL migration file, put your code below! --
-- [직접 작성] 기반 트리거 함수를 정의한다(2B 계획 데이터 모델의 트리거 함수 표). drizzle-kit generate --custom으로 만든 파일이다.
-- 트리거 함수는 변경을 거부할 때 SQLSTATE P0001과 'IMMUTABLE_ROW:<테이블>' 메시지를 사용하고, 인프라 계층의 오류 분류는
-- IMMUTABLE_ROW 오류를 무결성 위반으로 분류한다.
-- PGlite의 적용 함수는 SQL 문을 1개씩 실행하므로, 직접 작성한 SQL 문 사이에는 statement-breakpoint를 추가한다.

-- 추가만 허용하는 테이블(개정본, 감사 기록)의 UPDATE와 DELETE를 거부한다(행 단위 BEFORE 트리거).
CREATE FUNCTION reject_modification() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'IMMUTABLE_ROW:' || TG_TABLE_NAME;
END;
$$;
--> statement-breakpoint
-- 기록을 보존하는 테이블의 TRUNCATE를 거부한다(문장 단위 BEFORE 트리거).
CREATE FUNCTION reject_truncate() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'IMMUTABLE_ROW:' || TG_TABLE_NAME;
END;
$$;
