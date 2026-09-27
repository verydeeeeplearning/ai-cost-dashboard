/**
 * Drizzle 스키마의 진입점이다. drizzle-kit은 진입점이 내보내는 테이블로 마이그레이션 SQL을 만든다. 단계 1은 트리거
 * 함수만 추가하므로(마이그레이션 0000), 테이블은 단계 2부터 영역별 파일(reference, identity, audit 등)로 추가하고,
 * 진입점에서 다시 내보낸다.
 */
export {}
