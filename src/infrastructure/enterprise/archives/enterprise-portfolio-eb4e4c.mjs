/** Immutable response-time predecessor: eb4e4c67d68242c63dc74fbdf462048a466326b6c0e594d82d77c6f81a962fe2. */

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

// src/application/mappers/deep-freeze.ts
function deepFreeze(value) {
  if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) {
      deepFreeze(item);
    }
    Object.freeze(value);
  }
  return value;
}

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
  constructor(units) {
    this.units = units;
  }
  /** '-12.5' 형식의 문자열만 허용한다. 지수 표기, 부호 '+', 자릿수 구분 쉼표는 거부한다. */
  static parse(text2) {
    const match = DECIMAL_PATTERN.exec(text2);
    if (match === null) {
      throw new InvalidDecimalError(text2);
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
    const text2 = formatFixed(rounded, fractionDigits);
    return this.units < 0n && rounded !== 0n ? `-${text2}` : text2;
  }
  /** 후행 0을 제거한 정규 문자열이다. 직렬화와 근거 기록에 사용한다. */
  toString() {
    const text2 = formatFixed(absolute(this.units), SCALE).replace(/\.?0+$/, "");
    return this.units < 0n ? `-${text2}` : text2;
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
  const fraction = (magnitude % factor).toString().padStart(fractionDigits, "0");
  return `${magnitude / factor}.${fraction}`;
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
  const cost2 = { status: "calculated", value };
  return Object.freeze(cost2);
}
function unknownCost(reasonCode, missingFields, knownPartial) {
  assertReasonCode(reasonCode);
  const cost2 = {
    status: "unknown",
    reasonCode,
    missingFields: Object.freeze([...missingFields]),
    ...knownPartial === void 0 ? {} : { knownPartial }
  };
  return Object.freeze(cost2);
}
function notApplicableCost(reasonCode) {
  assertReasonCode(reasonCode);
  const cost2 = { status: "not_applicable", reasonCode };
  return Object.freeze(cost2);
}
function sumCosts(values) {
  if (values.length === 0) {
    return notApplicableCost(COST_AGGREGATE_REASON.noComponents);
  }
  const unknowns = values.filter((cost2) => cost2.status === "unknown");
  const knownTotal = addAll(values.flatMap(knownAmountOf));
  if (unknowns.length > 0) {
    const merged = mergeMissingReasons(unknowns);
    return unknownCost(merged.reasonCode, merged.missingFields, knownTotal);
  }
  if (knownTotal === void 0) {
    const notApplicables = values.filter((cost2) => cost2.status === "not_applicable");
    return notApplicableCost(
      commonReason(notApplicables, COST_AGGREGATE_REASON.allComponentsNotApplicable)
    );
  }
  return calculatedCost(knownTotal);
}
function knownAmountOf(cost2) {
  if (cost2.status === "calculated") {
    return [cost2.value];
  }
  if (cost2.status === "unknown" && cost2.knownPartial !== void 0) {
    return [cost2.knownPartial];
  }
  return [];
}
function addAll(amounts) {
  const [first, ...rest] = amounts;
  return first === void 0 ? void 0 : rest.reduce((total, amount) => total.plus(amount), first);
}
function commonReason(costs, fallback) {
  const [first, ...rest] = costs;
  if (first === void 0 || rest.some((cost2) => cost2.reasonCode !== first.reasonCode)) {
    return fallback;
  }
  return first.reasonCode;
}
function assertReasonCode(reasonCode) {
  if (!REASON_CODE_PATTERN.test(reasonCode)) {
    throw new InvalidArgumentError(`사유 코드는 대문자 스네이크 표기여야 한다: '${reasonCode}'`);
  }
}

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
function assertSameEnterpriseQuantityBasis(left, right) {
  assertEnterpriseQuantity(left);
  assertEnterpriseQuantity(right);
  if (left.unit !== right.unit || left.populationId !== right.populationId || left.period.timeZone !== right.period.timeZone || Date.parse(left.period.start) !== Date.parse(right.period.start) || Date.parse(left.period.end) !== Date.parse(right.period.end)) {
    throw new InvalidInputError(
      "quantity",
      "단위·기간·모집단이 다른 수량은 명시적 대응 없이 합칠 수 없다."
    );
  }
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
  const fraction = nonnegativeOperatingDecimal(value, field);
  if (fraction.compare(Decimal.ONE) > 0)
    throw new InvalidInputError(field, "비율은 0 이상 1 이하여야 한다.");
  return fraction;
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
function assertEnterpriseCostValue(cost2, currency) {
  if (cost2.status === "calculated") {
    if (!(cost2.value instanceof Money) || cost2.value.currency !== currency)
      throw new InvalidInputError("cost.currency", "금액은 선언한 비교 통화와 같아야 한다.");
  } else if (cost2.status === "unknown") {
    if (!/^[A-Z][A-Z0-9_]*$/.test(cost2.reasonCode) || !Array.isArray(cost2.missingFields))
      throw new InvalidInputError("cost", "미확인 사유와 누락 항목이 필요하다.");
    if (cost2.knownPartial !== void 0 && (!(cost2.knownPartial instanceof Money) || cost2.knownPartial.currency !== currency))
      throw new InvalidInputError("cost.knownPartial", "부분합은 비교 통화의 금액이어야 한다.");
  } else if (cost2.status !== "not_applicable" || !/^[A-Z][A-Z0-9_]*$/.test(cost2.reasonCode))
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
  const lines2 = [];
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
      lines2.push(line);
    }
  }
  assertAppliedEffectsOnce(effects);
  for (const line of lines2) {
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

// src/domain/enterprise/portfolio.ts
function assertPortfolioRevision(portfolio) {
  assertEnterpriseRevision(portfolio);
  assertSameEnterpriseScope(portfolio, portfolio);
  assertEnterprisePeriod(portfolio.period);
  Money.zero(portfolio.currency);
  if (!portfolio.name.trim() || !portfolio.purpose.trim() || portfolio.choices.length > 1e3)
    throw new InvalidInputError("portfolio", "목적·이름과 지원 후보 수가 필요하다.");
  if (portfolio.baselineRevisionId !== null)
    assertEnterpriseUuid(portfolio.baselineRevisionId, "baselineRevisionId");
  assertUniqueEnterpriseUuids(portfolio.selectedChoiceIds, "selectedChoiceIds");
  assertUniqueEnterpriseUuids(portfolio.resourcePoolRevisionIds, "resourcePoolRevisionIds");
  assertUniqueEnterpriseUuids(
    portfolio.choices.map((choice) => choice.id),
    "choices"
  );
  const choiceIds = new Set(portfolio.choices.map((choice) => choice.id.toLowerCase()));
  const selected = new Set(portfolio.selectedChoiceIds.map((id) => id.toLowerCase()));
  for (const id of selected)
    if (!choiceIds.has(id))
      throw new InvalidInputError("selectedChoiceIds", "선택은 고정 후보 목록 안이어야 한다.");
  const cases = /* @__PURE__ */ new Set(), groups = /* @__PURE__ */ new Set();
  for (const choice of portfolio.choices) {
    for (const field of ["caseRevisionId", "alternativeRevisionId", "evaluationRunId"])
      assertEnterpriseUuid(choice[field], field);
    if (!/^[a-f0-9]{64}$/.test(choice.evaluationFingerprint) || !choice.laborRoleId.trim() || typeof choice.required !== "boolean" || !parseEnterpriseDecimal(choice.scale).isPositive())
      throw new InvalidInputError("choice", "고정 평가·양의 규모·인력 역할·필수 여부가 필요하다.");
    assertEnterpriseTimestamp(choice.startsAt, "startsAt");
    assertUniqueEnterpriseUuids(choice.dependsOnChoiceIds, "dependsOnChoiceIds");
    assertUniqueEnterpriseUuids(choice.resourceUsageRevisionIds, "resourceUsageRevisionIds");
    if (choice.readyAt !== null) {
      assertEnterpriseTimestamp(choice.readyAt, "readyAt");
      if (Date.parse(choice.readyAt) < Date.parse(choice.startsAt))
        throw new InvalidInputError("readyAt", "가용 시점은 시작 이전일 수 없다.");
    }
    for (const id of choice.dependsOnChoiceIds)
      if (!choiceIds.has(id.toLowerCase()) || id.toLowerCase() === choice.id.toLowerCase())
        throw new InvalidInputError("dependsOnChoiceIds", "실행 선행은 다른 고정 후보여야 한다.");
    if (selected.has(choice.id.toLowerCase())) {
      if (cases.has(choice.caseRevisionId.toLowerCase()) || choice.exclusiveGroupId !== null && groups.has(choice.exclusiveGroupId))
        throw new InvalidInputError(
          "selectedChoiceIds",
          "같은 안건의 대안 또는 상호 배타 후보를 함께 선택할 수 없다."
        );
      cases.add(choice.caseRevisionId.toLowerCase());
      if (choice.exclusiveGroupId !== null) groups.add(choice.exclusiveGroupId);
    }
  }
  const visited = /* @__PURE__ */ new Set(), active = /* @__PURE__ */ new Set();
  const visit = (id) => {
    if (active.has(id))
      throw new InvalidInputError("dependsOnChoiceIds", "실행 선행에 순환이 있다.");
    if (visited.has(id)) return;
    active.add(id);
    for (const parent of portfolio.choices.find((choice) => choice.id.toLowerCase() === id).dependsOnChoiceIds)
      visit(parent.toLowerCase());
    active.delete(id);
    visited.add(id);
  };
  for (const id of choiceIds) visit(id);
  assertUniqueEnterpriseUuids(
    portfolio.constraints.map((constraint) => constraint.id),
    "constraints"
  );
  for (const constraint of portfolio.constraints) {
    if (constraint.kind === "cash" || constraint.kind === "period_cost" || constraint.kind === "commitment") {
      assertEnterprisePeriod(constraint.period);
      if (constraint.costScope !== void 0 && !["full_tca", "direct_only"].includes(constraint.costScope))
        throw new InvalidInputError("costScope", "예산의 비교 원가 범위를 명시해야 한다.");
      if (constraint.limit !== null && (constraint.limit.currency !== portfolio.currency || constraint.limit.isNegative()))
        throw new InvalidInputError("limit", "예산 한도는 동일 통화의 0 이상 금액이어야 한다.");
    } else if (constraint.kind === "human_minutes") {
      assertEnterprisePeriod(constraint.period);
      if (!constraint.roleId.trim() || constraint.limit !== null && parseEnterpriseDecimal(constraint.limit).isNegative())
        throw new InvalidInputError("limit", "역할별 인력 한도는 0 이상이어야 한다.");
    } else if (constraint.kind === "capacity") {
      assertEnterpriseUuid(constraint.poolRevisionId, "poolRevisionId");
      if (!portfolio.resourcePoolRevisionIds.some(
        (id) => id.toLowerCase() === constraint.poolRevisionId.toLowerCase()
      ))
        throw new InvalidInputError("poolRevisionId", "용량 제약은 고정 자원에 있어야 한다.");
    } else if (constraint.kind === "quality") {
      if (!choiceIds.has(constraint.choiceId.toLowerCase()) || constraint.minimumRatio !== null && (parseEnterpriseDecimal(constraint.minimumRatio).isNegative() || parseEnterpriseDecimal(constraint.minimumRatio).compare(DecimalOne) > 0))
        throw new InvalidInputError("minimumRatio", "품질 기준과 고정 후보를 확인해야 한다.");
    } else throw new InvalidInputError("constraint", "지원하지 않는 제약이다.");
  }
}
var DecimalOne = parseEnterpriseDecimal("1");

// src/domain/enterprise/resource-pool.ts
function assertResourcePoolRevision(pool) {
  assertEnterpriseRevision(pool);
  assertSameEnterpriseScope(pool, pool);
  assertEnterprisePeriod(pool.period);
  const basis = {
    value: "0",
    unit: pool.unit,
    populationId: pool.populationId,
    period: pool.period
  };
  assertEnterpriseQuantity(basis);
  Money.zero(pool.currency);
  if (!pool.name.trim() || !["planned", "available", "retired"].includes(pool.lifecycle) || !["gpu", "api_commitment", "software", "support"].includes(pool.kind))
    throw new InvalidInputError("pool", "자원 이름·유형·가용 상태가 필요하다.");
  if (pool.capacity !== null) assertSameEnterpriseQuantityBasis(basis, pool.capacity);
  for (const line of pool.costLines) {
    assertEnterpriseUuid(line.id, "costLine.id");
    assertEnterpriseUuid(line.economicEventId, "economicEventId");
    assertEnterpriseProvenance(line.provenance);
    if (!line.sourceLineKey.trim() || !ENTERPRISE_RECOGNITION_BASES.includes(line.recognitionBasis) || !["included", "excluded", "unknown"].includes(line.inclusion) || line.inclusion === "excluded" && !line.exclusionReason?.trim())
      throw new InvalidInputError(
        "costLine",
        "공유 원천의 비용 기준·포함·제외 사유를 확인해야 한다."
      );
    if (line.includedInEconomicEventId !== null)
      assertEnterpriseUuid(line.includedInEconomicEventId, "includedInEconomicEventId");
    assertEnterpriseCostValue(line.cost, pool.currency);
    if (!sameEnterprisePeriod(pool.period, line.period))
      throw new InvalidInputError("cost.period", "원천 비용의 기간이 자원 기간과 다르다.");
  }
}
function summarizeResourceUsage(pool, usages) {
  assertResourcePoolRevision(pool);
  const basis = {
    value: "0",
    unit: pool.unit,
    populationId: pool.populationId,
    period: pool.period
  };
  const totals = {
    demand: null,
    reservation: null,
    actual: null
  };
  const sourceIds = /* @__PURE__ */ new Set(), revisions = /* @__PURE__ */ new Set();
  for (const usage of usages) {
    assertEnterpriseRevision(usage);
    assertSameEnterpriseScope(pool, usage);
    assertEnterpriseUuid(usage.serviceRevisionId, "serviceRevisionId");
    assertEnterpriseUuid(usage.sourceUsageId, "sourceUsageId");
    if (usage.poolRevisionId.toLowerCase() !== pool.id.toLowerCase() || !["demand", "reservation", "actual"].includes(usage.kind))
      throw new InvalidInputError("usage", "같은 자원 개정의 수요·예약·실사용 구분이 필요하다.");
    assertSameEnterpriseQuantityBasis(basis, usage.quantity);
    const source = `${usage.kind}:${usage.sourceUsageId.toLowerCase()}`;
    if (sourceIds.has(source) || revisions.has(usage.id.toLowerCase()))
      throw new InvalidInputError("usage", "같은 원천 사용을 두 번 집계할 수 없다.");
    sourceIds.add(source);
    revisions.add(usage.id.toLowerCase());
    totals[usage.kind] = (totals[usage.kind] ?? Decimal.ZERO).plus(
      Decimal.parse(usage.quantity.value)
    );
  }
  const capacity = pool.capacity === null ? null : Decimal.parse(pool.capacity.value);
  return {
    ...totals,
    capacity,
    utilization: totals.actual === null || capacity === null || capacity.isZero() || pool.lifecycle !== "available" ? null : totals.actual.dividedBy(capacity),
    capacityStatus: pool.lifecycle !== "available" || capacity === null || totals.demand === null ? "unknown" : totals.demand.compare(capacity) > 0 ? "violated" : "feasible",
    technicalSloValidated: false
  };
}

// src/domain/enterprise/portfolio-evaluation.ts
var ENTERPRISE_PORTFOLIO_ENGINE_VERSION = "enterprise-portfolio-2.0.0";
var pinnedCost = (cost2) => cost2.status === "calculated" ? {
  status: "calculated",
  value: { amount: cost2.value.amount.toString(), currency: cost2.value.currency }
} : cost2.status === "not_applicable" ? cost2 : {
  status: "unknown",
  reasonCode: cost2.reasonCode,
  missingFields: [...cost2.missingFields],
  ...cost2.knownPartial === void 0 ? {} : {
    knownPartial: {
      amount: cost2.knownPartial.amount.toString(),
      currency: cost2.knownPartial.currency
    }
  }
};
function scaledCost(cost2, scale) {
  if (cost2.status === "calculated") return calculatedCost(cost2.value.times(scale));
  if (cost2.status === "unknown")
    return unknownCost(cost2.reasonCode, cost2.missingFields, cost2.knownPartial?.times(scale));
  return cost2;
}
function costSignature(cost2) {
  return cost2.status === "calculated" ? `${cost2.status}:${cost2.value.currency}:${cost2.value.amount}` : cost2.status === "unknown" ? `${cost2.status}:${cost2.reasonCode}:${[...cost2.missingFields].sort().join(",")}:${cost2.knownPartial?.currency ?? ""}:${cost2.knownPartial?.amount ?? ""}` : `${cost2.status}:${cost2.reasonCode}`;
}
function periodContained(inside, outside) {
  return inside.timeZone === outside.timeZone && Date.parse(inside.start) >= Date.parse(outside.start) && Date.parse(inside.end) <= Date.parse(outside.end);
}
function intersects(a, b) {
  return Date.parse(a.start) < Date.parse(b.end) && Date.parse(b.start) < Date.parse(a.end);
}
function addSourceLine(lines2, raw, scale) {
  const line = { ...raw, cost: scaledCost(raw.cost, scale) };
  if (line.inclusion === "excluded") return;
  const key = `${line.recognitionBasis}:${line.economicEventId.toLowerCase()}`, previous = lines2.get(key);
  if (previous && (costSignature(previous.cost) !== costSignature(line.cost) || previous.inclusion !== line.inclusion || !sameEnterprisePeriod(previous.period, line.period) || previous.includedInEconomicEventId !== line.includedInEconomicEventId))
    throw new InvalidInputError("economicEventId", "같은 원천 사건의 금액·기간·포함 관계가 다르다.");
  lines2.set(key, line);
}
function evaluatePortfolio(input) {
  const { portfolio } = input;
  assertPortfolioRevision(portfolio);
  const selectedIds = new Set(portfolio.selectedChoiceIds.map((id) => id.toLowerCase()));
  const choices = portfolio.choices.filter((choice) => selectedIds.has(choice.id.toLowerCase())).toSorted((a, b) => a.id < b.id ? -1 : 1);
  const alternatives = /* @__PURE__ */ new Map();
  for (const alternative of input.alternatives) {
    assertAlternativeRevision(alternative);
    assertSameEnterpriseScope(portfolio, alternative);
    if (alternatives.has(alternative.id.toLowerCase()))
      throw new InvalidInputError("alternatives", "같은 대안 개정을 두 번 제공할 수 없다.");
    alternatives.set(alternative.id.toLowerCase(), alternative);
  }
  const resources = /* @__PURE__ */ new Map();
  for (const resource of input.resources) {
    assertResourcePoolRevision(resource);
    assertSameEnterpriseScope(portfolio, resource);
    if (resource.currency !== portfolio.currency)
      throw new InvalidInputError("resource.currency", "공유 원천은 같은 비교 통화여야 한다.");
    if (resources.has(resource.id.toLowerCase()) || !portfolio.resourcePoolRevisionIds.some(
      (id) => id.toLowerCase() === resource.id.toLowerCase()
    ))
      throw new InvalidInputError("resources", "중복 없는 고정 자원 목록이어야 한다.");
    resources.set(resource.id.toLowerCase(), resource);
  }
  if (resources.size !== portfolio.resourcePoolRevisionIds.length)
    throw new InvalidInputError("resources", "고정 자원 개정이 누락됐다.");
  const lines2 = /* @__PURE__ */ new Map();
  const overlays = /* @__PURE__ */ new Map();
  for (const overlay of input.workflowCostOverlays ?? []) {
    assertSameEnterpriseScope(portfolio, overlay);
    assertEnterpriseCostValue(overlay.cost, portfolio.currency);
    const choice = choices.find(
      (choice2) => choice2.id.toLowerCase() === overlay.choiceId.toLowerCase()
    );
    const alternative = choice && alternatives.get(choice.alternativeRevisionId.toLowerCase());
    if (!choice || !alternative || overlays.has(choice.id.toLowerCase()) || overlay.alternativeRevisionId.toLowerCase() !== choice.alternativeRevisionId.toLowerCase() || overlay.alternativePayloadHash !== alternative.payloadHash || overlay.evaluationRunId.toLowerCase() !== choice.evaluationRunId.toLowerCase() || overlay.evaluationFingerprint !== choice.evaluationFingerprint || overlay.currency !== portfolio.currency || !parseEnterpriseDecimal(choice.scale).equals(Decimal.ONE) || Date.parse(choice.startsAt) !== Date.parse(overlay.period.start) || !sameEnterprisePeriod(overlay.period, alternative.period) || !sameEnterprisePeriod(overlay.period, portfolio.period) || !["cash", "period_cost"].includes(overlay.recognitionBasis))
      throw new InvalidInputError(
        "workflowCostOverlays",
        "원가 overlay는 같은 선택·고정 대안·평가·기간·통화와 규모 1이 필요하며 변경 시 다시 계산해야 한다."
      );
    overlays.set(
      choice.id.toLowerCase(),
      overlay.tcaInputs.length ? overlay : {
        ...overlay,
        costScope: "unknown",
        cost: unknownCost("TCA_SOURCE_UNCONFIRMED", ["workflowTcaSources"])
      }
    );
  }
  const labor = /* @__PURE__ */ new Map();
  const constraints = [], missingDependencies = /* @__PURE__ */ new Set();
  const append = (id, status2, reasonCode) => constraints.push({ id, status: status2, reasonCode });
  for (const choice of portfolio.choices)
    if (choice.required && !selectedIds.has(choice.id.toLowerCase()))
      append(choice.id, "violated", "REQUIRED_CHOICE_MISSING");
  for (const choice of choices) {
    const alternative = alternatives.get(choice.alternativeRevisionId.toLowerCase());
    if (!alternative || alternative.caseRevisionId.toLowerCase() !== choice.caseRevisionId.toLowerCase() || alternative.currency !== portfolio.currency)
      throw new InvalidInputError("choice", "같은 안건·통화의 고정 대안 개정이 필요하다.");
    if (Date.parse(choice.startsAt) < Date.parse(portfolio.period.start) || Date.parse(choice.startsAt) >= Date.parse(portfolio.period.end))
      append(choice.id, "violated", "START_OUTSIDE_REVIEW_PERIOD");
    if (Date.parse(choice.startsAt) !== Date.parse(alternative.period.start))
      append(choice.id, "unknown", "START_RECALCULATION_REQUIRED");
    for (const parentId of choice.dependsOnChoiceIds) {
      const parent = portfolio.choices.find(
        (row) => row.id.toLowerCase() === parentId.toLowerCase()
      );
      if (!selectedIds.has(parentId.toLowerCase())) {
        missingDependencies.add(parent.id);
        append(choice.id, "violated", "DEPENDENCY_NOT_SELECTED");
      } else if (parent.readyAt === null)
        append(choice.id, "unknown", "DEPENDENCY_READY_TIME_UNCONFIRMED");
      else if (Date.parse(parent.readyAt) > Date.parse(choice.startsAt))
        append(choice.id, "violated", "DEPENDENCY_NOT_READY");
    }
    const scale = parseEnterpriseDecimal(choice.scale);
    for (const component of alternative.components) {
      const human = component.humanMinutes === null ? null : parseEnterpriseDecimal(component.humanMinutes).times(scale);
      const laborKey = component.id.toLowerCase(), previousLabor = labor.get(laborKey);
      if (previousLabor && (previousLabor.roleId !== choice.laborRoleId || !sameEnterprisePeriod(previousLabor.period, component.period) || (previousLabor.value === null ? human !== null : human === null || !previousLabor.value.equals(human))))
        throw new InvalidInputError("labor", "같은 원천 인력 시간의 역할·기간·규모가 다르다.");
      labor.set(laborKey, { roleId: choice.laborRoleId, period: component.period, value: human });
      if (!overlays.has(choice.id.toLowerCase()))
        for (const raw of component.costLines) addSourceLine(lines2, raw, scale);
    }
    if (!overlays.has(choice.id.toLowerCase()) && (alternative.missingCostFields.length > 0 || alternative.costCoverage === "unknown"))
      append(choice.id, "unknown", "COST_BOUNDARY_UNCONFIRMED");
    if (overlays.get(choice.id.toLowerCase())?.cost.status === "unknown")
      append(choice.id, "unknown", "COST_UNCONFIRMED");
    if (alternative.qualityRatio === null || alternative.requirementRevisionId === null)
      append(choice.id, "unknown", "QUALITY_REQUIREMENT_UNCONFIRMED");
  }
  for (const resource of resources.values()) {
    const explicitlyChosen = choices.some(
      (choice) => alternatives.get(choice.alternativeRevisionId.toLowerCase()).components.some(
        (component) => component.target?.type === "resource" && component.target.resourceRevisionId.toLowerCase() === resource.id.toLowerCase()
      )
    );
    if (resource.lifecycle === "available" || explicitlyChosen)
      for (const line of resource.costLines) addSourceLine(lines2, line, Decimal.ONE);
  }
  for (const line of lines2.values())
    if (line.includedInEconomicEventId !== null && lines2.has(`${line.recognitionBasis}:${line.includedInEconomicEventId.toLowerCase()}`))
      throw new InvalidInputError(
        "includedInEconomicEventId",
        "조합에서도 포함 부모와 자식 비용을 동시에 더할 수 없다."
      );
  const selectedAlternatives = choices.map(
    (choice) => alternatives.get(choice.alternativeRevisionId.toLowerCase())
  );
  const scopes = choices.map(
    (choice) => overlays.get(choice.id.toLowerCase())?.costScope ?? (alternatives.get(choice.alternativeRevisionId.toLowerCase()).missingCostFields.length > 0 ? "unknown" : alternatives.get(choice.alternativeRevisionId.toLowerCase()).costCoverage)
  );
  const costScope = scopes.includes("unknown") ? "unknown" : scopes.includes("direct_only") ? "direct_only" : "full_tca";
  const aggregate = (basis, period, requiredScope) => {
    const matching = [...lines2.values()].filter(
      (line) => line.recognitionBasis === basis && (period === void 0 || intersects(line.period, period))
    );
    if (period !== void 0 && matching.some((line) => !periodContained(line.period, period)))
      return unknownCost("PERIOD_BREAKDOWN_UNAVAILABLE", ["cost.period"]);
    const overlayCosts = [...overlays.values()].map((overlay) => {
      if (overlay.recognitionBasis !== basis)
        return unknownCost("COST_SCOPE_UNCONFIRMED", [`workflowCost.${basis}`]);
      if (period && (!intersects(overlay.period, period) || !periodContained(overlay.period, period)))
        return unknownCost("PERIOD_BREAKDOWN_UNAVAILABLE", ["workflowCost.period"]);
      return scaledCost(
        overlay.cost,
        parseEnterpriseDecimal(
          choices.find((choice) => choice.id.toLowerCase() === overlay.choiceId.toLowerCase()).scale
        )
      );
    });
    const events = new Set(matching.map((line) => line.economicEventId.toLowerCase()));
    const parents = new Set(
      matching.flatMap(
        (line) => line.includedInEconomicEventId === null ? [] : [line.includedInEconomicEventId.toLowerCase()]
      )
    );
    for (const overlay of overlays.values()) {
      if (overlay.recognitionBasis !== basis) continue;
      for (const event of new Set(
        overlay.tcaInputs.flatMap((pin) => pin.economicEventIds).map((event2) => event2.toLowerCase())
      )) {
        if (events.has(event) || parents.has(event))
          return unknownCost("ECONOMIC_EVENT_OVERLAP_UNCONFIRMED", ["economicEventId"]);
        events.add(event);
      }
      for (const parent of new Set(
        overlay.tcaInputs.flatMap((pin) => pin.includedInEconomicEventIds).map((id) => id.toLowerCase())
      )) {
        if (matching.some((line) => line.economicEventId.toLowerCase() === parent) || [...overlays.values()].some(
          (other) => other !== overlay && other.recognitionBasis === basis && other.tcaInputs.some(
            (pin) => pin.economicEventIds.some((id) => id.toLowerCase() === parent)
          )
        ))
          return unknownCost("ECONOMIC_EVENT_OVERLAP_UNCONFIRMED", ["includedInEconomicEventId"]);
        parents.add(parent);
      }
    }
    if (matching.length === 0 && overlayCosts.length === 0)
      return choices.length === 0 ? calculatedCost(Money.zero(portfolio.currency)) : unknownCost("COST_SCOPE_UNCONFIRMED", [basis]);
    const total = sumCosts([
      ...matching.map(
        (line) => line.inclusion === "unknown" ? unknownCost("INCLUSION_UNCONFIRMED", [line.sourceLineKey]) : line.cost
      ),
      ...overlayCosts
    ]);
    if (costScope === "unknown" || requiredScope === "full_tca" && costScope !== "full_tca") {
      const fields = [
        ...new Set(
          selectedAlternatives.flatMap((alternative) => [
            ...alternative.missingCostFields,
            ...alternative.costCoverage !== "full_tca" ? ["costCoverage"] : []
          ]).concat(
            [...overlays.values()].flatMap(
              (overlay) => overlay.costScope === "full_tca" ? [] : ["workflowCostScope"]
            ),
            total.status === "unknown" ? [...total.missingFields] : []
          )
        )
      ];
      return unknownCost(
        "COST_BOUNDARY_UNCONFIRMED",
        fields,
        total.status === "calculated" ? total.value : total.status === "unknown" ? total.knownPartial : void 0
      );
    }
    return total;
  };
  const costs = Object.fromEntries(
    ENTERPRISE_RECOGNITION_BASES.map((basis) => [basis, aggregate(basis)])
  );
  const humanTotals = /* @__PURE__ */ new Map();
  for (const item of labor.values())
    humanTotals.set(
      item.roleId,
      item.value === null || humanTotals.get(item.roleId) === null ? null : (humanTotals.get(item.roleId) ?? Decimal.ZERO).plus(item.value)
    );
  const humanMinutesByRole = Object.fromEntries(humanTotals);
  const selectedUsageIds = new Set(
    choices.flatMap((choice) => choice.resourceUsageRevisionIds).map((id) => id.toLowerCase())
  );
  for (const resource of resources.values())
    summarizeResourceUsage(
      resource,
      input.usages.filter(
        (usage) => usage.poolRevisionId.toLowerCase() === resource.id.toLowerCase()
      )
    );
  for (const usage of input.usages) {
    assertSameEnterpriseScope(portfolio, usage);
    if (!resources.has(usage.poolRevisionId.toLowerCase()))
      throw new InvalidInputError("usage.poolRevisionId", "사용 개정은 고정 공유 풀에 속해야 한다.");
  }
  if (new Set(input.usages.map((usage) => usage.id.toLowerCase())).size !== input.usages.length)
    throw new InvalidInputError("usages", "같은 사용 개정을 중복 제공할 수 없다.");
  const usages = input.usages.filter((usage) => selectedUsageIds.has(usage.id.toLowerCase()));
  if (new Set(usages.map((usage) => usage.id.toLowerCase())).size !== selectedUsageIds.size)
    throw new InvalidInputError("usages", "선택한 수요 개정이 누락되거나 중복됐다.");
  for (const constraint of portfolio.constraints) {
    if (constraint.kind === "cash" || constraint.kind === "period_cost" || constraint.kind === "commitment") {
      const cost2 = aggregate(constraint.kind, constraint.period, constraint.costScope ?? "full_tca");
      append(
        constraint.id,
        constraint.limit === null || cost2.status !== "calculated" ? "unknown" : cost2.value.compare(constraint.limit) > 0 ? "violated" : "feasible",
        constraint.limit === null ? "LIMIT_UNCONFIRMED" : cost2.status !== "calculated" ? "COST_UNCONFIRMED" : null
      );
    } else if (constraint.kind === "human_minutes") {
      const items = [...labor.values()].filter(
        (item) => item.roleId === constraint.roleId && intersects(item.period, constraint.period)
      );
      const value = items.some(
        (item) => item.value === null || !periodContained(item.period, constraint.period)
      ) ? null : items.reduce((sum, item) => sum.plus(item.value), Decimal.ZERO);
      append(
        constraint.id,
        constraint.limit === null || value === null ? "unknown" : value.compare(parseEnterpriseDecimal(constraint.limit)) > 0 ? "violated" : "feasible",
        constraint.limit === null || value === null ? "LABOR_LIMIT_OR_PERIOD_UNCONFIRMED" : null
      );
    } else if (constraint.kind === "capacity") {
      const resource = resources.get(constraint.poolRevisionId.toLowerCase());
      const summary = summarizeResourceUsage(
        resource,
        usages.filter((usage) => usage.poolRevisionId.toLowerCase() === resource.id.toLowerCase())
      );
      append(
        constraint.id,
        summary.capacityStatus,
        summary.capacityStatus === "unknown" ? "RESOURCE_CAPACITY_UNCONFIRMED" : null
      );
    } else {
      if (!selectedIds.has(constraint.choiceId.toLowerCase())) continue;
      const choice = choices.find(
        (choice2) => choice2.id.toLowerCase() === constraint.choiceId.toLowerCase()
      );
      const value = alternatives.get(choice.alternativeRevisionId.toLowerCase()).qualityRatio;
      append(
        constraint.id,
        value === null || constraint.minimumRatio === null ? "unknown" : parseEnterpriseDecimal(value).compare(parseEnterpriseDecimal(constraint.minimumRatio)) < 0 ? "violated" : "feasible",
        value === null || constraint.minimumRatio === null ? "QUALITY_UNCONFIRMED" : null
      );
    }
  }
  const status = constraints.some((item) => item.status === "violated") ? "violated" : constraints.some((item) => item.status === "unknown") ? "unknown" : "feasible";
  return {
    organizationId: portfolio.organizationId,
    dataMode: portfolio.dataMode,
    inputManifest: {
      engineVersion: ENTERPRISE_PORTFOLIO_ENGINE_VERSION,
      portfolioRevisionId: portfolio.id,
      portfolioPayloadHash: portfolio.payloadHash,
      baselineRevisionId: portfolio.baselineRevisionId,
      period: portfolio.period,
      currency: portfolio.currency,
      constraints: portfolio.constraints.toSorted((a, b) => a.id < b.id ? -1 : 1).map(
        (constraint) => constraint.kind === "cash" || constraint.kind === "period_cost" || constraint.kind === "commitment" ? {
          ...constraint,
          costScope: constraint.costScope ?? "full_tca",
          limit: constraint.limit === null ? null : {
            amount: constraint.limit.amount.toString(),
            currency: constraint.limit.currency
          }
        } : constraint.kind === "human_minutes" ? {
          ...constraint,
          limit: constraint.limit === null ? null : parseEnterpriseDecimal(constraint.limit).toString()
        } : constraint.kind === "quality" ? {
          ...constraint,
          minimumRatio: constraint.minimumRatio === null ? null : parseEnterpriseDecimal(constraint.minimumRatio).toString()
        } : constraint
      ),
      choices: choices.map((choice) => ({
        ...choice,
        alternativePayloadHash: alternatives.get(choice.alternativeRevisionId.toLowerCase()).payloadHash,
        dependsOnChoiceIds: [...choice.dependsOnChoiceIds].sort(),
        resourceUsageRevisionIds: [...choice.resourceUsageRevisionIds].sort(),
        scale: parseEnterpriseDecimal(choice.scale).toString(),
        startsAt: choice.startsAt
      })),
      resourceRevisions: [...resources.values()].toSorted((a, b) => a.id < b.id ? -1 : 1).map((pool) => ({ id: pool.id, payloadHash: pool.payloadHash })),
      usageRevisions: usages.toSorted((a, b) => a.id < b.id ? -1 : 1).map((usage) => ({ id: usage.id, payloadHash: usage.payloadHash })),
      workflowCostOverlays: [...overlays.values()].toSorted((a, b) => a.choiceId.localeCompare(b.choiceId)).map((overlay) => ({ ...overlay, cost: pinnedCost(overlay.cost) }))
    },
    syntheticDependency: choices.some(
      (choice) => alternatives.get(choice.alternativeRevisionId.toLowerCase()).syntheticDependency
    ) || [...overlays.values()].some((overlay) => overlay.syntheticDependency) || [...resources.values()].some(
      (resource) => resource.costLines.some((line) => line.provenance.syntheticDependency)
    ),
    costs,
    costScope,
    humanMinutesByRole,
    outcomes: choices.map((choice) => ({
      choiceId: choice.id,
      outcome: alternatives.get(choice.alternativeRevisionId.toLowerCase()).outcome
    })),
    sourceEconomicEventIds: [
      ...new Set(
        [...lines2.values()].map((line) => line.economicEventId).concat(
          [...overlays.values()].flatMap(
            (overlay) => overlay.tcaInputs.flatMap((pin) => pin.economicEventIds)
          )
        )
      )
    ].sort(),
    constraints: constraints.toSorted(
      (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : (a.reasonCode ?? "") < (b.reasonCode ?? "") ? -1 : (a.reasonCode ?? "") > (b.reasonCode ?? "") ? 1 : a.status < b.status ? -1 : a.status > b.status ? 1 : 0
    ),
    status,
    missingDependencyChoiceIds: [...missingDependencies].sort(),
    claimEligibility: {
      optimal: false,
      organizationUnitCost: false,
      technicalSloValidated: false,
      realizedRoi: false
    }
  };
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

// src/application/enterprise/mappers/portfolio-workflow-costs.ts
var sameId = (a, b) => a.toLowerCase() === b.toLowerCase();
function portfolioWorkflowCosts(input) {
  return input.portfolio.choices.filter((choice) => input.portfolio.selectedChoiceIds.some((id) => sameId(id, choice.id))).flatMap((choice) => {
    const row = input.decisionDocuments.find(
      (row2) => sameId(row2.evaluationRunId, choice.evaluationRunId)
    );
    if (!row)
      throw new InvalidInputError("workflowCost.evaluation", "선택한 고정 평가가 필요합니다.");
    if (row.document.format === "ai-cost-dashboard/decision-evaluation") return [];
    if (row.document.format === "ai-cost-dashboard/token-supply-chain-evaluation") {
      const document2 = row.document;
      const scope2 = document2.result.context;
      const alternative2 = input.alternatives.find(
        (value) => sameId(value.id, choice.alternativeRevisionId)
      );
      const result2 = document2.result.rows.find(
        (value) => sameId(value.alternativeRevisionId, choice.alternativeRevisionId)
      );
      if (!alternative2 || !result2 || !sameEnterprisePeriod(scope2.period, input.portfolio.period) || scope2.currency !== input.portfolio.currency || !["cash", "period_cost"].includes(scope2.costBasis))
        throw new InvalidInputError(
          "workflowCost.period",
          "같은 고정 대안·기간·통화·지원 비용 기준이 필요합니다."
        );
      return [
        {
          organizationId: input.portfolio.organizationId,
          dataMode: input.portfolio.dataMode,
          choiceId: choice.id,
          alternativeRevisionId: alternative2.id,
          alternativePayloadHash: alternative2.payloadHash,
          evaluationRunId: row.evaluationRunId,
          evaluationFingerprint: document2.fingerprint,
          inputManifestHash: document2.inputManifestHash,
          resultHash: document2.resultHash,
          engineArtifactHash: document2.engineArtifactHash,
          period: scope2.period,
          currency: scope2.currency,
          recognitionBasis: scope2.costBasis,
          costScope: "unknown",
          cost: unknownCost("TCA_SOURCE_UNCONFIRMED", ["workflowTcaSources"]),
          syntheticDependency: document2.result.syntheticDependency,
          tcaInputs: []
        }
      ];
    }
    const document = row.document;
    const scope = document.result.inputManifest.comparisonScope;
    if (!sameEnterprisePeriod(scope.period, input.portfolio.period) || scope.currency !== input.portfolio.currency || !["cash", "period_cost"].includes(scope.costBasis))
      throw new InvalidInputError(
        "workflowCost.period",
        "고정 TCA 원가는 같은 기간·통화·지원 비용 기준에서만 소비합니다."
      );
    const alternative = input.alternatives.find(
      (alternative2) => sameId(alternative2.id, choice.alternativeRevisionId)
    );
    const result = document.result.alternativeResults.find(
      (result2) => sameId(result2.alternativeRevisionId, choice.alternativeRevisionId)
    );
    if (!alternative || !result)
      throw new InvalidInputError(
        "workflowCost.alternative",
        "정확한 고정 대안 결과가 필요합니다."
      );
    let costScope = "full_tca";
    const pins = document.result.inputManifest.tcaInputs.filter((pin) => sameId(pin.alternativeRevisionId, alternative.id)).flatMap((pin) => {
      const fixed = input.workflowTcaSources?.find((source) => sameId(source.runId, pin.runId));
      if (!fixed)
        throw new InvalidInputError(
          "workflowTcaSources",
          "원가 요약의 실제 고정 TCA 원천이 필요합니다."
        );
      assertSameEnterpriseScope(input.portfolio, fixed.boundary);
      assertSameEnterpriseScope(input.portfolio, fixed.ledger);
      const d = fixed.document;
      if (d.fingerprint !== pin.fingerprint || d.inputHash !== pin.inputHash || d.resultHash !== pin.resultHash || d.engineVersion !== pin.engineVersion || (d.engineArtifactHash ?? null) !== pin.engineArtifactHash || d.policyVersion !== pin.policyVersion || !sameId(fixed.boundary.id, pin.boundaryRevisionId) || fixed.boundary.payloadHash !== pin.boundaryHash || !sameId(d.inputManifest.boundaryRevisionId, fixed.boundary.id) || d.inputManifest.boundaryHash !== fixed.boundary.payloadHash || !sameId(d.inputManifest.ledgerRevisionId, fixed.ledger.id) || d.inputManifest.ledgerHash !== fixed.ledger.payloadHash || !sameId(fixed.ledger.boundaryRevisionId, fixed.boundary.id) || !sameEnterprisePeriod(fixed.boundary.period, scope.period) || fixed.boundary.reportingCurrency !== scope.currency)
        throw new InvalidInputError(
          "workflowTcaSources",
          "고정 TCA 입력·결과·원장·경계 hash가 일치해야 합니다."
        );
      const basis = fixed.boundary.recognitionBasis === "nominal_cash" ? "cash" : "period_cost";
      if (basis !== scope.costBasis) return [];
      if (basis === scope.costBasis) {
        if (fixed.boundary.categoryScope.some((category) => category.status === "unknown"))
          costScope = "unknown";
        else if (costScope !== "unknown" && (fixed.boundary.categoryScope.some((category) => category.status === "excluded") || fixed.ledger.lines.some(
          (line) => line.sourceDecisionModel?.costScope === "direct_only"
        )))
          costScope = "direct_only";
      }
      return [
        {
          ...pin,
          ledgerRevisionId: fixed.ledger.id,
          ledgerHash: fixed.ledger.payloadHash,
          economicEventIds: [
            ...new Set(fixed.ledger.lines.map((line) => line.economicEventId))
          ].sort(),
          includedInEconomicEventIds: [
            ...new Set(
              fixed.ledger.lines.flatMap((line) => {
                if (!line.includedInLineId) return [];
                const parent = fixed.ledger.lines.find(
                  (parent2) => sameId(parent2.entityId, line.includedInLineId)
                );
                if (!parent)
                  throw new InvalidInputError(
                    "workflowTcaSources",
                    "고정 원장의 포함 부모가 필요합니다."
                  );
                return [parent.economicEventId];
              })
            )
          ].sort()
        }
      ];
    });
    if (pins.length === 0) costScope = "unknown";
    return [
      {
        organizationId: input.portfolio.organizationId,
        dataMode: input.portfolio.dataMode,
        choiceId: choice.id,
        alternativeRevisionId: alternative.id,
        alternativePayloadHash: alternative.payloadHash,
        evaluationRunId: row.evaluationRunId,
        evaluationFingerprint: document.fingerprint,
        inputManifestHash: document.inputManifestHash,
        resultHash: document.resultHash,
        engineArtifactHash: document.engineArtifactHash,
        period: scope.period,
        currency: scope.currency,
        recognitionBasis: scope.costBasis,
        costScope,
        cost: pins.length ? enterpriseCostFromDto(result.totalCost) : unknownCost("TCA_SOURCE_UNCONFIRMED", ["workflowTcaSources"]),
        syntheticDependency: document.result.syntheticDependency,
        tcaInputs: pins
      }
    ];
  });
}

// src/application/enterprise/portfolio-engine-artifact.ts
var PORTFOLIO_ENGINE_ARTIFACT_HASH = "eb4e4c67d68242c63dc74fbdf462048a466326b6c0e594d82d77c6f81a962fe2";

// src/application/enterprise/use-cases/evaluate-portfolio.ts
function costDto(cost2) {
  if (cost2.status === "calculated")
    return {
      status: "calculated",
      value: { amount: cost2.value.amount.toString(), currency: cost2.value.currency }
    };
  if (cost2.status === "not_applicable")
    return { status: "not_applicable", reasonCode: cost2.reasonCode };
  return {
    status: "unknown",
    reasonCode: cost2.reasonCode,
    missingFields: [...cost2.missingFields],
    ...cost2.knownPartial === void 0 ? {} : {
      knownPartial: {
        amount: cost2.knownPartial.amount.toString(),
        currency: cost2.knownPartial.currency
      }
    }
  };
}
async function evaluatePortfolioReview(input, hasher) {
  const selected = new Set(input.portfolio.selectedChoiceIds.map((id) => id.toLowerCase()));
  for (const choice of input.portfolio.choices.filter(
    (choice2) => selected.has(choice2.id.toLowerCase())
  )) {
    const matches = input.decisionDocuments.filter(
      (row) => row.evaluationRunId.toLowerCase() === choice.evaluationRunId.toLowerCase()
    );
    if (matches.length !== 1)
      throw new InvalidInputError("decisionDocuments", "선택한 안건의 고정 평가가 없거나 중복됐다.");
    const { document: document2 } = matches[0];
    if (document2.format === "ai-cost-dashboard/token-supply-chain-evaluation") {
      const fixed = document2.inputManifest.input;
      assertSameEnterpriseScope(input.portfolio, document2.result.context);
      assertSameEnterpriseScope(input.portfolio, fixed);
      const manifestHash2 = await hasher.sha256Hex(canonicalJson(document2.inputManifest));
      const resultHash3 = await hasher.sha256Hex(canonicalJson(document2.result));
      const fingerprint3 = await hasher.sha256Hex(
        canonicalJson({
          engineVersion: document2.engineVersion,
          inputManifestHash: manifestHash2,
          resultHash: resultHash3
        })
      );
      const alternative2 = input.alternatives.find(
        (row) => row.id.toLowerCase() === choice.alternativeRevisionId.toLowerCase()
      );
      if (document2.version !== 1 || document2.engineVersion !== "token-supply-chain/1" || document2.inputManifestHash !== manifestHash2 || document2.resultHash !== resultHash3 || document2.fingerprint !== fingerprint3 || choice.evaluationFingerprint !== fingerprint3 || fixed.caseRevisionId.toLowerCase() !== choice.caseRevisionId.toLowerCase() || !fixed.canonicalInput.alternatives.some(
        (row) => row.id.toLowerCase() === choice.alternativeRevisionId.toLowerCase() && row.payloadHash === alternative2?.payloadHash
      ))
        throw new InvalidInputError(
          "decisionDocuments",
          "공급망 고정 평가의 범위·대안 개정·해시가 선택과 다르다."
        );
      continue;
    }
    const manifest = document2.result.inputManifest;
    const caseInput = "caseInput" in manifest ? manifest.caseInput : manifest;
    assertSameEnterpriseScope(input.portfolio, document2.result);
    const manifestHash = await hasher.sha256Hex(canonicalJson(document2.result.inputManifest));
    const resultHash2 = await hasher.sha256Hex(canonicalJson(document2.result));
    const fingerprint2 = await hasher.sha256Hex(
      canonicalJson({
        engineVersion: document2.engineVersion,
        inputManifestHash: manifestHash,
        resultHash: resultHash2
      })
    );
    const alternative = input.alternatives.find(
      (row) => row.id.toLowerCase() === choice.alternativeRevisionId.toLowerCase()
    );
    if (document2.version !== 1 || (document2.format === "ai-cost-dashboard/decision-evaluation" ? document2.engineVersion !== "enterprise-decision-1.0.0" : document2.format !== "ai-cost-dashboard/decision-workflow-evaluation" || document2.engineVersion !== "decision-workflow/1") || document2.inputManifestHash !== manifestHash || document2.resultHash !== resultHash2 || document2.fingerprint !== fingerprint2 || fingerprint2 !== choice.evaluationFingerprint || caseInput.caseRevisionId.toLowerCase() !== choice.caseRevisionId.toLowerCase() || !caseInput.alternativeRevisions.some(
      (row) => row.id.toLowerCase() === choice.alternativeRevisionId.toLowerCase() && row.payloadHash === alternative?.payloadHash
    ))
      throw new InvalidInputError(
        "decisionDocuments",
        "안건 평가의 범위·대안 개정·해시가 선택과 다르다."
      );
  }
  const evaluated = evaluatePortfolio({
    ...input,
    workflowCostOverlays: portfolioWorkflowCosts(input)
  });
  const result = {
    ...evaluated,
    inputManifest: {
      ...evaluated.inputManifest,
      engineArtifactHash: PORTFOLIO_ENGINE_ARTIFACT_HASH
    },
    costs: Object.fromEntries(
      ENTERPRISE_RECOGNITION_BASES.map((basis) => [basis, costDto(evaluated.costs[basis])])
    ),
    humanMinutesByRole: Object.fromEntries(
      Object.entries(evaluated.humanMinutesByRole).map(([role, minutes]) => [
        role,
        minutes?.toString() ?? null
      ])
    )
  };
  const inputManifestHash = await hasher.sha256Hex(canonicalJson(result.inputManifest));
  const resultHash = await hasher.sha256Hex(canonicalJson(result));
  const fingerprint = await hasher.sha256Hex(
    canonicalJson({
      engineVersion: ENTERPRISE_PORTFOLIO_ENGINE_VERSION,
      engineArtifactHash: PORTFOLIO_ENGINE_ARTIFACT_HASH,
      inputManifestHash,
      resultHash
    })
  );
  const document = {
    format: "ai-cost-dashboard/portfolio-evaluation",
    version: 2,
    engineArtifactHash: PORTFOLIO_ENGINE_ARTIFACT_HASH,
    engineVersion: ENTERPRISE_PORTFOLIO_ENGINE_VERSION,
    inputManifestHash,
    resultHash,
    fingerprint,
    result
  };
  return deepFreeze(structuredClone(document));
}

// archive-entry.mjs
var money = (value) => Money.of(Decimal.parse(value.amount.toString()), value.currency);
var cost = (value) => value.status === "calculated" ? { ...value, value: money(value.value) } : value.status === "unknown" && value.knownPartial !== void 0 ? { ...value, knownPartial: money(value.knownPartial) } : value;
var lines = (values) => values.map((line) => ({ ...line, cost: cost(line.cost) }));
function evaluateArchivedPortfolioReview(input, hasher) {
  return evaluatePortfolioReview({
    ...input,
    portfolio: { ...input.portfolio, constraints: input.portfolio.constraints.map((constraint) => ["cash", "period_cost", "commitment"].includes(constraint.kind) && constraint.limit !== null ? { ...constraint, limit: money(constraint.limit) } : constraint) },
    alternatives: input.alternatives.map((alternative) => ({ ...alternative, components: alternative.components.map((component) => ({ ...component, costLines: lines(component.costLines) })) })),
    resources: input.resources.map((resource) => ({ ...resource, costLines: lines(resource.costLines) }))
  }, hasher);
}
export {
  evaluateArchivedPortfolioReview
};
