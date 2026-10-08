# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: customer-review-server.spec.ts >> J08 초기 입력서 writer 비활성은 actual Next 422이며 서버·브라우저 내부값을 만들지 않는다
- Location: test\e2e\enterprise-ui-v6v7\customer-review-server.spec.ts:15:5

# Error details

```
AggregateError: apiRequestContext.get: connect ECONNREFUSED ::1:3192
connect ECONNREFUSED 127.0.0.1:3192
Call log:
  - → GET http://localhost:3192/__ui-fixture/stats
    - user-agent: Playwright/1.63.0 (x64; windows 10.0) node/22.20
    - accept: */*
    - accept-encoding: gzip,deflate,br
    - x-ui-next-http: 1
    - Authorization: Bearer synthetic-session

```