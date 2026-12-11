import type { CareerGapRequirement, Job, RequirementLevel } from "@/types";

/**
 * Requirement Normalizer (STEP 7.5 스펙 8번).
 *
 * "운전 가능자" / "차량운전 가능" / "운전면허 소지자 우대"처럼 표현이 달라도
 * career_requirements.detection_keywords에 등록된 키워드 중 하나라도 원문에 있으면
 * 같은 canonical requirement(예: driving_available)로 정규화한다.
 *
 * 이 파일은 순수 함수만 담아, Job 원문 -> Requirement 추출과
 * 사용자 Resume/CareerDB 텍스트 -> Requirement 매칭에 동일한 사전을 재사용할 수 있게 한다.
 */

const REQUIRED_MARKERS = ["필수", "반드시", "필요(필수)"];
const PREFERRED_MARKERS = ["우대", "가산점", "있으면 좋음", "선호"];
const ALL_MARKERS = [...REQUIRED_MARKERS, ...PREFERRED_MARKERS];

export function buildJobHaystack(job: Job): { full: string; structured: string } {
  const full = [
    job.title,
    job.companyName,
    job.description,
    job.requirements,
    job.qualificationRequirements,
    job.educationRequirement,
    job.tags?.join(" "),
    job.preferredQualifications?.join(" "),
  ]
    .filter(Boolean)
    .join("\n");
  // "우대" 표현이 구조화 필드(tags/preferredQualifications)에 있는 경우를 별도로 표시해
  // REQUIRED/PREFERRED 판정 시 자유서술 텍스트보다 신뢰도 높게 다룬다.
  const structured = [job.tags?.join(" "), job.preferredQualifications?.join(" ")].filter(Boolean).join(" ");
  return { full, structured };
}

function containsKeyword(haystack: string, keyword: string): boolean {
  return haystack.toLowerCase().includes(keyword.toLowerCase());
}

/**
 * 키워드 주변 텍스트를 보고 REQUIRED/PREFERRED/MENTIONED을 판정한다.
 * "필수"/"우대" 같은 명시적 마커가 원문에 있으면 그 등급을 따르고, 없으면 단순 언급(MENTIONED)으로 둔다.
 * 구조화된 필드(우대사항 태그 등)에서 발견되면 최소 PREFERRED로 취급한다.
 */
export function detectRequirementLevel(haystack: { full: string; structured: string }, keyword: string): RequirementLevel {
  if (!containsKeyword(haystack.full, keyword)) return "MENTIONED";

  // 처음 나온 곳만 보면 "…사회복지사 상주 … 필수: 사회복지사 2급"처럼 뒤에 적힌 조건을 놓친다 — 나온 곳마다 보고 가장 센 등급(12-11)
  const lowerFull = haystack.full.toLowerCase();
  const needle = keyword.toLowerCase();
  let best: RequirementLevel = "MENTIONED";
  for (let idx = lowerFull.indexOf(needle); idx !== -1; idx = lowerFull.indexOf(needle, idx + needle.length)) {
    // 앞뒤 20자 안에서 가장 가까운 표시를 따른다 — "사회복지사 2급 우대, 자동차면허 2종 이상 필수"에서
    // 사회복지사가 뒤 항목의 "필수"를 가져가지 않게(12-11). 거리가 같으면 뒤 표시("요양보호사 필수 운전면허 우대").
    const start = Math.max(0, idx - 20);
    const end = Math.min(lowerFull.length, idx + needle.length + 20);
    const required = nearestMarkerDistance(lowerFull, start, end, idx, idx + needle.length, REQUIRED_MARKERS, ALL_MARKERS);
    const preferred = nearestMarkerDistance(lowerFull, start, end, idx, idx + needle.length, PREFERRED_MARKERS, ALL_MARKERS);
    if (required !== null && (preferred === null || required <= preferred)) return "REQUIRED";
    if (preferred !== null) {
      best = "PREFERRED";
      continue;
    }
    // 같은 줄 앞쪽 머리글("우대사항: 운전가능자, 사회복지사 2급, 엑셀 가능") — 20자보다 멀리 있어도 그 줄 항목 모두에 걸린다
    const header = lineHeaderLevel(lowerFull, idx);
    if (header === "REQUIRED") return "REQUIRED";
    if (header === "PREFERRED") best = "PREFERRED";
  }
  if (best === "MENTIONED" && containsKeyword(haystack.structured, keyword)) return "PREFERRED";
  return best;
}

/** 항목을 가르는 글자. 줄바꿈은 넣지 않는다("필수:\n- 운전면허"처럼 머리글 아래 줄에 적는 공고가 있다) */
const CLAUSE_BREAK = /[,，;·ㆍ/]/;

/** 같은 줄에서 말(idx) 앞에 나온 마지막 머리글의 등급(80자 안). 없으면 null */
function lineHeaderLevel(text: string, idx: number): RequirementLevel | null {
  const lineStart = Math.max(text.lastIndexOf("\n", idx - 1) + 1, idx - 80);
  let before = text.slice(lineStart, idx);
  // 문장이 끝났으면 거기서부터("필수: 이력서 제출. 근무시간 … 요양보호사 자격증 소지자"의 필수는 요양보호사 것이 아니다)
  const sentenceEnds = [...before.matchAll(/[.。]\s/g)];
  if (sentenceEnds.length) before = before.slice((sentenceEnds.at(-1)?.index ?? 0) + 1);
  let level: RequirementLevel | null = null;
  for (const m of before.matchAll(/(필수|반드시|우대|가산점|선호)\s*(사항|조건|자격|요건)?\s*[:：]/g)) {
    level = m[1] === "필수" || m[1] === "반드시" ? "REQUIRED" : "PREFERRED";
  }
  return level;
}

/** 표시 바로 뒤가 부정이면 그 표시는 세지 않는다("운전면허 필수 아님", "자격 필수 아닙니다") */
const NEGATED_AFTER = /^\s*(아님|아닙|아니|않|무관)/;
/** 앞 표시가 머리글인지("필수:", "우대 사항 :") — 머리글은 쉼표로 이어 적은 항목 모두에 걸린다 */
const HEADER_AFTER = /^\s*(사항|조건|자격|요건)?\s*[:：]/;

/**
 * [start, end) 안에 있는 표시 중 말(kwStart~kwEnd)에 가장 가까운 것까지의 글자 수. 없으면 null.
 * - 말 안에 든 표시("운전 우대"의 우대)는 거리 0 — 말 자체가 등급을 말한다
 * - 앞 표시는 머리글("필수: A, B")이 아니면 사이에 쉼표 등이 있을 때 다른 항목 것("…우대, 자동차면허 필수")
 * - 뒤 표시는 사이에 다른 표시가 없으면 쉼표를 넘어도 이 말에 걸린다("사회복지사 2급, 요양보호사 우대")
 */
function nearestMarkerDistance(
  text: string,
  start: number,
  end: number,
  kwStart: number,
  kwEnd: number,
  markers: string[],
  allMarkers: string[],
): number | null {
  let nearest: number | null = null;
  for (const marker of markers) {
    const m = marker.toLowerCase();
    for (let at = text.indexOf(m, start); at !== -1 && at + m.length <= end; at = text.indexOf(m, at + 1)) {
      if (NEGATED_AFTER.test(text.slice(at + m.length, at + m.length + 6))) continue;
      let distance: number;
      if (at < kwEnd && at + m.length > kwStart) distance = 0;
      else if (at + m.length <= kwStart) {
        const between = text.slice(at + m.length, kwStart);
        // 머리글이 아니면 항목 · 줄을 넘지 않는다
        if ((CLAUSE_BREAK.test(between) || between.includes("\n")) && !HEADER_AFTER.test(between)) continue;
        distance = kwStart - (at + m.length);
      } else {
        const between = text.slice(kwEnd, at);
        // 뒤 표시는 줄을 넘지 않고, 뒤 항목을 이끄는 머리글("…사회복지사\n우대사항 : 운전면허", "요양보호사, 우대사항: …")이면 이 말 것이 아니다
        if (between.includes("\n") || HEADER_AFTER.test(text.slice(at + m.length, at + m.length + 8))) continue;
        if (CLAUSE_BREAK.test(between) && allMarkers.some((other) => between.includes(other.toLowerCase()))) continue;
        // 거리가 같으면 뒤 표시를 따른다(한국어 공고는 "자격 + 우대/필수" 순서가 흔하다)
        distance = at - kwEnd - 0.5;
      }
      if (nearest === null || distance < nearest) nearest = distance;
    }
  }
  return nearest;
}

const LEVEL_RANK: Record<RequirementLevel, number> = { MENTIONED: 0, PREFERRED: 1, REQUIRED: 2 };

/**
 * 공고 글을 읽을 때만 더 찾는 말(12-11). career_requirements.detection_keywords 는 회원 이력서 쪽 비교에도 쓰여
 * 넓히면 "사회복지사 준비 중"도 자격 있음으로 잡힌다 — 그래서 공고 쪽에만 더한다.
 * 실제 공고에서 놓친 표현: "운전면허 2종", "운전면허 자격증", "자동차면허증", "운전가능 자", "사회복지사 자격증", "엑셀 활용가능자".
 */
const JOB_TEXT_EXTRA_KEYWORDS: Record<string, string[]> = {
  driving_available: ["운전면허", "자동차면허", "자동차 면허", "운전 가능자", "운전가능 자", "차량 운전", "자차 소지", "자차소지", "1종 보통", "2종 보통"],
  social_worker_level_2: ["사회복지사"],
  computer_document: ["엑셀", "워드프로세서", "컴퓨터 가능", "컴퓨터 사용", "컴퓨터 능숙", "pc 활용", "itq"],
};

/** 공고 글에서 이 요구조건을 찾을 말 전부(사전 말 + 공고 쪽에만 더한 말) */
function jobTextKeywords(requirement: CareerGapRequirement): string[] {
  return [...requirement.detectionKeywords, ...(JOB_TEXT_EXTRA_KEYWORDS[requirement.key] ?? [])];
}

/** 공고 글에 나온 말들 중 가장 센 등급과 그 말. 하나도 안 나오면 null */
function strongestTextMatch(haystack: { full: string; structured: string }, keywords: string[]): { keyword: string; level: RequirementLevel } | null {
  let found: { keyword: string; level: RequirementLevel } | null = null;
  for (const keyword of keywords) {
    if (!containsKeyword(haystack.full, keyword)) continue;
    const level = detectRequirementLevel(haystack, keyword);
    if (!found || LEVEL_RANK[level] > LEVEL_RANK[found.level]) found = { keyword, level };
    if (level === "REQUIRED") break;
  }
  return found;
}


/**
 * 직종코드가 곧 법정 자격인 경우.
 *
 * 한국 채용공고는 "요양보호사 자격 필수"라고 쓰지 않고 그냥 "요양보호사 모집"이라고 쓴다.
 * 자격이 직종명에 녹아 있어서 "필수"·"반드시" 마커가 붙지 않고, 그래서 키워드 주변만
 * 보는 detectRequirementLevel 은 실제 공고 12건 중 1건에서만 REQUIRED 를 냈다.
 *
 * 요양보호사·사회복지사는 자격 없이는 그 일을 할 수 없는 법정 자격이므로,
 * 고용24 직종코드로 걸러 REQUIRED 로 본다. 제목 문구보다 직종코드가 넓게 잡는다
 * (5501xx 공고 중 제목에 "요양보호"가 있는 건 79%, 2311xx 는 68.5%).
 */
const OCCUPATION_CODE_REQUIREMENTS: { prefix: string; requirementKey: string; label: string }[] = [
  { prefix: "5501", requirementKey: "care_worker_certificate", label: "요양보호사 직종(고용24 5501xx)" },
  { prefix: "2311", requirementKey: "social_worker_level_2", label: "사회복지사 직종(고용24 2311xx)" },
  { prefix: "2321", requirementKey: "childcare_teacher_level_2", label: "보육교사 직종(고용24 2321xx)" },
  // 2123 사서 규칙은 뺐다 — 게시 중 2123 공고 14건이 모두 특수교사 · 보육교사 공고였다(12-11 Opus 리뷰)
];

/** 이 공고의 직종코드가 해당 자격을 전제로 하는지. */
function matchOccupationRequirement(job: Job, requirementKey: string): string | null {
  const code = job.occupationCode?.trim();
  if (!code) return null;
  const rule = OCCUPATION_CODE_REQUIREMENTS.find(
    (r) => r.requirementKey === requirementKey && code.startsWith(r.prefix),
  );
  return rule ? rule.label : null;
}

/**
 * 자격 이름을 품은 다른 말을 가린다 — 「사회복지사업법」에 "사회복지사"가 들어 있어 조리원 · 운전원 공고에
 * "사회복지사 2급 필수"가 붙었다(12-11 Opus 리뷰: "(공통)필수 사회복지사업법에 따라 …"). 글자 수는 그대로 둔다.
 */
function maskFalseFriends(text: string): string {
  return text.replace(/사회복지사업(?!무)/g, "사회복지_업"); // "사회복지사업무"(사회복지사 업무)는 그대로
}

export interface ExtractedJobRequirement {
  requirementId: string;
  requirementLevel: RequirementLevel;
  sourceText: string;
  confidence: number;
}

/**
 * Job 원문에서 career_requirements 목록을 기준으로 표준화된 요구조건을 추출한다 (스펙 7번).
 * V1은 Rule/Keyword 기반이며, 향후 AI Classification으로 교체하더라도
 * 반환 타입(ExtractedJobRequirement[])은 그대로 유지할 수 있게 설계했다.
 */
export function extractJobRequirements(job: Job, requirements: CareerGapRequirement[]): ExtractedJobRequirement[] {
  const raw = buildJobHaystack(job);
  const haystack = { full: maskFalseFriends(raw.full), structured: maskFalseFriends(raw.structured) };
  const results: ExtractedJobRequirement[] = [];

  for (const requirement of requirements) {
    // Work24 pfPreferential 코드(14=운전가능자)는 자유서술 텍스트보다 신뢰도가 높은 구조화 신호다.
    if (requirement.key === "driving_available" && job.preferentialCodes?.includes("14")) {
      results.push({ requirementId: requirement.id, requirementLevel: "PREFERRED", sourceText: "pfPreferential=14", confidence: 1 });
      continue;
    }

    const match = strongestTextMatch(haystack, jobTextKeywords(requirement));

    // 직종코드는 자유서술보다 신뢰도가 높다. 자격이 직종명에 녹아 있어 본문에 "필수"가 안 붙는 공고를 여기서 REQUIRED 로 건진다.
    // 단 공고 글에 그 자격이 한 번도 안 나오면 건지지 않는다(요양 코드 생활지원사 공고에 "요양보호사 필수"가 붙었다, 12-11),
    // 글에 "우대"로만 적혀 있으면 글을 따른다("사회복지사 2급 이상 소지자 우대"가 필수로 나왔다).
    const occupationLabel = match ? matchOccupationRequirement(job, requirement.key) : null;
    if (occupationLabel && match) {
      const level: RequirementLevel = match.level === "PREFERRED" ? "PREFERRED" : "REQUIRED";
      results.push({ requirementId: requirement.id, requirementLevel: level, sourceText: occupationLabel, confidence: 0.95 });
      continue;
    }

    if (!match) continue;
    results.push({ requirementId: requirement.id, requirementLevel: match.level, sourceText: match.keyword, confidence: 0.85 });
  }

  return results;
}

/** 사용자 Resume/CareerDB 자유 텍스트에 특정 Requirement의 키워드가 등장하는지 검사한다 (EXPERIENCE_TEXT/SKILL_KEYWORD 매칭용). */
export function textMentionsRequirement(text: string | undefined | null, requirement: CareerGapRequirement): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return requirement.detectionKeywords.some((keyword) => lower.includes(keyword.toLowerCase()));
}

/** 이름 기반 목록(자격명/스킬명)에서 Requirement와 매칭되는 항목이 있는지 검사한다. */
export function namesMatchRequirement(names: string[], requirement: CareerGapRequirement): boolean {
  return names.some((name) => requirement.detectionKeywords.some((keyword) => name.includes(keyword) || keyword.includes(name)));
}
