-- 최근 7일 실패와 조직 사용량을 확인하는 읽기 전용 점검이다.
WITH failures AS (
  SELECT organization_id, count(*) AS failed_runs_7_days
  FROM calculation_runs
  WHERE status = 'failed' AND created_at >= now() - interval '7 days'
  GROUP BY organization_id
), revisions AS (
  SELECT organization_id, count(*) AS revision_count, sum(input_size_bytes) AS input_bytes
  FROM scenario_revisions GROUP BY organization_id
), results AS (
  SELECT organization_id, sum(coalesce(result_size_bytes, 0)) AS result_bytes
  FROM calculation_runs GROUP BY organization_id
)
SELECT o.id AS organization_id,
       coalesce(f.failed_runs_7_days, 0) AS failed_runs_7_days,
       u.revision_count AS recorded_revision_count,
       coalesce(r.revision_count, 0) AS actual_revision_count,
       u.stored_bytes AS recorded_bytes,
       coalesce(r.input_bytes, 0) + coalesce(c.result_bytes, 0) AS actual_bytes,
       u.revision_count - coalesce(r.revision_count, 0) AS revision_difference,
       u.stored_bytes - coalesce(r.input_bytes, 0) - coalesce(c.result_bytes, 0) AS bytes_difference,
       u.organization_id IS NOT NULL
         AND u.revision_count = coalesce(r.revision_count, 0)
         AND u.stored_bytes = coalesce(r.input_bytes, 0) + coalesce(c.result_bytes, 0) AS usage_matches
FROM organizations o
LEFT JOIN organization_usage u ON u.organization_id = o.id
LEFT JOIN failures f ON f.organization_id = o.id
LEFT JOIN revisions r ON r.organization_id = o.id
LEFT JOIN results c ON c.organization_id = o.id
ORDER BY o.id;
