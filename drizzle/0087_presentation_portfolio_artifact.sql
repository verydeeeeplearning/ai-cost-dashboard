-- 현재 source artifact를 추가합니다. 과거 허용 목록과 금액·범위·해시 검사는 보존합니다.
DO $migration$
DECLARE definition text;
        previous text := '''e5787ac1f7995ee00a66dc0f06d98aaa21d11931fbb7b88bbea3636179dc4293'',''bc4e160fdf0b298367897cedd00c1d2a91beec2c84671051dcdf55dacfe16fbe'',''eb4e4c67d68242c63dc74fbdf462048a466326b6c0e594d82d77c6f81a962fe2''';
BEGIN
  SELECT pg_get_functiondef('validate_portfolio_workflow_evaluation()'::regprocedure)
    INTO definition;
  IF position(previous IN definition) = 0 THEN
    RAISE EXCEPTION 'expected portfolio artifact registry is missing';
  END IF;
  EXECUTE replace(definition, previous,
    previous || ',''3873c9644c69a9fe6555d5975bac046c4018536803637135aea1b3173671eace''');
END
$migration$;
