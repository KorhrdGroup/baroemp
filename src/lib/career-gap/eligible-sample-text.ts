/*
  "내 조건과 맞는(지원 가능) 공고 N건" 문구에 표본을 밝힌다.
  경력 갭은 직종 공고를 통째로 읽지 않고 최근 공고 최대 1,000건(MARKET_SAMPLE_MAX_JOBS)에서 센다 —
  숫자만 보이면 직종 전체에서 그만큼이라고 읽히므로 "최근 공고 1,000건 중"을 붙인다.
  표본 수를 모르는 옛 결과는 예전 문구 그대로(빈 문자열 · 예전 문장).
*/

function count(n: number): string {
  return n.toLocaleString("ko-KR");
}

/** 첨삭 카드: "최근 공고 1,000건 중 " (표본 수가 있을 때만, 뒤에 공백 포함). */
export function eligibleSamplePrefix(sampleSize: number | undefined): string {
  return typeof sampleSize === "number" && sampleSize > 0 ? `최근 공고 ${count(sampleSize)}건 중 ` : "";
}

/** 관리자 회원 상세: 표본에서 센 분석이면 표본 상한을 밝히고, 옛 분석은 예전 문구. */
export function crmEligibleJobText(eligibleCount: number, sampleCap: number | undefined): string {
  if (typeof sampleCap === "number" && sampleCap > 0) {
    return `최근 공고(최대 ${count(sampleCap)}건) 중 지원가능 ${count(eligibleCount)}건`;
  }
  return `현재 지원가능공고 ${eligibleCount}건`;
}
