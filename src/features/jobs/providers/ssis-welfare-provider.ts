import { XMLParser } from "fast-xml-parser";
import { guessRegionFromText } from "./base-provider";
import type { JobProviderSearchParams, JobProviderSearchResult, NormalizedJob } from "./types";

/*
  사회복지시설 구인정보 — 한국사회보장정보원 "사회복지시설정보서비스" 의 시설별 구인정보(getFcltByJoInfo2).
  공공데이터포털 15001848. 사회복지시설이 희망이음(사회서비스정보시스템)에 올린 공고다.
  복지넷 목록에서 "SSIS 사회보장정보원" 로고가 붙은 공고와 같은 원본이다.

  - 전국 공고가 한 목록으로 온다(시설마다 부를 필요 없음). 한 번에 최대 100건.
  - 키: WELFARE_JOB_API_KEY (공공데이터포털 일반 인증키, Decoding).
  - 공고마다 원문 주소가 따로 없다(urllnk 는 시스템 첫 화면). 그래서 "지원하러 가기"는 시설 담당 전화로 잇고,
    접수 방법 · 제출 서류 · 연락처를 본문(description)에 적어 둔다.
*/

export const SSIS_WELFARE_SOURCE = "ssis_welfare";
const BASE_URL = "https://apis.data.go.kr/B554287/sclWlfrFcltInfoInqirService2/getFcltByJoInfo2";

const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true });

function str(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const s = String(v).replace(/&#xD;|\r/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return s ? s : undefined;
}

/** "20261231" → "2026-12-31" */
function ymd(v: unknown): string | undefined {
  const s = str(v);
  if (!s || !/^\d{8}$/.test(s)) return undefined;
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

function todayKst(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 고용형태 글자 → 내부 값. */
function employmentType(text?: string): NormalizedJob["employmentType"] {
  if (!text) return undefined;
  if (/시간제|파트|단시간|아르바이트/.test(text)) return "part_time";
  if (/정규/.test(text)) return "full_time";
  if (/계약|기간제|대체|임시|촉탁/.test(text)) return "contract";
  return undefined;
}

function careerRequirement(text?: string): NormalizedJob["careerRequirement"] {
  if (!text) return undefined;
  if (/무관/.test(text)) return "any";
  if (/신입/.test(text)) return "new";
  if (/경력/.test(text)) return "experienced";
  return undefined;
}

/** "● 임금형태 : 월급 / ● 임금형태 : 1,000,000 ~ 2,000,000" → 형태 · 최소 · 최대. "0 ~ 2,000,000" 은 최소 없음 · 최대 200만. */
function parseWage(text?: string): Pick<NormalizedJob, "salaryType" | "salaryMin" | "salaryMax" | "salaryText"> {
  if (!text) return {};
  const type = /월급/.test(text) ? "monthly" : /시급/.test(text) ? "hourly" : /일급/.test(text) ? "daily" : /연봉/.test(text) ? "annual" : undefined;
  const range = text.split("/").pop() ?? "";
  const [fromRaw, toRaw] = range.split("~");
  const num = (s?: string) => {
    const n = Number((s ?? "").replace(/[^\d]/g, ""));
    return n > 0 ? n : undefined;
  };
  const salaryMin = num(fromRaw);
  const max = num(toRaw);
  const salaryMax = max && (!salaryMin || max >= salaryMin) ? max : undefined;
  const label = type === "monthly" ? "월급" : type === "hourly" ? "시급" : type === "daily" ? "일급" : type === "annual" ? "연봉" : "";
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  const amount = salaryMin && salaryMax ? `${won(salaryMin)} ~ ${won(salaryMax)}` : salaryMin ? `${won(salaryMin)} 이상` : salaryMax ? `${won(salaryMax)} 이하` : "";
  const salaryText = amount ? [label, amount].filter(Boolean).join(" ") : label ? `${label} (금액 협의)` : "협의";
  return { salaryType: type, salaryMin, salaryMax, salaryText };
}

/*
  직종 글자 → 워크넷 6자리 직종코드(대표값). 우리 직종 필터 · 추천이 코드 앞자리로 걸러서(job-category-groups.ts),
  고용24 공고와 같은 자리에 걸리게 대표 코드를 붙인다. 못 고르면 "other".
*/
const OCCUPATION_RULES: [RegExp, string][] = [
  // 대표 코드는 운영 고용24 공고에서 가장 많이 쓰이는 코드(앞자리 필터 · 직종 이름 찾기 모두 맞게).
  [/요양보호|방문요양|생활지원사|돌봄사|요양원\s*직원/, "550102"],
  [/간호조무/, "307500"],
  [/간호사/, "304000"],
  [/조리|급식|주방|영양/, "531804"],
  // "생활재활교사" 가 아래 보육(…교사)에 먼저 걸리지 않게 앞에 둔다.
  [/생활재활|재활교사|직업훈련|생활지도/, "231200"],
  [/보육|돌봄교사|아이돌봄|생활복지사|보육사/, "232100"],
  [/운전|차량/, "624102"],
  [/경비|관리인|시설관리/, "542001"],
  [/미화|위생원|청소|환경/, "561101"],
  [/사무|회계|행정|경리/, "026501"],
  [/사회복지|상담|사례관리/, "231100"],
];

/**
 * 직종 글자 → 대표 코드. 시설 이름이 섞인 제목("○○요양원 조리원 채용")보다 관련 직종(relateJssfc)을 먼저 본다 —
 * 제목을 먼저 보면 "요양원" 의 "요양" 에 걸려 조리원이 요양보호사로 간다. 직종 글자로 못 고를 때만 제목을 본다.
 */
function occupationCode(relateJssfc?: string, title?: string): string | undefined {
  const pick = (text?: string) => (text ? OCCUPATION_RULES.find(([re]) => re.test(text))?.[1] : undefined);
  return pick(relateJssfc) ?? pick(title?.replace(/[가-힣]*(요양원|아동센터|복지관|복지원|센터)/g, " "));
}

function sigunguOf(address?: string): string | undefined {
  const parts = (address ?? "").trim().split(/\s+/);
  const first = parts[1];
  if (!first || !/[시군구]$/.test(first)) return undefined;
  const second = parts[2];
  return /시$/.test(first) && second && /구$/.test(second) ? `${first} ${second}` : first;
}

function phone(v?: string): string | undefined {
  const d = (v ?? "").replace(/\D/g, "");
  if (d.length < 9 || d.length > 11) return undefined;
  if (d.startsWith("02")) return d.length === 9 ? `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}` : `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}`;
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

/** 본문: 업무 · 자격 · 제출 서류 · 접수 방법 · 전형 · 연락처 · 기타. 담당자 이름 · 이메일은 넣지 않는다(가려져 오고 개인 정보다). */
function buildDescription(e: Record<string, unknown>, contact?: string): string {
  const lines: [string, string | undefined][] = [
    ["담당 업무", str(e.dtyCntn)],
    ["지원 자격", str(e.applyQlfc)],
    ["모집 인원", str(e.recruitNops) ? `${str(e.recruitNops)}명` : undefined],
    ["경력", str(e.carrCond)],
    ["제출 서류", str(e.sbmtPaper)],
    ["접수 방법", str(e.paperSbmtMth)],
    ["전형 방법", str(e.slctMth)],
    ["복리후생", str(e.etcGiveMtr)],
    ["문의", contact],
    ["기타", str(e.etcMtr)?.replace(/●/g, "·")],
  ];
  return lines
    .filter(([, v]) => v)
    .map(([k, v]) => `[${k}]\n${v}`)
    .join("\n\n");
}

const RAW_KEEP = [
  "fcltCd", "seq", "title", "useYn", "rcrtFld", "relateJssfc", "dtyCntn", "emplStle", "recruitNops", "sbmtPaper",
  "applyQlfc", "accpBgnDe", "accpClseDe", "wageCond", "carrCond", "slctMth", "paperSbmtMth", "etcGiveMtr", "etcMtr",
  "regDt", "chgDt", "progrsSittn", "rcptCloseTpCd", "fcltNm", "fcltZipcd", "fcltAddr", "fcltDtl_1Addr", "fcltTelNo",
  "wrkPrargRegnCd", "wrkBgnTm", "wrkEndTm", "rcrtFldCd",
];

/** "0900" · "1800" → "09:00 ~ 18:00". */
function workHoursOf(e: Record<string, unknown>): string | undefined {
  const t = (v: unknown) => {
    const d = (str(v) ?? "").replace(/\D/g, "");
    return d.length === 4 ? `${d.slice(0, 2)}:${d.slice(2)}` : undefined;
  };
  const from = t(e.wrkBgnTm);
  const to = t(e.wrkEndTm);
  return from && to ? `${from} ~ ${to}` : undefined;
}

export function adaptSsisWelfareEntry(e: Record<string, unknown>, fetchedAt: string): NormalizedJob | null {
  const fcltCd = str(e.fcltCd);
  const seq = str(e.seq);
  const title = str(e.title);
  const companyName = str(e.fcltNm);
  if (!fcltCd || !seq || !title || !companyName) return null;

  const address = [str(e.fcltAddr), str(e.fcltDtl_1Addr)].filter(Boolean).join(" ") || undefined;
  const regionSido = guessRegionFromText(address);
  // 지역을 못 읽으면 넣지 않는다(빈 지역은 서울로 채워져, 서울 공고 · 서울 회원 알림으로 잘못 간다).
  if (!regionSido) return null;
  const contactPhone = phone(str(e.fcltTelNo)) ?? phone(str(e.crgrTelNo));
  const deadline = ymd(e.accpClseDe);
  const isOpen = str(e.useYn) !== "N" && (!deadline || deadline >= todayKst());

  return {
    externalSource: SSIS_WELFARE_SOURCE,
    externalId: `${fcltCd}-${seq}`,
    companyName,
    businessRegistrationNumber: str(e.bizno),
    industryName: "사회복지서비스업",
    title,
    description: buildDescription(e, contactPhone),
    occupationCode: occupationCode(str(e.relateJssfc), title),
    occupationName: str(e.relateJssfc),
    jobCategory: occupationCode(str(e.relateJssfc), title),
    regionSido,
    regionSigungu: sigunguOf(str(e.fcltAddr)),
    address,
    zipCode: str(e.fcltZipcd),
    ...parseWage(str(e.wageCond)),
    employmentType: employmentType(str(e.emplStle)),
    employmentTypeCode: undefined,
    careerRequirement: careerRequirement(str(e.carrCond)),
    qualificationRequirements: str(e.applyQlfc),
    workHours: workHoursOf(e),
    preferentialCodes: [],
    applyDeadline: deadline,
    postedAt: ymd(e.accpBgnDe) ?? ymd(e.regDt),
    sourceUpdatedAt: ymd(e.chgDt),
    // 공고별 원문 주소가 없어 담당 전화로 잇는다(JobApplyButton 이 tel: 이면 "전화로 문의하기").
    sourceUrl: contactPhone ? `tel:${contactPhone.replace(/-/g, "")}` : undefined,
    isActive: isOpen,
    // 원본은 공개 읽기 가능한 칸이라, 남길 항목만 골라 둔다(담당자 이름 · 이메일 · 휴대폰 · 대표자 · 내부 ID 는 빼고).
    rawPayload: Object.fromEntries(RAW_KEEP.filter((k) => e[k] !== undefined).map((k) => [k, e[k]])),
    fetchedAt,
  };
}

export class SsisWelfareJobProvider {
  constructor(private readonly apiKey: string) {}

  getProviderName() {
    return SSIS_WELFARE_SOURCE;
  }

  async searchJobs(params: Pick<JobProviderSearchParams, "page" | "pageSize">): Promise<JobProviderSearchResult & { rawCount: number }> {
    const pageSize = Math.min(100, Math.max(1, params.pageSize));
    const url = new URL(BASE_URL);
    url.searchParams.set("serviceKey", this.apiKey);
    url.searchParams.set("pageNo", String(params.page));
    url.searchParams.set("numOfRows", String(pageSize));
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`사회복지시설 구인정보 HTTP ${res.status}`);
    const parsed = parser.parse(await res.text()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    const header = parsed?.response?.header;
    if (!header || String(header.resultCode) !== "00") {
      const msg = parsed?.OpenAPI_ServiceResponse?.cmmMsgHeader?.errMsg ?? header?.resultMsg ?? "알 수 없는 응답";
      throw new Error(`사회복지시설 구인정보 오류: ${msg}`);
    }
    const body = parsed.response.body ?? {};
    const raw = body.items?.item;
    const entries: Record<string, unknown>[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const fetchedAt = new Date().toISOString();
    const jobs = entries.map((e) => adaptSsisWelfareEntry(e, fetchedAt)).filter((j): j is NormalizedJob => j !== null);
    const totalCount = Number(body.totalCount ?? 0);
    return {
      jobs,
      rawCount: entries.length,
      totalCount,
      page: params.page,
      pageSize,
      hasMore: entries.length === pageSize && params.page * pageSize < totalCount,
    };
  }
}
