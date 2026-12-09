/*
  지원금 찾기 결과 묶기(앱 지원금 탭, 12/9 8차 리뷰). 웹 결과(services/support-search.service.ts getSupportResultView)와
  같은 규칙을 순수 함수로 옮겨 둔 것: 앱은 제도 690여 건을 통째로 읽지 않고 매칭된 제도만 읽어 이 함수로 묶는다.
  웹 함수와 같은 입력에 같은 결과를 내는지는 support-result.test.ts 가 웹 함수와 나란히 돌려 확인한다.
  - 제도를 못 찾은 매칭(비활성 · 관련도 미달 · 지워짐)과 사업주 전용 제도는 뺀다(웹과 같다)
  - 등급이 없으면 "확인 필요"로 센다
  - 묶음 안은 점수 높은 차례, 묶음은 많은 차례(같으면 매칭에 먼저 나온 분야부터: 안정 정렬)
  - totalCount 는 웹과 같이 매칭 수 그대로(뺀 것도 센다)
*/
import { SUPPORT_CATEGORY_LABELS, type MatchResult, type SupportCategory, type SupportEligibilityGrade, type SupportProgram } from "@/types";

export type SupportResultProgram = Pick<SupportProgram, "id" | "category" | "audience">;

export interface SupportResultGroup<P extends SupportResultProgram> {
  category: SupportCategory;
  label: string;
  items: { program: P; matchResult: MatchResult }[];
}

export interface SupportResultGroups<P extends SupportResultProgram> {
  gradeCounts: Record<SupportEligibilityGrade, number>;
  totalCount: number;
  categories: SupportResultGroup<P>[];
}

export function groupSupportMatches<P extends SupportResultProgram>(matchResults: MatchResult[], programs: Iterable<P>): SupportResultGroups<P> {
  const programById = new Map<string, P>();
  for (const p of programs) programById.set(p.id, p);

  const gradeCounts: Record<SupportEligibilityGrade, number> = { HIGH: 0, MEDIUM: 0, CHECK_REQUIRED: 0, LOW: 0 };
  const byCategory = new Map<SupportCategory, { program: P; matchResult: MatchResult }[]>();

  for (const matchResult of matchResults) {
    const program = programById.get(matchResult.targetId);
    if (!program) continue;
    if ((program.audience ?? "personal") === "business") continue;
    const grade = (matchResult.grade as SupportEligibilityGrade) ?? "CHECK_REQUIRED";
    gradeCounts[grade] = (gradeCounts[grade] ?? 0) + 1;
    const list = byCategory.get(program.category) ?? [];
    list.push({ program, matchResult });
    byCategory.set(program.category, list);
  }

  const categories = [...byCategory.entries()]
    .map(([category, items]) => ({
      category,
      label: SUPPORT_CATEGORY_LABELS[category] ?? category,
      items: items.sort((a, b) => b.matchResult.score - a.matchResult.score),
    }))
    .sort((a, b) => b.items.length - a.items.length);

  return { gradeCounts, totalCount: matchResults.length, categories };
}

/** 결과 카드 노출 기록에 쓸 위 몇 장(웹 결과 화면과 같은 8장, 묶음 차례대로). */
export function topSupportMatches<P extends SupportResultProgram>(categories: SupportResultGroup<P>[], limit = 8) {
  return categories
    .flatMap((c) => c.items)
    .slice(0, limit)
    .map(({ program, matchResult }) => ({
      supportProgramId: program.id,
      matchScore: matchResult.score,
      eligibilityGrade: String(matchResult.grade ?? "CHECK_REQUIRED"),
    }));
}

/** 매칭된 제도 번호를 겹침 없이, 주소 길이 한도에 걸리지 않게 묶음으로 나눈다. */
export function chunkIds(ids: Iterable<string>, size: number): string[][] {
  const unique = [...new Set(ids)];
  const out: string[][] = [];
  for (let i = 0; i < unique.length; i += size) out.push(unique.slice(i, i + size));
  return out;
}
