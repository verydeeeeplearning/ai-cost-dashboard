/** Generated immutable calculation archive: 6e7e617693c90dc52e42c36600ea5c97146e62e2fa79380279f4b43d86109382. */

// src/application/mappers/canonical-json.ts
function canonicalJson(value) {
  return JSON.stringify(
    value,
    (_key, item) => item !== null && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(
      Object.entries(item).toSorted(([left], [right]) => compareText(left, right))
    ) : item
  );
}
function compareText(left, right) {
  return left < right ? -1 : 1;
}

// src/application/platform/platform-errors.ts
function fieldErrorsFromIssues(issues) {
  return Object.freeze(issues.map((issue) => Object.freeze({ ...issue })));
}
var PlatformError = class extends Error {
  code;
  publicMessage;
  fieldErrors;
  details;
  status;
  constructor(code, message, options = {}) {
    super(message ?? code);
    this.name = "PlatformError";
    this.code = code;
    this.publicMessage = message ?? null;
    this.fieldErrors = fieldErrorsFromIssues(options.fieldErrors ?? []);
    this.details = options.details === void 0 ? null : Object.freeze({ ...options.details });
    this.status = options.status ?? null;
  }
};

// src/domain/errors/domain-error.ts
var DomainError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
};
var InvalidArgumentError = class extends DomainError {
  constructor(message) {
    super("INVALID_ARGUMENT", message);
  }
};
var InvalidInputError = class extends DomainError {
  field;
  constructor(field, message) {
    super("INVALID_INPUT", message);
    this.field = field;
  }
};
var InvalidDecimalError = class extends DomainError {
  constructor(input) {
    super("INVALID_DECIMAL", `지원하지 않는 10진수 형식이다: '${input}'`);
  }
};
var DivisionByZeroError = class extends DomainError {
  constructor() {
    super("DIVISION_BY_ZERO", "0으로 나눌 수 없다.");
  }
};
var InvalidCurrencyError = class extends DomainError {
  constructor(currency) {
    super("INVALID_CURRENCY", `ISO 4217 형식이 아닌 통화 코드다: '${currency}'`);
  }
};
var CurrencyMismatchError = class extends DomainError {
  constructor(left, right) {
    super("CURRENCY_MISMATCH", `통화가 다른 금액은 환산 없이 계산할 수 없다: ${left}, ${right}`);
  }
};

// src/domain/value-objects/decimal.ts
var DECIMAL_SCALE = 12;
var MAX_DECIMAL_TEXT_LENGTH = 40;
var SCALE = DECIMAL_SCALE;
var UNITS_PER_ONE = 10n ** BigInt(SCALE);
var DECIMAL_PATTERN = new RegExp(String.raw`^(-?)(\d+)(?:\.(\d{1,${SCALE}}))?$`);
var Decimal = class _Decimal {
  static ZERO = new _Decimal(0n);
  static ONE = new _Decimal(UNITS_PER_ONE);
  units;
  constructor(units2) {
    this.units = units2;
  }
  /** '-12.5' 형식의 문자열만 허용한다. 지수 표기, 부호 '+', 자릿수 구분 쉼표는 거부한다. */
  static parse(text3) {
    const match = DECIMAL_PATTERN.exec(text3);
    if (match === null) {
      throw new InvalidDecimalError(text3);
    }
    const [, sign = "", integerDigits = "0", fractionDigits = ""] = match;
    const magnitude = BigInt(integerDigits) * UNITS_PER_ONE + BigInt(fractionDigits.padEnd(SCALE, "0"));
    return new _Decimal(sign === "-" ? -magnitude : magnitude);
  }
  static fromInteger(value) {
    if (typeof value === "number" && !Number.isSafeInteger(value)) {
      throw new InvalidDecimalError(String(value));
    }
    return new _Decimal(BigInt(value) * UNITS_PER_ONE);
  }
  plus(other) {
    return new _Decimal(this.units + other.units);
  }
  minus(other) {
    return new _Decimal(this.units - other.units);
  }
  times(other) {
    return new _Decimal(divideHalfEven(this.units * other.units, UNITS_PER_ONE));
  }
  dividedBy(divisor) {
    if (divisor.units === 0n) {
      throw new DivisionByZeroError();
    }
    return new _Decimal(divideHalfEven(this.units * UNITS_PER_ONE, divisor.units));
  }
  /** 이 값 이상인 가장 작은 정수를 반환한다. */
  ceil() {
    const remainder = this.units % UNITS_PER_ONE;
    if (remainder === 0n) {
      return this;
    }
    const truncated = this.units - remainder;
    return new _Decimal(this.units > 0n ? truncated + UNITS_PER_ONE : truncated);
  }
  /** 이 값 이하인 가장 큰 정수를 반환한다. */
  floor() {
    const remainder = this.units % UNITS_PER_ONE;
    if (remainder === 0n) {
      return this;
    }
    const truncated = this.units - remainder;
    return new _Decimal(this.units < 0n ? truncated - UNITS_PER_ONE : truncated);
  }
  compare(other) {
    if (this.units === other.units) {
      return 0;
    }
    return this.units < other.units ? -1 : 1;
  }
  equals(other) {
    return this.units === other.units;
  }
  isZero() {
    return this.units === 0n;
  }
  isNegative() {
    return this.units < 0n;
  }
  isPositive() {
    return this.units > 0n;
  }
  isInteger() {
    return this.units % UNITS_PER_ONE === 0n;
  }
  /**
   * 표시용 문자열을 만든다. 계산용 half-even 규칙과 달리, 정확한 중간값은 0에서 먼 쪽으로 반올림한다.
   * 따라서 이 결과를 다시 계산 입력으로 사용하지 않는다.
   */
  toFixed(fractionDigits) {
    if (!Number.isInteger(fractionDigits) || fractionDigits < 0 || fractionDigits > SCALE) {
      throw new InvalidArgumentError(
        `표시 자릿수는 0 이상 ${SCALE} 이하의 정수여야 한다: ${fractionDigits}`
      );
    }
    const step = 10n ** BigInt(SCALE - fractionDigits);
    const magnitude = absolute(this.units);
    const rounded = (magnitude + step / 2n) / step;
    const text3 = formatFixed(rounded, fractionDigits);
    return this.units < 0n && rounded !== 0n ? `-${text3}` : text3;
  }
  /** 후행 0을 제거한 정규 문자열이다. 직렬화와 근거 기록에 사용한다. */
  toString() {
    const text3 = formatFixed(absolute(this.units), SCALE).replace(/\.?0+$/, "");
    return this.units < 0n ? `-${text3}` : text3;
  }
  /** JSON 직렬화에도 정규 문자열을 사용한다. 내부의 BigInt 값은 JSON으로 직렬화할 수 없기 때문이다. */
  toJSON() {
    return this.toString();
  }
};
function divideHalfEven(numerator, denominator) {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n) {
    return quotient;
  }
  const twiceRemainder = absolute(remainder) * 2n;
  const divisor = absolute(denominator);
  const roundsAwayFromZero = twiceRemainder > divisor || twiceRemainder === divisor && quotient % 2n !== 0n;
  if (!roundsAwayFromZero) {
    return quotient;
  }
  const resultIsNegative = numerator < 0n !== denominator < 0n;
  return resultIsNegative ? quotient - 1n : quotient + 1n;
}
function absolute(value) {
  return value < 0n ? -value : value;
}
function formatFixed(magnitude, fractionDigits) {
  if (fractionDigits === 0) {
    return magnitude.toString();
  }
  const factor = 10n ** BigInt(fractionDigits);
  const fraction2 = (magnitude % factor).toString().padStart(fractionDigits, "0");
  return `${magnitude / factor}.${fraction2}`;
}

// src/domain/value-objects/money.ts
var CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;
function isCurrencyCode(value) {
  return CURRENCY_CODE_PATTERN.test(value);
}
var Money = class _Money {
  amount;
  currency;
  constructor(amount, currency) {
    this.amount = amount;
    this.currency = currency;
  }
  /** 통화 코드는 ISO 4217 형식(대문자 3자리)이어야 한다. 차이 계산을 위해 음수 금액을 허용한다. */
  static of(amount, currency) {
    if (!isCurrencyCode(currency)) {
      throw new InvalidCurrencyError(currency);
    }
    return new _Money(amount, currency);
  }
  static zero(currency) {
    return _Money.of(Decimal.ZERO, currency);
  }
  plus(other) {
    this.assertSameCurrency(other);
    return new _Money(this.amount.plus(other.amount), this.currency);
  }
  minus(other) {
    this.assertSameCurrency(other);
    return new _Money(this.amount.minus(other.amount), this.currency);
  }
  times(factor) {
    return new _Money(this.amount.times(factor), this.currency);
  }
  dividedBy(divisor) {
    return new _Money(this.amount.dividedBy(divisor), this.currency);
  }
  compare(other) {
    this.assertSameCurrency(other);
    return this.amount.compare(other.amount);
  }
  equals(other) {
    return this.currency === other.currency && this.amount.equals(other.amount);
  }
  isZero() {
    return this.amount.isZero();
  }
  isNegative() {
    return this.amount.isNegative();
  }
  toString() {
    return `${this.amount.toString()} ${this.currency}`;
  }
  assertSameCurrency(other) {
    if (this.currency !== other.currency) {
      throw new CurrencyMismatchError(this.currency, other.currency);
    }
  }
};

// src/domain/enterprise/context.ts
var ENTERPRISE_QUANTITY_UNITS = [
  "item",
  "request",
  "token",
  "gpu_hour",
  "person_minute",
  "person_hour"
];
var ENTERPRISE_RECOGNITION_BASES = [
  "cash",
  "period_cost",
  "commitment",
  "incremental",
  "avoidable"
];
var ENTERPRISE_SOURCE_KINDS = [
  "official_price",
  "public_benchmark",
  "public_statistics",
  "editorial_assessment",
  "organization_invoice",
  "telemetry",
  "labor_record",
  "commercial_contract",
  "user_assumption",
  "synthetic_fixture"
];
var UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var FIXED_PUBLIC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
var TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;
var validatedTimeZones = /* @__PURE__ */ new Set();
var TIME_ZONE_CACHE_LIMIT = 128;
function assertEnterpriseUuid(value, field = "id") {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new InvalidInputError(field, "식별자는 유효한 UUID여야 한다.");
  }
}
function assertEnterpriseScope(scope) {
  assertEnterpriseUuid(scope.organizationId, "organizationId");
  if (scope.dataMode !== "demo" && scope.dataMode !== "customer") {
    throw new InvalidInputError("dataMode", "자료 모드는 demo 또는 customer여야 한다.");
  }
}
function assertSameEnterpriseScope(expected, actual) {
  assertEnterpriseScope(expected);
  assertEnterpriseScope(actual);
  if (expected.organizationId.toLowerCase() !== actual.organizationId.toLowerCase()) {
    throw new InvalidInputError("organizationId", "다른 조직의 내부 자료를 참조할 수 없다.");
  }
  if (expected.dataMode !== actual.dataMode) {
    throw new InvalidInputError("dataMode", "다른 자료 모드의 내부 개정을 참조할 수 없다.");
  }
}
function assertEnterpriseTimestamp(value, field) {
  const match = typeof value === "string" ? TIMESTAMP_PATTERN.exec(value) : null;
  if (match === null) {
    throw new InvalidInputError(field, "시각은 UTC 또는 명시적 오프셋이 있는 ISO 날짜여야 한다.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offset = match[8] ?? "";
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const daysInMonth = days[month - 1] ?? 0;
  const invalidOffset = offset !== "Z" && (Number(offset.slice(1, 3)) > 23 || Number(offset.slice(4, 6)) > 59);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth || hour > 23 || minute > 59 || second > 59 || invalidOffset || !Number.isFinite(Date.parse(value))) {
    throw new InvalidInputError(field, "존재하지 않는 날짜 또는 시각이다.");
  }
}
function assertEnterprisePeriod(period) {
  assertEnterpriseTimestamp(period.start, "period.start");
  assertEnterpriseTimestamp(period.end, "period.end");
  if (Date.parse(period.end) <= Date.parse(period.start)) {
    throw new InvalidInputError("period.end", "기간의 종료는 시작보다 뒤여야 한다.");
  }
  if (typeof period.timeZone !== "string" || period.timeZone.trim() !== period.timeZone || /^[+-]/.test(period.timeZone)) {
    throw new InvalidInputError("period.timeZone", "기간의 시간대는 IANA 시간대여야 한다.");
  }
  if (!validatedTimeZones.has(period.timeZone)) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: period.timeZone });
    } catch {
      throw new InvalidInputError("period.timeZone", "기간의 시간대는 유효한 IANA 시간대여야 한다.");
    }
    if (validatedTimeZones.size >= TIME_ZONE_CACHE_LIMIT)
      validatedTimeZones.delete(validatedTimeZones.values().next().value);
    validatedTimeZones.add(period.timeZone);
  }
}
function parseEnterpriseDecimal(value, field = "value") {
  if (typeof value !== "string" || value.length > MAX_DECIMAL_TEXT_LENGTH) {
    throw new InvalidInputError(
      field,
      `10진수 문자열은 ${MAX_DECIMAL_TEXT_LENGTH}자 이하여야 한다.`
    );
  }
  try {
    return Decimal.parse(value);
  } catch {
    throw new InvalidInputError(field, "소수점 이하 12자리까지의 10진수 문자열이어야 한다.");
  }
}
function assertEnterpriseQuantity(quantity) {
  if (parseEnterpriseDecimal(quantity.value).isNegative()) {
    throw new InvalidInputError("value", "수량은 0 이상이어야 한다.");
  }
  if (!ENTERPRISE_QUANTITY_UNITS.includes(quantity.unit)) {
    throw new InvalidInputError("unit", "지원하지 않는 수량 단위다.");
  }
  if (typeof quantity.populationId !== "string" || quantity.populationId.trim().length === 0 || quantity.populationId.length > 200) {
    throw new InvalidInputError("populationId", "수량의 모집단 식별자가 필요하다.");
  }
  assertEnterprisePeriod(quantity.period);
}
function assertEnterpriseEvidenceRef(ref, scope) {
  assertEnterpriseScope(scope);
  if (!ENTERPRISE_SOURCE_KINDS.includes(ref.dataType)) {
    throw new InvalidInputError("dataType", "근거의 자료 유형이 유효하지 않다.");
  }
  if (ref.scope === "public") {
    for (const field of ["revisionId", "applicabilityRevisionId"]) {
      if (typeof ref[field] !== "string" || !FIXED_PUBLIC_ID_PATTERN.test(ref[field]) || /^(latest|current|head)$/i.test(ref[field])) {
        throw new InvalidInputError(field, "공개 근거는 정확한 고정 개정 ID가 필요하다.");
      }
    }
    return;
  }
  if (ref.scope !== "organization") {
    throw new InvalidInputError("scope", "근거 범위는 public 또는 organization이어야 한다.");
  }
  assertSameEnterpriseScope(scope, ref);
  assertEnterpriseUuid(ref.revisionId, "revisionId");
  assertEnterpriseUuid(ref.applicabilityRevisionId, "applicabilityRevisionId");
}

// src/domain/enterprise/revision.ts
function assertEnterpriseRevisionRef(ref) {
  assertEnterpriseUuid(ref.entityId, "entityId");
  assertEnterpriseUuid(ref.revisionId, "revisionId");
  if (ref.entityId.toLowerCase() === ref.revisionId.toLowerCase()) {
    throw new InvalidInputError("revisionId", "영속 식별자와 개정 식별자는 달라야 한다.");
  }
}
function assertEnterpriseRevision(revision) {
  assertEnterpriseRevisionRef({ entityId: revision.entityId, revisionId: revision.id });
  for (const field of ["revisionNo", "schemaVersion"]) {
    if (!Number.isSafeInteger(revision[field]) || revision[field] < 1) {
      throw new InvalidInputError(field, "개정 번호와 스키마 버전은 양의 안전한 정수여야 한다.");
    }
  }
  if (revision.revisionNo === 1 ? revision.parentRevisionId !== null : revision.parentRevisionId === null) {
    throw new InvalidInputError(
      "parentRevisionId",
      "첫 개정은 부모가 없고 후속 개정에는 부모 개정이 필요하다."
    );
  }
  if (revision.parentRevisionId !== null) {
    assertEnterpriseUuid(revision.parentRevisionId, "parentRevisionId");
    const parentId = revision.parentRevisionId.toLowerCase();
    if (parentId === revision.id.toLowerCase() || parentId === revision.entityId.toLowerCase()) {
      throw new InvalidInputError("parentRevisionId", "부모는 별도 개정의 식별자여야 한다.");
    }
  }
  if (typeof revision.payloadHash !== "string" || !/^[a-f0-9]{64}$/.test(revision.payloadHash)) {
    throw new InvalidInputError("payloadHash", "개정 원문 해시는 소문자 SHA-256 형식이어야 한다.");
  }
  assertEnterpriseTimestamp(revision.createdAt, "createdAt");
  assertEnterpriseUuid(revision.createdBy, "createdBy");
}
function assertEnterpriseProvenance(provenance) {
  if (!ENTERPRISE_SOURCE_KINDS.includes(provenance.sourceKind)) {
    throw new InvalidInputError("sourceKind", "자료의 원천 유형이 유효하지 않다.");
  }
  if (typeof provenance.syntheticDependency !== "boolean" || provenance.sourceKind === "synthetic_fixture" && !provenance.syntheticDependency) {
    throw new InvalidInputError(
      "syntheticDependency",
      "합성 자료와 합성 의존은 true로 기록해야 한다."
    );
  }
}

// src/domain/enterprise/business-service.ts
function assertEnterpriseText(value, field, maxLength = 200) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength)
    throw new InvalidInputError(field, `필수 문장은 1~${maxLength}자여야 한다.`);
}
function assertOptionalEnterpriseUuid(value, field) {
  if (value !== null) assertEnterpriseUuid(value, field);
}
function assertUniqueEnterpriseUuids(values, field) {
  const ids = /* @__PURE__ */ new Set();
  for (const id of values) {
    assertEnterpriseUuid(id, field);
    if (ids.has(id.toLowerCase()))
      throw new InvalidInputError(field, "같은 UUID를 중복 참조할 수 없다.");
    ids.add(id.toLowerCase());
  }
}

// src/domain/enterprise/evidence-source.ts
function enterpriseEvidenceScopeKey(context) {
  if (context.scope === "public") return "public";
  assertEnterpriseScope(context);
  return `org:${context.organizationId.toLowerCase()}:${context.dataMode}`;
}
function assertEvidenceContext(context, sourceKind) {
  if (context.scope !== "public" && context.scope !== "organization")
    throw new InvalidInputError("context", "공개 또는 조직 자료 범위가 필요합니다.");
  enterpriseEvidenceScopeKey(context);
  if (sourceKind !== void 0 && (!ENTERPRISE_SOURCE_KINDS.includes(sourceKind) || context.scope === "public" && ["organization_invoice", "telemetry", "labor_record", "commercial_contract"].includes(
    sourceKind
  )))
    throw new InvalidInputError("sourceKind", "조직 원천 자료를 공개 기준으로 바꿀 수 없습니다.");
}

// src/domain/enterprise/workload-result-binding.ts
function assertWorkloadFixedIdentifier(value, field) {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(value) || /^(latest|current|head)$/i.test(value))
    throw new InvalidInputError(field, "alias가 아닌 명시 등록 고정 식별자가 필요합니다.");
}
function assertWorkloadHash(value, field) {
  if (!/^[a-f0-9]{64}$/.test(value))
    throw new InvalidInputError(field, "고정 SHA256 hash가 필요합니다.");
}
function assertWorkloadResultTarget(value) {
  assertWorkloadFixedIdentifier(value.configurationKey, "configurationKey");
  assertWorkloadFixedIdentifier(value.packRevisionId, "packRevisionId");
  assertWorkloadHash(value.configurationHash, "configurationHash");
  assertWorkloadHash(value.packHash, "packHash");
  assertEnterpriseText(value.cohortId, "cohortId", 200);
  if (value.split !== null) assertWorkloadFixedIdentifier(value.split, "split");
  if (value.holdout !== null && typeof value.holdout !== "boolean")
    throw new InvalidInputError("holdout", "holdout 여부 또는 미확인이 필요합니다.");
}
function assertWorkloadResultBinding(value, scope = value) {
  assertEnterpriseScope(value);
  assertSameEnterpriseScope(scope, value);
  assertWorkloadResultTarget(value.target);
  assertEnterprisePeriod(value.period);
  for (const field of [
    "definitionRevisionId",
    "requirementRevisionId",
    "serviceId",
    "rightsRevisionId",
    "sourceStateRevisionId"
  ])
    assertEnterpriseUuid(value[field], field);
  assertEnterpriseUuid(value.result.revisionId, "result.revisionId");
  assertEnterpriseUuid(value.sourceRevisionId, "sourceRevisionId");
  assertEvidenceContext(value.sourceContext);
  if (value.sourceContext.scope === "organization")
    assertSameEnterpriseScope(value, value.sourceContext);
  else if (value.result.kind !== "evidence")
    throw new InvalidInputError(
      "sourceContext",
      "내부 dataset/fact를 공개 원천 라벨로 바꿀 수 없습니다."
    );
  if (value.result.kind === "fact") {
    assertEnterpriseText(value.result.sourceId, "result.sourceId", 200);
    assertEnterpriseText(value.result.sourceRecordKey, "result.sourceRecordKey", 200);
    assertEnterpriseText(value.result.sourceRevision, "result.sourceRevision", 200);
  }
  for (const field of [
    "definitionHash",
    "requirementHash",
    "sourceHash",
    "targetHash",
    "rightsHash"
  ])
    assertWorkloadHash(value[field], field);
  assertWorkloadHash(value.result.payloadHash, "result.payloadHash");
  if (value.metadataHash !== null) assertWorkloadHash(value.metadataHash, "metadataHash");
  if (value.format !== "workload-result-binding" || value.version !== 1 || !["dataset", "fact", "evidence"].includes(value.result.kind) || !["direct", "related", "incompatible", "unknown"].includes(value.applicability) || !["item", "request"].includes(value.unit))
    throw new InvalidInputError("binding", "결과 binding의 형식·적용성·단위가 유효해야 합니다.");
  if (value.applicability === "direct" && value.metadataHash === null)
    throw new InvalidInputError(
      "metadataHash",
      "직접 적용에는 등록 metadata의 고정 hash가 필요합니다."
    );
  assertEnterpriseText(value.populationId, "populationId", 200);
  assertEnterpriseTimestamp(value.checkedAt, "checkedAt");
  if (value.reasonCodes.length > 100)
    throw new InvalidInputError("reasonCodes", "한정된 확인 이유가 필요합니다.");
  for (const reason of value.reasonCodes) assertEnterpriseText(reason, "reasonCodes", 200);
}

// src/domain/shared/reason-codes.ts
var COST_AGGREGATE_REASON = Object.freeze({
  noComponents: "NO_COMPONENTS",
  allComponentsNotApplicable: "ALL_COMPONENTS_NOT_APPLICABLE",
  incompleteComponents: "INCOMPLETE_COMPONENTS"
});
var REASON_CODES = Object.freeze({
  missingPrice: "MISSING_PRICE",
  missingRequestCount: "MISSING_REQUEST_COUNT",
  missingThroughput: "MISSING_THROUGHPUT",
  missingCommitmentHistory: "MISSING_COMMITMENT_HISTORY",
  zeroUsers: "ZERO_USERS",
  zeroRequests: "ZERO_REQUESTS",
  zeroAllocationWeight: "ZERO_ALLOCATION_WEIGHT",
  zeroBaseline: "ZERO_BASELINE",
  zeroBudget: "ZERO_BUDGET",
  responseSpeedUnsupported: "RESPONSE_SPEED_UNSUPPORTED"
});
var SEARCH_REASON_CODES = Object.freeze({
  noCrossoverInRange: "NO_CROSSOVER_IN_RANGE",
  fixedCostExceeds: "FIXED_COST_EXCEEDS",
  minCapacityCostExceeds: "MIN_CAPACITY_COST_EXCEEDS",
  notFoundInRange: "NOT_FOUND_IN_RANGE"
});
var ELIGIBILITY_VIOLATION_CODES = Object.freeze({
  tierInsufficient: "TIER_INSUFFICIENT",
  dataConstraint: "DATA_CONSTRAINT",
  responseSpeedInsufficient: "RESPONSE_SPEED_INSUFFICIENT",
  usageModeUnsupported: "USAGE_MODE_UNSUPPORTED",
  workloadCurveMissing: "WORKLOAD_CURVE_MISSING"
});
var UNCONFIRMED_CONDITION_CODES = Object.freeze({
  responseSpeed: "RESPONSE_SPEED_UNCONFIRMED",
  seatUsageLimit: "SEAT_USAGE_LIMIT"
});
var COMPARABILITY_ISSUE_CODES = Object.freeze({
  pricingCondition: "PRICING_CONDITION",
  costBoundary: "COST_BOUNDARY",
  demandBasis: "DEMAND_BASIS"
});
var DECISION_GATE_REASON_CODES = Object.freeze({
  incompleteCost: "INCOMPLETE_COST",
  notComparable: "NOT_COMPARABLE",
  qualityConditionMissing: "QUALITY_CONDITION_MISSING",
  estimatedThroughput: "ESTIMATED_THROUGHPUT",
  throughputApproximated: "THROUGHPUT_APPROXIMATED",
  responseSpeedUnconfirmed: "RESPONSE_SPEED_UNCONFIRMED",
  seatUsageLimit: "SEAT_USAGE_LIMIT",
  priceUnverified: "PRICE_UNVERIFIED",
  qualityTierBelowRequired: "QUALITY_TIER_BELOW_REQUIRED"
});
var DECISION_CONDITION_CODES = Object.freeze({
  throughputAtLeast: "THROUGHPUT_AT_LEAST",
  throughputBelow: "THROUGHPUT_BELOW"
});
var SELECTION_ERROR_REASONS = Object.freeze({
  missingSelection: "MISSING_SELECTION",
  unknownWorkload: "UNKNOWN_WORKLOAD",
  unknownOption: "UNKNOWN_OPTION",
  ineligibleOption: "INELIGIBLE_OPTION"
});
var EXPERIMENT_SKIP_REASONS = Object.freeze({
  /** 좌석형 대안은 요청 수와 토큰 수로 비용이 바뀌지 않는다. */
  seatOption: "SEAT_OPTION",
  /** GPU 대안은 캐시와 배치 처리의 효과를 산정할 근거가 없다. */
  gpuOption: "GPU_OPTION",
  /** API 대안은 단가 조건과 GPU 운영 조건이 없다. */
  apiOption: "API_OPTION",
  /** GPU 구매 대안은 단가 조건이 없다. */
  purchaseOption: "PURCHASE_OPTION",
  /** 하드웨어 비교에서 추가한 대안은 입력한 단가 조건 1개의 가격만 있다. */
  hardwareOption: "HARDWARE_OPTION",
  noCachePricing: "NO_CACHE_PRICING",
  noBatchPricing: "NO_BATCH_PRICING",
  /** 사람이 응답을 기다리는 업무는 배치로 처리하지 않는다. */
  interactiveWorkload: "INTERACTIVE_WORKLOAD",
  /** 응답 속도 목표가 있는 업무는 배치로 처리하지 않는다. */
  responseTarget: "RESPONSE_TARGET",
  /** 하위 대안이 현재 선택한 대안과 같다. */
  sameOption: "SAME_OPTION",
  /** 하위 대안의 품질 등급이 현재 선택한 대안보다 낮지 않다. */
  notLowerTier: "NOT_LOWER_TIER",
  /** 하위 대안이 품질 등급 외의 업무 조건(데이터 처리, 사용 방식, 응답 속도)을 충족하지 않는다. */
  routedOptionIneligible: "ROUTED_OPTION_INELIGIBLE"
});
var EXPERIMENT_IMPACT_CODES = Object.freeze({
  /** 요구 품질 등급보다 낮은 대안으로 처리하는 요청이 있다. */
  qualityTierBelowRequired: "QUALITY_TIER_BELOW_REQUIRED",
  /** 하위 대안의 응답 속도 자료가 없어 응답 속도 목표 충족 여부를 확인하지 못했다. */
  responseSpeedUnconfirmed: "RESPONSE_SPEED_UNCONFIRMED",
  /** 새 단가 조건이 요구하는 약정 기간이다. */
  commitmentMonths: "COMMITMENT_MONTHS",
  /** GPU 가동률을 높이면 요청 대기 시간이 늘 수 있다. */
  utilizationIncreased: "UTILIZATION_INCREASED",
  /** 여유율을 낮추면 수요 증가에 대응할 용량이 줄어든다. */
  headroomReduced: "HEADROOM_REDUCED"
});

// src/domain/shared/missing-reasons.ts
function mergeMissingReasons(reasons) {
  const reasonCodes = [...new Set(reasons.map((reason) => reason.reasonCode))];
  const [onlyReasonCode] = reasonCodes;
  const merged = {
    reasonCode: reasonCodes.length === 1 && onlyReasonCode !== void 0 ? onlyReasonCode : COST_AGGREGATE_REASON.incompleteComponents,
    missingFields: Object.freeze([...new Set(reasons.flatMap((reason) => reason.missingFields))])
  };
  return Object.freeze(merged);
}

// src/domain/value-objects/cost-value.ts
var REASON_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;
function calculatedCost(value) {
  const cost = { status: "calculated", value };
  return Object.freeze(cost);
}
function unknownCost(reasonCode, missingFields, knownPartial) {
  assertReasonCode(reasonCode);
  const cost = {
    status: "unknown",
    reasonCode,
    missingFields: Object.freeze([...missingFields]),
    ...knownPartial === void 0 ? {} : { knownPartial }
  };
  return Object.freeze(cost);
}
function notApplicableCost(reasonCode) {
  assertReasonCode(reasonCode);
  const cost = { status: "not_applicable", reasonCode };
  return Object.freeze(cost);
}
function sumCosts(values) {
  if (values.length === 0) {
    return notApplicableCost(COST_AGGREGATE_REASON.noComponents);
  }
  const unknowns = values.filter((cost) => cost.status === "unknown");
  const knownTotal = addAll(values.flatMap(knownAmountOf));
  if (unknowns.length > 0) {
    const merged = mergeMissingReasons(unknowns);
    return unknownCost(merged.reasonCode, merged.missingFields, knownTotal);
  }
  if (knownTotal === void 0) {
    const notApplicables = values.filter((cost) => cost.status === "not_applicable");
    return notApplicableCost(
      commonReason(notApplicables, COST_AGGREGATE_REASON.allComponentsNotApplicable)
    );
  }
  return calculatedCost(knownTotal);
}
function rankByCost(entries) {
  const candidates = [];
  const excluded = [];
  for (const { key, cost } of entries) {
    if (cost.status === "calculated") {
      candidates.push({ key, amount: cost.value });
    } else {
      excluded.push({ key, cost });
    }
  }
  const ranked = [];
  candidates.toSorted((left, right) => left.amount.compare(right.amount)).forEach((candidate, index) => {
    const previous = ranked[index - 1];
    const tiesPrevious = previous !== void 0 && previous.amount.equals(candidate.amount);
    ranked.push({ ...candidate, rank: tiesPrevious ? previous.rank : index + 1 });
  });
  return { ranked, excluded };
}
function knownAmountOf(cost) {
  if (cost.status === "calculated") {
    return [cost.value];
  }
  if (cost.status === "unknown" && cost.knownPartial !== void 0) {
    return [cost.knownPartial];
  }
  return [];
}
function addAll(amounts) {
  const [first, ...rest] = amounts;
  return first === void 0 ? void 0 : rest.reduce((total, amount) => total.plus(amount), first);
}
function commonReason(costs, fallback) {
  const [first, ...rest] = costs;
  if (first === void 0 || rest.some((cost) => cost.reasonCode !== first.reasonCode)) {
    return fallback;
  }
  return first.reasonCode;
}
function assertReasonCode(reasonCode) {
  if (!REASON_CODE_PATTERN.test(reasonCode)) {
    throw new InvalidArgumentError(`사유 코드는 대문자 스네이크 표기여야 한다: '${reasonCode}'`);
  }
}

// src/application/enterprise/mappers/alternative.ts
function enterpriseCostFromDto(value) {
  const amount = (input) => Money.of(parseEnterpriseDecimal(input.amount), input.currency);
  return value.status === "calculated" ? calculatedCost(amount(value.value)) : value.status === "not_applicable" ? notApplicableCost(value.reasonCode) : unknownCost(
    value.reasonCode,
    value.missingFields,
    value.knownPartial === void 0 ? void 0 : amount(value.knownPartial)
  );
}
function enterpriseCostToDto(value) {
  const amount = (input) => ({ amount: input.amount.toString(), currency: input.currency });
  return value.status === "calculated" ? { status: "calculated", value: amount(value.value) } : value.status === "not_applicable" ? { status: "not_applicable", reasonCode: value.reasonCode } : {
    status: "unknown",
    reasonCode: value.reasonCode,
    missingFields: [...value.missingFields],
    ...value.knownPartial === void 0 ? {} : { knownPartial: amount(value.knownPartial) }
  };
}

// src/domain/enterprise/operating-model.ts
function assertOperatingIdentifier(value, field) {
  if (typeof value !== "string" || value.trim().length === 0 || value !== value.trim() || value.length > 200) {
    throw new InvalidInputError(field, "식별자는 공백 없이 1~200자여야 한다.");
  }
}
function nonnegativeOperatingDecimal(value, field) {
  const decimal = parseEnterpriseDecimal(value, field);
  if (decimal.isNegative()) throw new InvalidInputError(field, "원량은 0 이상이어야 한다.");
  return decimal;
}
function operatingFraction(value, field) {
  const fraction2 = nonnegativeOperatingDecimal(value, field);
  if (fraction2.compare(Decimal.ONE) > 0)
    throw new InvalidInputError(field, "비율은 0 이상 1 이하여야 한다.");
  return fraction2;
}
function assertAppliedEffectsOnce(effects) {
  const ids = /* @__PURE__ */ new Set();
  for (const effect of effects) {
    assertOperatingIdentifier(effect.effectId, "effectId");
    if (!["engine", "ledger", "operating_model"].includes(effect.appliedBy) || ids.has(effect.effectId)) {
      throw new InvalidInputError(
        "appliedEffectRefs",
        "같은 효과를 여러 계산 계층에 중복 적용할 수 없다."
      );
    }
    ids.add(effect.effectId);
  }
}

// src/domain/enterprise/decision-case.ts
function decisionTargetRevision(target) {
  switch (target.type) {
    case "service":
      return { entityId: target.serviceId, revisionId: target.serviceRevisionId };
    case "resource":
      return { entityId: target.resourceId, revisionId: target.resourceRevisionId };
    case "contract":
      return { entityId: target.contractId, revisionId: target.contractRevisionId };
    case "portfolio":
      return { entityId: target.portfolioId, revisionId: target.portfolioRevisionId };
    default:
      throw new InvalidInputError(
        "target.type",
        "서비스·자원·계약·포트폴리오 대상 유형이 필요하다."
      );
  }
}
function assertDecisionTarget(target, scope) {
  assertSameEnterpriseScope(scope, target);
  assertEnterpriseRevisionRef(decisionTargetRevision(target));
}
function assertDecisionCaseRevision(revision) {
  assertEnterpriseRevision(revision);
  assertSameEnterpriseScope(revision, revision);
  assertEnterpriseText(revision.name, "name", 100);
  assertEnterpriseText(revision.purpose, "purpose", 2e3);
  assertEnterpriseText(revision.ownerRole, "ownerRole");
  if (![
    "operating_model",
    "provider",
    "resource",
    "contract",
    "portfolio",
    "demand",
    "investment",
    "termination"
  ].includes(revision.decisionType) || !["draft", "reviewing", "closed"].includes(revision.state))
    throw new InvalidInputError("decisionType", "안건 유형과 상태가 유효해야 한다.");
  assertEnterprisePeriod(revision.period);
  if (!isCurrencyCode(revision.currency) || !["cash", "period_cost"].includes(revision.costBasis))
    throw new InvalidInputError("costBasis", "비교 통화와 현금·기간 원가 기준이 필요하다.");
  for (const field of [
    "baselineAlternativeRevisionId",
    "outcomeDefinitionRevisionId",
    "requirementRevisionId",
    "costBoundaryRevisionId",
    "reviewPolicyRevisionId"
  ])
    assertOptionalEnterpriseUuid(revision[field], field);
  assertUniqueEnterpriseUuids(revision.alternativeRevisionIds, "alternativeRevisionIds");
  if (revision.baselineAlternativeRevisionId !== null && !revision.alternativeRevisionIds.some(
    (id) => id.toLowerCase() === revision.baselineAlternativeRevisionId?.toLowerCase()
  ))
    throw new InvalidInputError(
      "baselineAlternativeRevisionId",
      "기준안은 고정 대안 목록에 있어야 한다."
    );
  if (revision.state !== "draft" && (revision.targets.length === 0 || revision.baselineAlternativeRevisionId === null || revision.alternativeRevisionIds.length < 2))
    throw new InvalidInputError(
      "alternativeRevisionIds",
      "검토 안건에는 대상·기준안과 2개 이상의 고정 대안이 필요하다."
    );
  const targetIds = /* @__PURE__ */ new Set();
  for (const target of revision.targets) {
    assertDecisionTarget(target, revision);
    const key = `${target.type}:${decisionTargetRevision(target).entityId.toLowerCase()}`;
    if (targetIds.has(key))
      throw new InvalidInputError("targets", "대상 자원을 중복 등록할 수 없다.");
    targetIds.add(key);
  }
  if (revision.deadline !== null) assertEnterpriseTimestamp(revision.deadline, "deadline");
  const constraintIds = /* @__PURE__ */ new Set();
  for (const constraint of revision.constraints) {
    if (constraint.kind === "budget" ? constraint.costScope !== void 0 && !["full_tca", "direct_only"].includes(constraint.costScope) : Object.hasOwn(constraint, "costScope"))
      throw new InvalidInputError(
        "constraint.costScope",
        "비용 범위는 예산 제약에만 지정할 수 있다."
      );
    assertEnterpriseUuid(constraint.id, "constraint.id");
    if (constraintIds.has(constraint.id.toLowerCase()) || !["budget", "human_minutes", "quality"].includes(constraint.kind) || !["lte", "gte"].includes(constraint.operator) || typeof constraint.required !== "boolean")
      throw new InvalidInputError("constraints", "제약 유형·연산과 중복 없는 식별자가 필요하다.");
    constraintIds.add(constraint.id.toLowerCase());
    if (constraint.kind === "quality")
      operatingFraction(constraint.threshold, "constraint.threshold");
    else nonnegativeOperatingDecimal(constraint.threshold, "constraint.threshold");
  }
}

// src/domain/enterprise/public-evidence-selection.ts
function object(value, keys) {
  if (value === null || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some((key) => !keys.includes(key)))
    throw new InvalidInputError("publicEvidenceTransfer", "허용한 고정 참조 필드만 필요합니다.");
}
function text(value) {
  if (typeof value !== "string" || value.length < 1 || value.length > 500 || /[\u0000-\u001f]/.test(value))
    throw new InvalidInputError(
      "publicEvidenceTransfer",
      "고정 참조는 제어 문자가 없는 문자열이어야 합니다."
    );
}
function hash(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value))
    throw new InvalidInputError("publicEvidenceTransfer", "SHA-256 고정 해시가 필요합니다.");
}
function assertPublicEvidenceTransfer(value) {
  object(value, [
    "format",
    "version",
    "selection",
    "selectionHash",
    "previewHash",
    "referenceManifestHash"
  ]);
  if (value.format !== "token-supply-chain-evidence-transfer" || value.version !== 1)
    throw new InvalidInputError("publicEvidenceTransfer", "지원하는 전달 형식과 버전이 필요합니다.");
  hash(value.selectionHash);
  hash(value.previewHash);
  hash(value.referenceManifestHash);
  const selection = value.selection;
  if (selection.kind === "model_endpoint") {
    object(selection, ["kind", "performance", "catalog"]);
    object(selection.performance, ["sourceKey", "snapshotId", "snapshotHash"]);
    object(selection.catalog, ["releaseId", "modelId", "sourceOptionId", "priceRevisionId"]);
    if (!["epoch", "artificial-analysis"].includes(selection.performance.sourceKey))
      throw new InvalidInputError("sourceKey", "지원하는 공개 성능 출처가 필요합니다.");
    hash(selection.performance.snapshotHash);
    text(selection.performance.snapshotId);
    Object.values(selection.catalog).forEach(text);
  } else if (selection.kind === "gpu_recipe") {
    object(selection, ["kind", "benchmark", "price"]);
    object(selection.benchmark, [
      "snapshotId",
      "contentHash",
      "modelKey",
      "scenarioId",
      "precision",
      "hardwareId",
      "curveId"
    ]);
    hash(selection.benchmark.contentHash);
    Object.values(selection.benchmark).forEach(text);
    if (selection.price !== null) {
      object(selection.price, ["catalogId", "entryId"]);
      Object.values(selection.price).forEach(text);
    }
  } else
    throw new InvalidInputError(
      "selection.kind",
      "공개 모델 endpoint 또는 GPU recipe가 필요합니다."
    );
}

// src/domain/enterprise/alternative.ts
function assertFixedEvaluationRunRef(ref) {
  if (ref.kind === "calculation_run") {
    assertEnterpriseUuid(ref.calculationRunId, "calculationRunId");
    assertEnterpriseUuid(ref.scenarioRevisionId, "scenarioRevisionId");
    const bindings = ref.classificationBindingRevisionIds ?? [];
    const ids = /* @__PURE__ */ new Set();
    for (const id of bindings) {
      assertEnterpriseUuid(id, "classificationBindingRevisionIds");
      if (ids.has(id.toLowerCase()))
        throw new InvalidInputError(
          "classificationBindingRevisionIds",
          "분류 근거 개정을 중복 참조할 수 없다."
        );
      ids.add(id.toLowerCase());
    }
  } else if (ref.kind === "economic_evaluation_run")
    assertEnterpriseUuid(ref.economicEvaluationRunId, "economicEvaluationRunId");
  else
    throw new InvalidInputError(
      "execution.kind",
      "과거 계산 실행 또는 경제성 평가 실행을 명시해야 한다."
    );
  if (!/^[a-f0-9]{64}$/.test(ref.resultHash))
    throw new InvalidInputError("resultHash", "고정 실행의 SHA-256 결과 해시가 필요하다.");
}
function assertEnterpriseCostValue(cost, currency) {
  if (cost.status === "calculated") {
    if (!(cost.value instanceof Money) || cost.value.currency !== currency)
      throw new InvalidInputError("cost.currency", "금액은 선언한 비교 통화와 같아야 한다.");
  } else if (cost.status === "unknown") {
    if (!/^[A-Z][A-Z0-9_]*$/.test(cost.reasonCode) || !Array.isArray(cost.missingFields))
      throw new InvalidInputError("cost", "미확인 사유와 누락 항목이 필요하다.");
    if (cost.knownPartial !== void 0 && (!(cost.knownPartial instanceof Money) || cost.knownPartial.currency !== currency))
      throw new InvalidInputError("cost.knownPartial", "부분합은 비교 통화의 금액이어야 한다.");
  } else if (cost.status !== "not_applicable" || !/^[A-Z][A-Z0-9_]*$/.test(cost.reasonCode))
    throw new InvalidInputError("cost.status", "비용의 상태와 사유가 유효해야 한다.");
}
function sameEnterprisePeriod(left, right) {
  return left.timeZone === right.timeZone && Date.parse(left.start) === Date.parse(right.start) && Date.parse(left.end) === Date.parse(right.end);
}
function assertAlternativeRevision(alternative) {
  if (alternative.publicEvidenceTransfer !== void 0)
    assertPublicEvidenceTransfer(alternative.publicEvidenceTransfer);
  assertEnterpriseRevision(alternative);
  assertSameEnterpriseScope(alternative, alternative);
  assertEnterpriseUuid(alternative.caseRevisionId, "caseRevisionId");
  assertEnterpriseText(alternative.name, "name", 100);
  assertEnterprisePeriod(alternative.period);
  if (!isCurrencyCode(alternative.currency) || ![
    "status_quo",
    "human",
    "saas",
    "api",
    "managed",
    "self_hosted",
    "hybrid",
    "reduce",
    "terminate",
    "defer"
  ].includes(alternative.changeType) || !["direct_only", "full_tca", "unknown"].includes(alternative.costCoverage))
    throw new InvalidInputError("alternative", "대안의 변경 방식·비용 범위·통화가 유효해야 한다.");
  assertOptionalEnterpriseUuid(
    alternative.outcomeDefinitionRevisionId,
    "outcomeDefinitionRevisionId"
  );
  assertOptionalEnterpriseUuid(alternative.requirementRevisionId, "requirementRevisionId");
  if (alternative.qualityRatio !== null) operatingFraction(alternative.qualityRatio, "qualityRatio");
  if (typeof alternative.syntheticDependency !== "boolean")
    throw new InvalidInputError("syntheticDependency", "합성 의존을 명시해야 한다.");
  alternative.missingCostFields.forEach((field) => assertEnterpriseText(field, "missingCostFields"));
  for (const assumption of alternative.assumptions) {
    assertEnterpriseText(assumption.field, "assumption.field");
    assertEnterpriseText(assumption.statement, "assumption.statement", 2e3);
  }
  alternative.evidence.forEach((ref) => assertEnterpriseEvidenceRef(ref, alternative));
  if (alternative.workloadResultBindings !== void 0) {
    if (alternative.workloadResultBindings.length > 100)
      throw new InvalidInputError("workloadResultBindings", "등록 결과 참조는 100개 이하입니다.");
    const seen = /* @__PURE__ */ new Set();
    for (const binding of alternative.workloadResultBindings) {
      assertWorkloadResultBinding(binding, alternative);
      const key = `${binding.result.kind}:${binding.result.revisionId.toLowerCase()}`;
      if (seen.has(key) || binding.definitionRevisionId.toLowerCase() !== alternative.outcomeDefinitionRevisionId?.toLowerCase() || binding.requirementRevisionId.toLowerCase() !== alternative.requirementRevisionId?.toLowerCase() || !sameEnterprisePeriod(binding.period, alternative.period))
        throw new InvalidInputError(
          "workloadResultBindings",
          "같은 정의·요구·기간의 중복 없는 결과 참조가 필요합니다."
        );
      seen.add(key);
    }
  }
  if (alternative.outcome.status === "calculated") {
    const outcome = alternative.outcome;
    assertEnterpriseQuantity(outcome.quantity);
    assertEnterpriseUuid(outcome.definitionRevisionId, "outcome.definitionRevisionId");
    if (outcome.definitionRevisionId.toLowerCase() !== alternative.outcomeDefinitionRevisionId?.toLowerCase() || !sameEnterprisePeriod(outcome.quantity.period, alternative.period) || !["item", "request"].includes(outcome.quantity.unit) || typeof outcome.cohortComplete !== "boolean" || !["joint_quality_slo", "completion", "draft_acceptance"].includes(outcome.measurementKind) || !["assumed", "observed"].includes(outcome.confidence))
      throw new InvalidInputError(
        "outcome",
        "결과는 같은 정의·기간과 명시적 완료 정책을 사용해야 한다."
      );
  } else if (!["unknown", "not_applicable"].includes(alternative.outcome.status) || !/^[A-Z][A-Z0-9_]*$/.test(alternative.outcome.reasonCode))
    throw new InvalidInputError("outcome", "결과 분모의 미확인·적용 불가 사유가 필요하다.");
  const componentIds = /* @__PURE__ */ new Set();
  const lineIds = /* @__PURE__ */ new Set();
  const eventBases = /* @__PURE__ */ new Set();
  const includedEvents = /* @__PURE__ */ new Set();
  const lines = [];
  const effects = [];
  let syntheticDependency = false;
  for (const component of alternative.components) {
    assertEnterpriseUuid(component.id, "component.id");
    if (componentIds.has(component.id.toLowerCase()))
      throw new InvalidInputError("components", "구성 요소를 중복 참조할 수 없다.");
    componentIds.add(component.id.toLowerCase());
    assertEnterprisePeriod(component.period);
    if (Date.parse(component.period.start) < Date.parse(alternative.period.start) || Date.parse(component.period.end) > Date.parse(alternative.period.end) || component.period.timeZone !== alternative.period.timeZone)
      throw new InvalidInputError(
        "component.period",
        "구성 요소는 대안의 비교 기간 안에 있어야 한다."
      );
    if (component.target !== null) assertDecisionTarget(component.target, alternative);
    if (component.execution !== null) assertFixedEvaluationRunRef(component.execution);
    if (component.humanMinutes !== null)
      nonnegativeOperatingDecimal(component.humanMinutes, "humanMinutes");
    effects.push(...component.appliedEffectRefs);
    for (const line of component.costLines) {
      assertEnterpriseUuid(line.id, "line.id");
      assertEnterpriseUuid(line.economicEventId, "economicEventId");
      assertEnterpriseText(line.sourceLineKey, "sourceLineKey");
      assertOptionalEnterpriseUuid(line.includedInEconomicEventId, "includedInEconomicEventId");
      assertEnterprisePeriod(line.period);
      if (!sameEnterprisePeriod(line.period, component.period) || !ENTERPRISE_RECOGNITION_BASES.includes(line.recognitionBasis) || !["included", "excluded", "unknown"].includes(line.inclusion))
        throw new InvalidInputError("costLines", "비용 표현의 기간·인식·포함 관계가 유효해야 한다.");
      if (line.inclusion === "excluded")
        assertEnterpriseText(line.exclusionReason ?? "", "exclusionReason");
      assertEnterpriseCostValue(line.cost, alternative.currency);
      assertEnterpriseProvenance(line.provenance);
      syntheticDependency ||= line.provenance.syntheticDependency;
      if (lineIds.has(line.id.toLowerCase()))
        throw new InvalidInputError("costLines", "원천 비용 행을 중복 포함할 수 없다.");
      lineIds.add(line.id.toLowerCase());
      const key = `${line.recognitionBasis}:${line.economicEventId.toLowerCase()}`;
      if (line.inclusion !== "excluded" && eventBases.has(key))
        throw new InvalidInputError(
          "economicEventId",
          "같은 원천 사건의 같은 비용 표현을 여러 구성에 합산할 수 없다."
        );
      if (line.inclusion !== "excluded") eventBases.add(key);
      if (line.inclusion === "included") includedEvents.add(key);
      lines.push(line);
    }
  }
  assertAppliedEffectsOnce(effects);
  for (const line of lines) {
    if (line.inclusion === "included" && line.includedInEconomicEventId !== null && includedEvents.has(`${line.recognitionBasis}:${line.includedInEconomicEventId.toLowerCase()}`))
      throw new InvalidInputError(
        "includedInEconomicEventId",
        "포함 부모 비용과 자식 비용을 동시에 더할 수 없다."
      );
  }
  if (syntheticDependency && !alternative.syntheticDependency)
    throw new InvalidInputError(
      "syntheticDependency",
      "합성 입력의 의존 표시를 대안에서 제거할 수 없다."
    );
}

// src/domain/enterprise/decision-evaluation.ts
var ENTERPRISE_DECISION_ENGINE_VERSION = "enterprise-decision-1.0.0";
function comparison(caseRevision, alternative, baseline) {
  const differences = [];
  if (!sameEnterprisePeriod(caseRevision.period, alternative.period))
    differences.push("PERIOD_DIFFERENT");
  if (caseRevision.currency !== alternative.currency) differences.push("CURRENCY_DIFFERENT");
  if (caseRevision.outcomeDefinitionRevisionId !== alternative.outcomeDefinitionRevisionId)
    differences.push("OUTCOME_DEFINITION_DIFFERENT");
  if (caseRevision.requirementRevisionId !== alternative.requirementRevisionId)
    differences.push("REQUIREMENT_DIFFERENT");
  if (!sameEnterprisePeriod(caseRevision.period, baseline.period))
    differences.push("BASELINE_PERIOD_DIFFERENT");
  if (caseRevision.outcomeDefinitionRevisionId !== baseline.outcomeDefinitionRevisionId || caseRevision.requirementRevisionId !== baseline.requirementRevisionId)
    differences.push("BASELINE_DEFINITION_DIFFERENT");
  if (baseline.costCoverage !== "unknown" && alternative.costCoverage !== "unknown" && baseline.costCoverage !== alternative.costCoverage)
    differences.push("COST_SCOPE_DIFFERENT");
  let providerScopeUnconfirmed = false;
  if (caseRevision.decisionType === "provider") {
    const supportScope = (value) => {
      const read = (field) => {
        const entries = value.assumptions.filter((assumption) => assumption.field === field);
        if (entries.length !== 1) return null;
        const statement = entries[0].statement.trim();
        return statement.length === 0 || /^(?:unknown|unconfirmed|unspecified|미확인|미정|\?)$/i.test(statement) ? null : statement;
      };
      const supportPlan = read("supportPlan");
      const includedServiceIds = read("includedServiceIds");
      return supportPlan === null || includedServiceIds === null ? null : { supportPlan, includedServiceIds };
    };
    const scope = supportScope(alternative), baselineScope = supportScope(baseline);
    providerScopeUnconfirmed = scope === null || baselineScope === null;
    if (scope && baselineScope) {
      if (scope.supportPlan !== baselineScope.supportPlan)
        differences.push("PROVIDER_SUPPORT_SCOPE_DIFFERENT");
      if (scope.includedServiceIds !== baselineScope.includedServiceIds)
        differences.push("PROVIDER_INCLUDED_SERVICES_DIFFERENT");
    }
  }
  const outcome = alternative.outcome;
  if (outcome.status === "calculated" && baseline.outcome.status === "calculated" && (outcome.quantity.populationId !== baseline.outcome.quantity.populationId || outcome.quantity.unit !== baseline.outcome.quantity.unit || outcome.measurementKind !== baseline.outcome.measurementKind))
    differences.push("DENOMINATOR_DIFFERENT");
  if (differences.length > 0) return { status: "different", differences };
  if (providerScopeUnconfirmed)
    return { status: "unknown", differences: ["PROVIDER_SUPPORT_SCOPE_UNCONFIRMED"] };
  if (caseRevision.requirementRevisionId === null || caseRevision.outcomeDefinitionRevisionId === null || outcome.status !== "calculated" || !outcome.cohortComplete || baseline.outcome.status !== "calculated" || !baseline.outcome.cohortComplete || baseline.costCoverage === "unknown" || alternative.costCoverage === "unknown")
    return { status: "unknown", differences: ["COMPARISON_SCOPE_UNCONFIRMED"] };
  return {
    status: outcome.confidence === "assumed" || alternative.assumptions.length > 0 ? "assumed" : "exact",
    differences: []
  };
}
function costsOf(alternative) {
  const entries = alternative.components.flatMap((component) => component.costLines);
  const costs = {};
  for (const basis of ENTERPRISE_RECOGNITION_BASES) {
    const lines = entries.filter((line) => line.recognitionBasis === basis);
    costs[basis] = lines.length === 0 ? unknownCost("COST_SCOPE_UNCONFIRMED", [basis]) : sumCosts(
      lines.map(
        (line) => line.inclusion === "excluded" ? notApplicableCost("COST_EXCLUDED") : line.inclusion === "unknown" ? unknownCost("INCLUSION_UNCONFIRMED", [line.sourceLineKey]) : line.cost
      )
    );
  }
  return costs;
}
function constraintsOf(constraints, totalCost, humanMinutes, qualityRatio, costCoverage, hasCostBoundary, periodComparable) {
  return constraints.map((constraint) => {
    const value = constraint.kind === "budget" ? totalCost.status === "calculated" && periodComparable && costCoverage === (constraint.costScope ?? "full_tca") && ((constraint.costScope ?? "full_tca") !== "full_tca" || hasCostBoundary) ? totalCost.value.amount : null : constraint.kind === "human_minutes" ? humanMinutes : qualityRatio === null ? null : parseEnterpriseDecimal(qualityRatio);
    if (value === null)
      return { constraintId: constraint.id, status: "undetermined", required: constraint.required };
    const compare = value.compare(parseEnterpriseDecimal(constraint.threshold));
    return {
      constraintId: constraint.id,
      status: (constraint.operator === "lte" ? compare <= 0 : compare >= 0) ? "satisfied" : "violated",
      required: constraint.required
    };
  });
}
function evaluateDecisionCase(caseRevision, alternatives) {
  assertDecisionCaseRevision(caseRevision);
  if (caseRevision.baselineAlternativeRevisionId === null || alternatives.length !== caseRevision.alternativeRevisionIds.length)
    throw new InvalidInputError("alternatives", "고정 기준안과 대안 목록 전체가 필요하다.");
  const alternativeIds = /* @__PURE__ */ new Set();
  for (const alternative of alternatives) {
    assertAlternativeRevision(alternative);
    assertSameEnterpriseScope(caseRevision, alternative);
    if (alternative.caseRevisionId.toLowerCase() !== caseRevision.id.toLowerCase() || !caseRevision.alternativeRevisionIds.some(
      (id) => id.toLowerCase() === alternative.id.toLowerCase()
    ) || alternativeIds.has(alternative.id.toLowerCase()))
      throw new InvalidInputError(
        "alternatives",
        "대안은 같은 안건의 중복 없는 고정 개정이어야 한다."
      );
    alternativeIds.add(alternative.id.toLowerCase());
    if (alternative.currency !== caseRevision.currency)
      throw new InvalidInputError("currency", "다른 통화의 대안에는 고정 환산 정책이 필요하다.");
    for (const component of alternative.components) {
      if (component.target !== null && !caseRevision.targets.some(
        (target) => target.type === component.target?.type && decisionTargetRevision(target).revisionId.toLowerCase() === decisionTargetRevision(component.target).revisionId.toLowerCase()
      ))
        throw new InvalidInputError(
          "component.target",
          "구성의 대상 개정은 안건의 고정 대상에 포함돼야 한다."
        );
    }
  }
  const baseline = alternatives.find(
    (alternative) => alternative.id.toLowerCase() === caseRevision.baselineAlternativeRevisionId?.toLowerCase()
  );
  if (!baseline)
    throw new InvalidInputError("baselineAlternativeRevisionId", "기준안의 고정 개정이 없다.");
  const ordered = caseRevision.alternativeRevisionIds.map(
    (id) => alternatives.find((alternative) => alternative.id.toLowerCase() === id.toLowerCase())
  );
  const baselineCostKnown = baseline.costCoverage !== "unknown" && baseline.missingCostFields.length === 0 && costsOf(baseline)[caseRevision.costBasis].status === "calculated";
  const alternativeResults = ordered.map((alternative) => {
    const costs = costsOf(alternative);
    let totalCost = costs[caseRevision.costBasis];
    const missingFields = [...alternative.missingCostFields];
    if (alternative.costCoverage === "unknown") missingFields.push("costCoverage");
    if (alternative.costCoverage === "unknown" && totalCost.status === "calculated")
      totalCost = unknownCost("COST_SCOPE_UNCONFIRMED", ["costCoverage"], totalCost.value);
    if (totalCost.status === "unknown")
      missingFields.push(
        ...totalCost.missingFields.length === 0 ? ["totalCost"] : totalCost.missingFields
      );
    if (alternative.missingCostFields.length > 0 && totalCost.status === "calculated")
      totalCost = unknownCost("COST_FIELDS_MISSING", alternative.missingCostFields, totalCost.value);
    const comparability = comparison(caseRevision, alternative, baseline);
    const minuteValues = alternative.components.map((component) => component.humanMinutes);
    const knownPartialHumanMinutes = minuteValues.reduce(
      (sum, value) => value === null ? sum : sum.plus(parseEnterpriseDecimal(value)),
      Decimal.ZERO
    );
    const humanMinutes = minuteValues.length === 0 || minuteValues.some((value) => value === null) ? null : knownPartialHumanMinutes;
    if (humanMinutes === null) missingFields.push("humanMinutes");
    const comparable = comparability.status === "exact" || comparability.status === "assumed";
    const fullTca = alternative.costCoverage === "full_tca" && caseRevision.costBoundaryRevisionId !== null && totalCost.status === "calculated" && missingFields.length === 0 && comparable;
    let unitCost = unknownCost("OUTCOME_COST_UNCONFIRMED", ["outcome", "costBoundary"]);
    if (fullTca && alternative.outcome.status === "calculated" && alternative.outcome.cohortComplete) {
      const quantity = parseEnterpriseDecimal(alternative.outcome.quantity.value);
      unitCost = quantity.isZero() ? unknownCost("ZERO_OUTCOME_DENOMINATOR", ["outcome.quantity"]) : totalCost.status === "calculated" ? calculatedCost(totalCost.value.dividedBy(quantity)) : unitCost;
    } else if (alternative.outcome.status === "not_applicable")
      unitCost = notApplicableCost(alternative.outcome.reasonCode);
    if (alternative.outcome.status !== "calculated" || !alternative.outcome.cohortComplete)
      missingFields.push("outcome");
    const constraintResults = constraintsOf(
      caseRevision.constraints,
      totalCost,
      humanMinutes,
      alternative.qualityRatio,
      alternative.costCoverage,
      caseRevision.costBoundaryRevisionId !== null,
      sameEnterprisePeriod(caseRevision.period, alternative.period)
    );
    for (const constraint of constraintResults) {
      if (constraint.required && constraint.status === "undetermined")
        missingFields.push(`constraint:${constraint.constraintId}`);
    }
    return {
      alternativeRevisionId: alternative.id,
      costs,
      totalCost,
      totalCostScope: alternative.costCoverage,
      humanMinutes,
      knownPartialHumanMinutes,
      unitCost,
      comparability,
      completeness: {
        status: missingFields.length === 0 ? "complete" : "partial",
        missingFields: [...new Set(missingFields)].sort()
      },
      constraintResults,
      claimEligibility: {
        directCostComparison: comparable && baselineCostKnown && totalCost.status === "calculated",
        fullTca,
        realizedRoi: false
      }
    };
  });
  return {
    organizationId: caseRevision.organizationId,
    dataMode: caseRevision.dataMode,
    syntheticDependency: ordered.some((alternative) => alternative.syntheticDependency),
    inputManifest: {
      engineVersion: ENTERPRISE_DECISION_ENGINE_VERSION,
      caseRevisionId: caseRevision.id,
      casePayloadHash: caseRevision.payloadHash,
      baselineAlternativeRevisionId: baseline.id,
      alternativeRevisions: ordered.map((alternative) => ({
        id: alternative.id,
        payloadHash: alternative.payloadHash,
        components: alternative.components.map((component) => ({
          id: component.id,
          target: component.target === null ? null : { ...component.target },
          execution: component.execution === null ? null : { ...component.execution },
          economicEventIds: [
            ...new Set(component.costLines.map((line) => line.economicEventId))
          ].sort()
        }))
      })),
      outcomeDefinitionRevisionId: caseRevision.outcomeDefinitionRevisionId,
      requirementRevisionId: caseRevision.requirementRevisionId,
      costBoundaryRevisionId: caseRevision.costBoundaryRevisionId,
      reviewPolicyRevisionId: caseRevision.reviewPolicyRevisionId
    },
    alternativeResults,
    completeness: alternativeResults.every((result) => result.completeness.status === "complete") ? "complete" : "partial"
  };
}

// src/domain/enterprise/workload-requirement.ts
function assessWorkloadCandidate(checks) {
  const conditions = [
    "quality",
    "slo",
    "capability",
    "policy"
  ];
  for (const check2 of checks) {
    if (!conditions.includes(check2.condition) || !["pass", "fail", "unknown"].includes(check2.state) || !["documented", "observed", "synthetic", "unknown"].includes(check2.basis))
      throw new InvalidInputError("checks", "조건 판정과 근거 성격을 따로 명시해야 합니다.");
    assertEnterpriseText(check2.reason, "checks.reason", 2e3);
  }
  const missingConditions = conditions.filter(
    (condition) => !checks.some((check2) => check2.condition === condition)
  );
  const status = checks.some((check2) => check2.state === "fail") ? "excluded" : missingConditions.length || checks.some((check2) => check2.state === "unknown" || check2.basis === "unknown") ? "pending_validation" : "eligible";
  return {
    status,
    executionEligible: status === "eligible",
    checks: checks.map((check2) => ({ ...check2 })),
    missingConditions
  };
}

// src/domain/goodput/validation.ts
function nonNegative(value, field) {
  const parsed = parseEnterpriseDecimal(value, field);
  if (parsed.isNegative()) throw new InvalidInputError(field, "0 이상의 값이 필요합니다.");
  return parsed;
}
function fraction(value, field) {
  const parsed = nonNegative(value, field);
  if (parsed.compare(Decimal.ONE) > 0)
    throw new InvalidInputError(field, "비율은 0~1이어야 합니다.");
  return parsed;
}
function integer(value, field, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum)
    throw new InvalidInputError(field, "허용 범위의 정수가 필요합니다.");
  return value;
}
function text2(value, field) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 200)
    throw new InvalidInputError(field, "200자 이하의 식별자가 필요합니다.");
}

// src/domain/goodput/throughput.ts
var LOSS_DIMENSIONS = [
  "demand_idle",
  "scheduling",
  "outage",
  "restart",
  "checkpoint",
  "network",
  "memory",
  "SLO_rejection",
  "quality_rejection"
];
function units(value) {
  const [whole, part = ""] = value.toString().split(".");
  return BigInt(whole) * 1000000000000n + BigInt(part.padEnd(12, "0"));
}
var ceilDiv = (value, divisor) => (value + divisor - 1n) / divisor;
function sizeProvisionedCapacity(input) {
  integer(input.rentalUnit, "rentalUnit", 1);
  const minimum = integer(input.minimumCommittedChips ?? 0, "minimumCommittedChips");
  if (input.demand.isNegative() || input.perChipQuantity.isNegative())
    throw new InvalidInputError("capacity", "수요와 용량은 0 이상이어야 합니다.");
  if (input.perChipQuantity.isZero() && input.demand.isPositive())
    return { status: "unknown", reasonCode: "ZERO_CAPACITY" };
  const requiredChips = input.demand.isZero() ? 0n : ceilDiv(units(input.demand), units(input.perChipQuantity));
  const reserved = requiredChips > BigInt(minimum) ? requiredChips : BigInt(minimum);
  const provisionedChips = ceilDiv(reserved, BigInt(input.rentalUnit)) * BigInt(input.rentalUnit);
  return {
    status: "calculated",
    requiredChips,
    provisionedChips,
    unassignedChips: provisionedChips - requiredChips
  };
}

// src/domain/goodput/tail-latency.ts
var nanosecondsPerUnit = {
  s: 1000000000n,
  ms: 1000000n,
  us: 1000n,
  ns: 1n
};
function assertObject(value, field) {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new InvalidInputError(field, "명시적인 입력 객체가 필요하다.");
}
function assertRowRef(row, field) {
  assertObject(row, field);
  text2(row.rowId, field + ".rowId");
  if (row.rowId !== row.rowId.trim())
    throw new InvalidInputError(field + ".rowId", "행 ID의 앞뒤 공백은 허용하지 않는다.");
  if (typeof row.rawRowHash !== "string" || !/^[0-9a-f]{64}$/.test(row.rawRowHash))
    throw new InvalidInputError(field + ".rawRowHash", "소문자 SHA-256 원시 행 해시가 필요하다.");
}
function exactNanoseconds(value, field) {
  assertObject(value, field);
  if (!["s", "ms", "us", "ns"].includes(value.unit))
    throw new InvalidInputError(field + ".unit", "s·ms·us·ns의 명시적인 지연 단위가 필요하다.");
  const normalized = nonNegative(value.value, field + ".value").toString();
  const [whole, fraction2 = ""] = normalized.split(".");
  return {
    numerator: BigInt(whole + fraction2) * nanosecondsPerUnit[value.unit],
    denominator: 10n ** BigInt(fraction2.length)
  };
}
function assertMetric(value, kind, row) {
  if (value === null) return;
  const field = kind + "P99";
  assertObject(value, field);
  if (value.kind !== kind)
    throw new InvalidInputError(field + ".kind", "지연 항목과 측정 종류가 일치해야 한다.");
  if (value.statistic !== "p99")
    throw new InvalidInputError(field + ".statistic", "평균·중앙값 대신 실제 p99가 필요하다.");
  text2(value.sourceField, field + ".sourceField");
  const endings = ["/p99_" + kind, "/" + kind + "_p99", "/" + kind + "/p99"];
  if (!value.sourceField.startsWith("/") || !endings.some(
    (ending) => value.sourceField.endsWith(ending) || value.sourceField.endsWith(ending + "_" + value.unit)
  ) || /(?:^|[\/_.-])(?:mean|avg|average|median|p50|p90|p95)(?:$|[\/_.-])/.test(value.sourceField))
    throw new InvalidInputError(
      field + ".sourceField",
      "해당 p99 원시 필드가 필요하며 평균·TPOT 등 다른 지표로 대체할 수 없다."
    );
  assertRowRef(value.row, field + ".row");
  if (value.row.rowId !== row.rowId || value.row.rawRowHash !== row.rawRowHash)
    throw new InvalidInputError(field + ".row", "두 지연은 같은 원시 행 ID와 해시여야 한다.");
  exactNanoseconds(value, field);
}
function check(kind, metric, limit, row) {
  const evidence = {
    kind,
    row: { ...row },
    sourceField: metric?.sourceField ?? null,
    measured: metric === null ? null : { statistic: metric.statistic, value: metric.value, unit: metric.unit },
    limit: { value: limit.value, unit: limit.unit }
  };
  if (metric === null) return { ...evidence, status: "undetermined", reasonCode: "P99_MISSING" };
  const measured = exactNanoseconds(metric, kind + "P99");
  const threshold = exactNanoseconds(limit, "limits." + kind);
  return measured.numerator * threshold.denominator <= threshold.numerator * measured.denominator ? { ...evidence, status: "satisfied", reasonCode: "P99_WITHIN_LIMIT" } : { ...evidence, status: "violated", reasonCode: "P99_LIMIT_EXCEEDED" };
}
function evaluateTailLatency(row, limits) {
  assertRowRef(row, "row");
  assertObject(limits, "limits");
  exactNanoseconds(limits.ttft, "limits.ttft");
  exactNanoseconds(limits.itl, "limits.itl");
  assertMetric(row.ttftP99, "ttft", row);
  assertMetric(row.itlP99, "itl", row);
  const ref = { rowId: row.rowId, rawRowHash: row.rawRowHash };
  const ttft = check("ttft", row.ttftP99, limits.ttft, ref);
  const itl = check("itl", row.itlP99, limits.itl, ref);
  const statuses = [ttft.status, itl.status];
  return {
    engineVersion: "goodput-tail-latency-v1",
    status: statuses.includes("violated") ? "violated" : statuses.includes("undetermined") ? "undetermined" : "satisfied",
    row: ref,
    checks: { ttft, itl }
  };
}

// src/domain/enterprise/supply-chain-capacity.ts
function evaluateSupplyChainCapacity(input) {
  assertBasis(input.basis);
  const demand = nonNegative(input.demand, "demand");
  const hours = nonNegative(input.hours, "hours");
  const periodHours = Decimal.fromInteger(
    Date.parse(input.basis.period.end) - Date.parse(input.basis.period.start)
  ).dividedBy(Decimal.fromInteger(36e5));
  if (!hours.isPositive() || hours.compare(periodHours) > 0) invalid("hours");
  if (input.deadlineRequirement !== null) {
    if (!["p95", "p99", "maximum"].includes(input.deadlineRequirement.statistic) || !nonNegative(input.deadlineRequirement.limitMs, "limitMs").isPositive())
      invalid("deadlineRequirement");
  }
  if (!Array.isArray(input.alternatives) || input.alternatives.length === 0) invalid("alternatives");
  const ids = /* @__PURE__ */ new Set();
  const alternatives = input.alternatives.map((alternative) => {
    text2(alternative.id, "alternative.id");
    if (ids.has(alternative.id) || !["realtime", "batch", "flex", "reserve", "fallback"].includes(alternative.mode))
      invalid("alternative");
    ids.add(alternative.id);
    const checks = assessWorkloadCandidate(alternative.checks);
    const sizing = sizeCapacity(input, alternative.capacity, demand, hours);
    const allocation = evaluateAllocation(input, alternative.capacity, sizing);
    const deadline = evaluateDeadline(input, alternative.deadline);
    let technicalTail = null;
    let technicalTailState = "not_applicable";
    if (alternative.technicalTail !== null) {
      assertBasis(alternative.technicalTail.basis);
      if (sameBasis(input.basis, alternative.technicalTail.basis) && directBasis(input.basis) && directBasis(alternative.technicalTail.basis)) {
        technicalTail = evaluateTailLatency(
          alternative.technicalTail.row,
          alternative.technicalTail.limits
        );
        technicalTailState = technicalTail.status === "satisfied" ? "pass" : technicalTail.status === "violated" ? "fail" : "unknown";
      } else technicalTailState = "unknown";
    }
    const knownFailure = checks.status === "excluded" || alternative.capacity?.recipeFits === false || allocation.state === "fail" || deadline.state === "fail" || technicalTailState === "fail";
    const unknown = checks.status === "pending_validation" || sizing.status === "unknown" || allocation.state === "unknown" || deadline.state === "unknown" || technicalTailState === "unknown";
    const eligibility = knownFailure ? "excluded" : unknown ? "pending_validation" : "eligible";
    const primaryDomains = domainKeys(alternative.failureDomainKeys);
    const reserveDomains = domainKeys(alternative.reserveFailureDomainKeys);
    return {
      id: alternative.id,
      mode: alternative.mode,
      eligibility,
      executionEligible: eligibility === "eligible",
      sizing,
      allocation,
      deadline,
      technicalTail,
      technicalTailState,
      // 등록된 공통 기반만 알 수 있습니다. 다른 이름이나 기반 부재는 독립성의 증거가 아닙니다.
      recovery: {
        independence: "not_established",
        commonFailureDomains: primaryDomains.filter((key) => reserveDomains.includes(key))
      }
    };
  });
  return { requiresCurrentAccessCheck: true, inputManifest: structuredClone(input), alternatives };
}
function invalid(field) {
  throw new InvalidInputError(field, "등록된 동일 기준과 명시한 공급 조건이 필요합니다.");
}
function assertBasis(basis) {
  assertObservationContext(basis);
  for (const field of ["modelKey", "engineKey", "precisionKey"]) text2(basis[field], field);
  for (const field of ["definitionRevisionId", "requirementRevisionId"])
    assertEnterpriseUuid(basis[field], field);
  for (const field of ["definitionHash", "requirementHash"])
    assertWorkloadHash(basis[field], field);
  integer(basis.inputTokens, "inputTokens");
  integer(basis.outputTokens, "outputTokens");
  integer(basis.concurrency, "concurrency", 1);
  const binding = basis.resultBinding;
  if (!["dataset", "fact", "evidence"].includes(binding.result.kind) || !["direct", "related", "incompatible", "unknown"].includes(binding.applicability))
    invalid("resultBinding");
  assertEnterpriseUuid(binding.result.revisionId, "result.revisionId");
  assertWorkloadHash(binding.result.payloadHash, "result.payloadHash");
  assertWorkloadHash(binding.targetHash, "targetHash");
  if (binding.metadataHash !== null) assertWorkloadHash(binding.metadataHash, "metadataHash");
}
function assertObservationContext(context) {
  assertEnterpriseScope(context);
  assertEnterprisePeriod(context.period);
  for (const field of [
    "serviceKey",
    "populationId",
    "cohortId",
    "configurationKey",
    "definitionKey"
  ])
    text2(context[field], field);
  if (!["item", "request"].includes(context.unit)) invalid("unit");
}
function sameObservationContext(expected, actual) {
  return expected.organizationId.toLowerCase() === actual.organizationId.toLowerCase() && sameEnterprisePeriod(expected.period, actual.period) && [
    "dataMode",
    "serviceKey",
    "populationId",
    "cohortId",
    "configurationKey",
    "definitionKey",
    "unit"
  ].every((field) => expected[field] === actual[field]);
}
function directBasis(basis) {
  return basis.resultBinding.applicability === "direct" && basis.resultBinding.metadataHash !== null;
}
function sameBasis(expected, actual) {
  return sameObservationContext(expected, actual) && [
    "definitionHash",
    "requirementHash",
    "modelKey",
    "engineKey",
    "precisionKey",
    "inputTokens",
    "outputTokens",
    "concurrency"
  ].every((field) => expected[field] === actual[field]) && ["definitionRevisionId", "requirementRevisionId"].every(
    (field) => expected[field].toLowerCase() === actual[field].toLowerCase()
  ) && expected.resultBinding.result.kind === actual.resultBinding.result.kind && expected.resultBinding.result.revisionId.toLowerCase() === actual.resultBinding.result.revisionId.toLowerCase() && expected.resultBinding.result.payloadHash === actual.resultBinding.result.payloadHash && expected.resultBinding.metadataHash === actual.resultBinding.metadataHash && expected.resultBinding.targetHash === actual.resultBinding.targetHash;
}
function domainKeys(values) {
  if (!Array.isArray(values)) invalid("failureDomainKeys");
  values.forEach((key) => text2(key, "failureDomainKey"));
  return [...new Set(values)];
}
function physicalChips(capacity) {
  const count = capacity.physicalChipsPerReplica === null ? null : integer(capacity.physicalChipsPerReplica, "physicalChipsPerReplica", 1);
  const ids = capacity.physicalChipIds;
  const slices = capacity.migSlices ?? [];
  if (ids !== void 0 && !Array.isArray(ids)) invalid("physicalChipIds");
  if (!Array.isArray(slices)) invalid("migSlices");
  const physicalIds = /* @__PURE__ */ new Set();
  for (const id of ids ?? []) {
    text2(id, "physicalChipId");
    physicalIds.add(id);
  }
  const sliceKeys = /* @__PURE__ */ new Set();
  for (const slice of slices) {
    text2(slice.physicalChipId, "physicalChipId");
    text2(slice.sliceId, "sliceId");
    text2(slice.profileKey, "profileKey");
    const key = JSON.stringify([slice.physicalChipId, slice.sliceId]);
    if (sliceKeys.has(key) || ids !== void 0 && !physicalIds.has(slice.physicalChipId))
      invalid("migSlices");
    sliceKeys.add(key);
    if (ids === void 0 && count === null) physicalIds.add(slice.physicalChipId);
  }
  if (capacity.migSliceCount !== void 0) integer(capacity.migSliceCount, "migSliceCount");
  if (ids !== void 0 && physicalIds.size > 0 && count !== null && count !== physicalIds.size)
    invalid("physicalChipsPerReplica");
  return count ?? (physicalIds.size > 0 ? physicalIds.size : null);
}
function effectiveQuantity(goodput, hours) {
  if (!["per_replica_hour", "per_replica_period", "observed_total"].includes(
    goodput.representation
  ) || !["direct_joint", "marginal_only", "unknown"].includes(goodput.jointBasis))
    invalid("goodput");
  const quantity = goodput.quantity === null ? null : nonNegative(goodput.quantity, "goodput.quantity");
  if (!Array.isArray(goodput.includedLossDimensions) || !Array.isArray(goodput.additionalLosses))
    invalid("lossDimensions");
  if (goodput.exactQuantity !== void 0) {
    if (goodput.exactQuantity === null || typeof goodput.exactQuantity !== "object")
      invalid("goodput.exactQuantity");
    const { numerator, denominator } = goodput.exactQuantity;
    if (typeof numerator !== "string" || typeof denominator !== "string" || !/^(0|[1-9]\d{0,39})$/.test(numerator) || !/^[1-9]\d{0,39}$/.test(denominator) || quantity === null || goodput.representation !== "per_replica_period" || goodput.additionalLosses.length !== 0 || !Decimal.fromInteger(BigInt(numerator)).dividedBy(Decimal.fromInteger(BigInt(denominator))).equals(quantity))
      invalid("goodput.exactQuantity");
  }
  const included = /* @__PURE__ */ new Set();
  const add = (dimension) => {
    if (!LOSS_DIMENSIONS.includes(dimension) || included.has(dimension)) invalid("lossDimensions");
    included.add(dimension);
  };
  goodput.includedLossDimensions.forEach(add);
  let factor = Decimal.ONE;
  for (const loss of goodput.additionalLosses) {
    if (goodput.representation === "observed_total" || !Array.isArray(loss.dimensions) || loss.dimensions.length === 0)
      invalid("additionalLosses");
    if (loss.dimensions.some(
      (dimension) => dimension === "quality_rejection" || dimension === "SLO_rejection"
    ))
      invalid("additionalLosses");
    loss.dimensions.forEach(add);
    factor = factor.times(fraction(loss.value, "additionalLoss"));
  }
  if (quantity === null || goodput.jointBasis !== "direct_joint" || goodput.representation === "observed_total")
    return null;
  return (goodput.representation === "per_replica_hour" ? quantity.times(hours) : quantity).times(
    factor
  );
}
function emptySizing(status, reasonCode) {
  return {
    status,
    reasonCode,
    physicalChipsPerReplica: null,
    requiredReplicas: null,
    requiredPhysicalChips: null,
    provisionedPhysicalChips: null,
    billableHours: null
  };
}
function sizeCapacity(input, capacity, demand, hours) {
  if (capacity === null) return emptySizing("not_applicable", null);
  const chips = physicalChips(capacity);
  assertEnterpriseEvidenceRef(capacity.topologyEvidenceRef, input.basis);
  assertEnterpriseEvidenceRef(capacity.goodput.evidenceRef, input.basis);
  assertBasis(capacity.goodput.basis);
  const quantity = effectiveQuantity(capacity.goodput, hours);
  integer(capacity.rentalChipBundle, "rentalChipBundle", 1);
  integer(capacity.minimumCommittedChips, "minimumCommittedChips");
  const minimumHours = nonNegative(capacity.minimumRentalHours, "minimumRentalHours");
  if (capacity.recipeFits !== null && typeof capacity.recipeFits !== "boolean")
    invalid("recipeFits");
  const billableHours = (minimumHours.compare(hours) > 0 ? minimumHours : hours).toString();
  const unknown = (reason) => ({
    ...emptySizing("unknown", reason),
    physicalChipsPerReplica: chips?.toString() ?? null,
    billableHours
  });
  if (capacity.recipeFits === false) return unknown("RECIPE_INFEASIBLE");
  if (demand.isPositive() && (capacity.recipeFits === null || chips === null))
    return unknown("RECIPE_CAPACITY_UNCONFIRMED");
  if (demand.isPositive() && (!sameBasis(input.basis, capacity.goodput.basis) || !directBasis(input.basis) || !directBasis(capacity.goodput.basis)))
    return unknown("REGISTERED_BASIS_UNCONFIRMED");
  if (demand.isPositive() && quantity === null) return unknown("JOINT_REPLICA_CAPACITY_UNCONFIRMED");
  const exact = capacity.goodput.exactQuantity;
  if (quantity !== null && exact !== void 0 && demand.isPositive() && BigInt(exact.numerator) === 0n)
    return unknown("ZERO_CAPACITY");
  const [whole, part = ""] = demand.toString().split(".");
  const exactNumerator = exact === void 0 ? 0n : BigInt(whole + part) * BigInt(exact.denominator);
  const exactDenominator = exact === void 0 ? 1n : 10n ** BigInt(part.length) * BigInt(exact.numerator);
  const replica = quantity !== null && exact !== void 0 ? {
    status: "calculated",
    requiredChips: demand.isZero() ? 0n : (exactNumerator + exactDenominator - 1n) / exactDenominator
  } : sizeProvisionedCapacity({
    demand,
    perChipQuantity: quantity ?? Decimal.ZERO,
    rentalUnit: 1
  });
  if (replica.status === "unknown") return unknown(replica.reasonCode);
  const requiredPhysicalChips = replica.requiredChips * BigInt(chips ?? 0);
  const provisioned = sizeProvisionedCapacity({
    demand: Decimal.fromInteger(requiredPhysicalChips),
    perChipQuantity: Decimal.ONE,
    rentalUnit: capacity.rentalChipBundle,
    minimumCommittedChips: capacity.minimumCommittedChips
  });
  if (provisioned.status === "unknown") return unknown(provisioned.reasonCode);
  return {
    status: "calculated",
    reasonCode: null,
    physicalChipsPerReplica: chips?.toString() ?? null,
    requiredReplicas: replica.requiredChips.toString(),
    requiredPhysicalChips: requiredPhysicalChips.toString(),
    provisionedPhysicalChips: provisioned.provisionedChips.toString(),
    billableHours
  };
}
function evaluateAllocation(input, capacity, sizing) {
  if (capacity === null)
    return { state: "not_applicable", allocatedPhysicalChips: null, shortfallPhysicalChips: null };
  if (capacity.allocatedPhysicalChips !== null)
    integer(capacity.allocatedPhysicalChips, "allocatedPhysicalChips");
  if (capacity.allocationEvidenceRef !== null)
    assertEnterpriseEvidenceRef(capacity.allocationEvidenceRef, input.basis);
  if (capacity.allocationContext !== null) assertObservationContext(capacity.allocationContext);
  const allocationSource = capacity.allocationEvidenceRef;
  if (capacity.allocatedPhysicalChips === null || allocationSource === null || allocationSource.scope !== "organization" || !["organization_invoice", "telemetry", "commercial_contract", "synthetic_fixture"].includes(
    allocationSource.dataType
  ) || capacity.allocationContext === null || !sameObservationContext(input.basis, capacity.allocationContext))
    return { state: "unknown", allocatedPhysicalChips: null, shortfallPhysicalChips: null };
  const allocated = BigInt(capacity.allocatedPhysicalChips);
  if (sizing.requiredPhysicalChips === null)
    return {
      state: "unknown",
      allocatedPhysicalChips: allocated.toString(),
      shortfallPhysicalChips: null
    };
  const required = BigInt(sizing.requiredPhysicalChips);
  const shortfall = required > allocated ? required - allocated : 0n;
  return {
    state: shortfall > 0n ? "fail" : "pass",
    allocatedPhysicalChips: allocated.toString(),
    shortfallPhysicalChips: shortfall.toString()
  };
}
function evaluateDeadline(input, observation) {
  if (input.deadlineRequirement === null)
    return { state: "not_applicable", reasonCode: "DEADLINE_NOT_DECLARED" };
  if (observation === null) return { state: "unknown", reasonCode: "END_TO_END_UNCONFIRMED" };
  assertBasis(observation.basis);
  assertEnterpriseEvidenceRef(observation.evidenceRef, input.basis);
  if (!["p95", "p99", "maximum", "mean", "median"].includes(observation.statistic) || !["complete_lifecycle", "next_attempt_only", "unknown"].includes(observation.coverage))
    invalid("deadline");
  const value = observation.valueMs === null ? null : nonNegative(observation.valueMs, "deadline.valueMs");
  if (!sameBasis(input.basis, observation.basis) || !directBasis(input.basis) || !directBasis(observation.basis) || observation.coverage !== "complete_lifecycle" || observation.statistic !== input.deadlineRequirement.statistic || value === null)
    return { state: "unknown", reasonCode: "END_TO_END_UNCONFIRMED" };
  return value.compare(nonNegative(input.deadlineRequirement.limitMs, "limitMs")) > 0 ? { state: "fail", reasonCode: "DEADLINE_EXCEEDED" } : { state: "pass", reasonCode: "DEADLINE_WITHIN_LIMIT" };
}

// src/application/enterprise/supply-chain-comparison.ts
async function createSupplyChainComparison(hasher, input) {
  if (input.contractVersion !== "token-supply-chain/1")
    throw new InvalidInputError("contractVersion", "지원하는 공급망 비교 버전이 필요합니다.");
  const result = evaluateDecisionCase(input.caseRevision, input.alternatives);
  const ids = new Set(input.alternatives.map((alternative) => alternative.id));
  const sidecar = (values) => {
    const keys = /* @__PURE__ */ new Set();
    if (values.length > 100) throw new PlatformError("MALFORMED_REQUEST");
    for (const value of values) {
      if (!ids.has(value.alternativeRevisionId) || keys.has(value.alternativeRevisionId))
        throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
      keys.add(value.alternativeRevisionId);
    }
    return new Map(values.map((value) => [value.alternativeRevisionId, value]));
  };
  const evidence = sidecar(input.evidence);
  const outcomes = sidecar(input.registeredResults);
  const costs = sidecar(input.observationCosts);
  if (input.publicEvidence.length > 256) throw new PlatformError("MALFORMED_REQUEST");
  const publicIds = /* @__PURE__ */ new Set();
  for (const value of input.publicEvidence) {
    for (const field of [
      "id",
      "sourceKey",
      "snapshotId",
      "sourceRecordKey",
      "metric",
      "unit",
      "attribution"
    ])
      assertEnterpriseText(value[field], field, field === "attribution" ? 2e3 : 200);
    assertWorkloadHash(value.snapshotHash, "snapshotHash");
    if (publicIds.has(value.id) || value.permittedUses.length > 16 || Object.keys(value.conditions).length > 32)
      throw new PlatformError("MALFORMED_REQUEST");
    publicIds.add(value.id);
    for (const raw of [value.value, value.low, value.high])
      if (raw !== null) parseEnterpriseDecimal(raw);
    if ((value.low !== null || value.high !== null) && (value.value === null || value.low === null || value.high === null || parseEnterpriseDecimal(value.low).compare(parseEnterpriseDecimal(value.value)) > 0 || parseEnterpriseDecimal(value.high).compare(parseEnterpriseDecimal(value.value)) < 0))
      throw new PlatformError("MALFORMED_REQUEST");
    for (const [key, text3] of Object.entries(value.conditions)) {
      assertEnterpriseText(key, "condition.key", 200);
      assertEnterpriseText(text3, "condition.value", 2e3);
    }
    for (const use of value.permittedUses) assertEnterpriseText(use, "permittedUses", 80);
  }
  const capacity = input.capacity;
  if (capacity) {
    const unique = new Set(capacity.map((value) => value.scenarioId));
    if (capacity.length > 16 || unique.size !== capacity.length)
      throw new PlatformError("QUOTA_EXCEEDED");
    for (const scenario of capacity) {
      assertEnterpriseUuid(scenario.scenarioId, "scenarioId");
      assertEnterpriseEvidenceRef(scenario.sourceRef, input.caseRevision);
      if (scenario.sourceRef.scope !== "organization" || scenario.sourceRef.revisionId !== scenario.scenarioId)
        throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
      if (!ids.has(scenario.alternativeRevisionId) || scenario.evaluation.alternatives.length !== 1 || scenario.evaluation.alternatives[0]?.id !== scenario.alternativeRevisionId)
        throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
      assertWorkloadHash(scenario.sourceHash, "sourceHash");
      assertSameEnterpriseScope(input.caseRevision, scenario.evaluation.inputManifest.basis);
      if (!sameEnterprisePeriod(
        input.caseRevision.period,
        scenario.evaluation.inputManifest.basis.period
      ) || input.caseRevision.outcomeDefinitionRevisionId !== scenario.evaluation.inputManifest.basis.definitionRevisionId || input.caseRevision.requirementRevisionId !== scenario.evaluation.inputManifest.basis.requirementRevisionId || canonicalJson(evaluateSupplyChainCapacity(scenario.evaluation.inputManifest)) !== canonicalJson(scenario.evaluation))
        throw new PlatformError("INTEGRITY_VIOLATION");
    }
  }
  const rows = result.alternativeResults.map((value) => {
    const alternative = input.alternatives.find((row) => row.id === value.alternativeRevisionId);
    const packet = outcomes.get(alternative.id)?.packet;
    const binding = packet?.binding ?? null;
    if (binding) {
      assertSameEnterpriseScope(input.caseRevision, binding);
      if (binding.definitionRevisionId !== alternative.outcomeDefinitionRevisionId || binding.requirementRevisionId !== alternative.requirementRevisionId || !sameEnterprisePeriod(binding.period, alternative.period) || !alternative.workloadResultBindings?.some(
        (fixed) => canonicalJson(fixed) === canonicalJson(binding)
      ))
        throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
    }
    const providedCosts = costs.get(alternative.id)?.value ?? null;
    if (providedCosts) {
      assertSameEnterpriseScope(input.caseRevision, providedCosts.context);
      if (!sameEnterprisePeriod(providedCosts.context.period, alternative.period) || binding && (providedCosts.context.populationId !== binding.populationId || providedCosts.context.cohortId !== binding.target.cohortId || providedCosts.context.configurationKey !== binding.target.configurationKey || providedCosts.context.unit !== binding.unit))
        throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
    }
    if (providedCosts && (providedCosts.currency !== alternative.currency || providedCosts.costBasis !== input.caseRevision.costBasis))
      throw new PlatformError("COMPARISON_SCOPE_MISMATCH");
    const unknown = (condition) => ({
      condition,
      state: "unknown",
      basis: "unknown",
      reason: "같은 업무의 등록 결과와 필수 조건 확인이 필요합니다."
    });
    const checks = ["quality", "slo", "capability", "policy"].flatMap((condition) => {
      const server = evidence.get(alternative.id)?.checks.filter((check2) => check2.condition === condition) ?? [];
      const measured = packet?.checks.filter((check2) => check2.condition === condition) ?? [];
      const selected = condition === "quality" || condition === "slo" ? [...measured, ...server] : server.length ? server : measured;
      return selected.length ? selected : [unknown(condition)];
    });
    if (binding?.applicability !== "direct" || packet?.applicability !== "direct")
      checks.push(unknown("quality"));
    const assessment = assessWorkloadCandidate(checks);
    const capacityRows = capacity?.filter((scenario) => scenario.alternativeRevisionId === alternative.id).map((scenario) => ({
      scenarioId: scenario.scenarioId,
      sourceRef: scenario.sourceRef,
      sourceHash: scenario.sourceHash,
      costs: scenario.costs,
      evaluation: scenario.evaluation.alternatives[0]
    })) ?? [];
    const scenarioEligible = capacityRows.some((scenario) => scenario.evaluation.executionEligible);
    const scenarioFailed = capacityRows.length > 0 && capacityRows.every((scenario) => scenario.evaluation.eligibility === "excluded");
    const violatedRequiredConstraint = value.constraintResults.some(
      (constraint) => constraint.required && constraint.status === "violated"
    );
    const unknownRequiredConstraint = value.constraintResults.some(
      (constraint) => constraint.required && constraint.status === "undetermined"
    );
    const eligibility = assessment.status === "excluded" || scenarioFailed || violatedRequiredConstraint ? "excluded" : assessment.status === "pending_validation" || capacityRows.length > 0 && !scenarioEligible || capacityRows.length > 1 || unknownRequiredConstraint ? "pending_validation" : "eligible";
    const counts = packet?.counts ?? null;
    const fullPopulation = packet?.metadata?.sampleMethod === "full_population" && packet.metadata.missingCount === "0" && counts?.missing === "0" && packet.metadata.sampleCount === counts.evaluated && !packet.missingConditions.some(
      (condition) => [
        "COHORT_NOT_CLOSED",
        "COHORT_BASIS_NOT_COMPLETE",
        "MEASURED_SUBSET_ONLY",
        "SAMPLE_METADATA_MISMATCH",
        "SAMPLE_SCOPE_UNKNOWN"
      ].includes(condition)
    );
    const unitCost = value.claimEligibility.fullTca && value.totalCost.status === "calculated" && binding?.applicability === "direct" && packet?.applicability === "direct" && fullPopulation && counts && parseEnterpriseDecimal(counts.jointPassed).isPositive() ? {
      amount: value.totalCost.value.amount.dividedBy(parseEnterpriseDecimal(counts.jointPassed)).toString(),
      currency: alternative.currency,
      unit: binding.unit
    } : null;
    return {
      alternativeRevisionId: alternative.id,
      name: alternative.name,
      cost: enterpriseCostToDto(value.totalCost),
      costCoverage: value.totalCostScope,
      providedCosts,
      quality: packet?.quality ?? null,
      resultBinding: binding,
      counts,
      checks,
      requiredConstraints: value.constraintResults.map((constraint) => ({
        ...constraint,
        kind: input.caseRevision.constraints.find(
          (declared) => declared.id === constraint.constraintId
        ).kind
      })),
      eligibility,
      executionEligible: eligibility === "eligible",
      unitCost,
      rank: null,
      missingEvidence: [
        .../* @__PURE__ */ new Set([
          ...value.completeness.missingFields,
          ...(packet?.missingConditions ?? ["registered_result"]).filter(
            (condition) => condition !== "ENDPOINT_POLICY_NOT_CHECKED" || !checks.filter((check2) => check2.condition === "policy").every((check2) => check2.state !== "unknown" && check2.basis !== "unknown")
          ),
          ...capacityRows.length > 1 ? ["SUPPLY_SCENARIO_SELECTION_AMBIGUOUS"] : [],
          ...checks.filter((check2) => check2.state === "unknown" || check2.basis === "unknown").map((check2) => check2.condition)
        ])
      ].sort(),
      capacity: capacityRows
    };
  });
  const ranking = rankByCost(
    rows.flatMap(
      (row) => row.executionEligible && row.unitCost !== null ? [
        {
          key: row.alternativeRevisionId,
          cost: calculatedCost(
            Money.of(parseEnterpriseDecimal(row.unitCost.amount), row.unitCost.currency)
          )
        }
      ] : []
    )
  );
  const rankedRows = rows.map((row) => ({
    ...row,
    rank: ranking.ranked.find((rank) => rank.key === row.alternativeRevisionId)?.rank ?? null
  }));
  const sourceManifest = {
    caseRevisionId: input.caseRevision.id,
    casePayloadHash: input.caseRevision.payloadHash,
    alternatives: input.alternatives.map((alternative) => ({
      id: alternative.id,
      payloadHash: alternative.payloadHash
    })),
    publicEvidence: input.publicEvidence,
    resultBindings: input.registeredResults.map((row) => ({
      alternativeRevisionId: row.alternativeRevisionId,
      binding: row.packet.binding
    })),
    observationSources: input.observationCosts.map((row) => ({
      alternativeRevisionId: row.alternativeRevisionId,
      sourceRefs: row.value.sourceRefs
    })),
    capacity
  };
  const cash = input.contractCash;
  const document = {
    format: "ai-cost-dashboard/token-supply-chain-comparison",
    version: 1,
    engineVersion: "token-supply-chain/1",
    context: {
      organizationId: input.caseRevision.organizationId,
      dataMode: input.caseRevision.dataMode,
      caseId: input.caseRevision.entityId,
      caseRevisionId: input.caseRevision.id,
      period: input.caseRevision.period,
      currency: input.caseRevision.currency,
      costBasis: input.caseRevision.costBasis
    },
    sourceManifest,
    sourceManifestHash: await hasher.sha256Hex(canonicalJson(sourceManifest)),
    availability: rankedRows.every((row) => row.missingEvidence.length === 0) ? "ready" : "partial",
    syntheticDependency: result.syntheticDependency || input.registeredResults.some((row) => row.packet.provenance.syntheticDependency) || input.observationCosts.some((row) => row.value.syntheticDependency) || cash?.syntheticDependency === true,
    selectionRecommended: false,
    requiresCurrentAccessCheck: true,
    publicEvidence: input.publicEvidence,
    rows: rankedRows,
    capacity,
    contractCash: cash ? {
      futureCash: {
        keep: enterpriseCostToDto(cash.futureCash.keep),
        change: enterpriseCostToDto(cash.futureCash.change),
        incrementalOutflow: enterpriseCostToDto(cash.futureCash.incrementalOutflow),
        cashSavings: enterpriseCostToDto(cash.futureCash.cashSavings)
      },
      paymentSubsets: {
        initial: enterpriseCostToDto(cash.paymentSubsets.initial),
        transition: enterpriseCostToDto(cash.paymentSubsets.transition),
        dual_operation: enterpriseCostToDto(cash.paymentSubsets.dual_operation)
      },
      allocatedPeriodCostChange: cash.allocatedPeriodCostChange ? enterpriseCostToDto(cash.allocatedPeriodCostChange) : null,
      syntheticDependency: cash.syntheticDependency,
      realizedSavings: false
    } : null,
    actions: { freezeForReview: true, selectionRequiresCurrentRecheck: true }
  };
  const projectionHash = await hasher.sha256Hex(canonicalJson(document));
  return JSON.parse(JSON.stringify({ ...document, projectionHash }));
}

// src/application/enterprise/supply-chain-draft.ts
function hydrateSupplyChainInput(input) {
  const cash = input.contractCash;
  return {
    ...input,
    alternatives: input.alternatives.map((row) => ({
      ...row,
      components: row.components.map((component) => ({
        ...component,
        costLines: component.costLines.map((line) => ({
          ...line,
          cost: enterpriseCostFromDto(line.cost)
        }))
      }))
    })),
    contractCash: cash ? {
      futureCash: {
        keep: enterpriseCostFromDto(cash.futureCash.keep),
        change: enterpriseCostFromDto(cash.futureCash.change),
        incrementalOutflow: enterpriseCostFromDto(cash.futureCash.incrementalOutflow),
        cashSavings: enterpriseCostFromDto(cash.futureCash.cashSavings)
      },
      paymentSubsets: {
        initial: enterpriseCostFromDto(cash.paymentSubsets.initial),
        transition: enterpriseCostFromDto(cash.paymentSubsets.transition),
        dual_operation: enterpriseCostFromDto(cash.paymentSubsets.dual_operation)
      },
      allocatedPeriodCostChange: cash.allocatedPeriodCostChange ? enterpriseCostFromDto(cash.allocatedPeriodCostChange) : null,
      syntheticDependency: cash.syntheticDependency
    } : null
  };
}
async function reproduceSupplyChainComparison(hasher, fixed, document) {
  const reproduced = await createSupplyChainComparison(
    hasher,
    hydrateSupplyChainInput(fixed.canonicalInput)
  );
  if (canonicalJson(reproduced) !== canonicalJson(document) || reproduced.sourceManifestHash !== fixed.sourceManifestHash)
    throw new PlatformError("INTEGRITY_VIOLATION");
  return reproduced;
}

// archive-entry.mjs
var reproduceArchivedSupplyChainComparison = reproduceSupplyChainComparison;
export {
  reproduceArchivedSupplyChainComparison
};
