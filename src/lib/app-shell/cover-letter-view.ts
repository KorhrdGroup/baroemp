import type { AIResumeReviewResult, CoverLetterSection, CoverLetterTemplateQuestion, ExperienceBankItem } from "@/types";

/*
  앱 자기소개서 쓰기 · 고치기(확정안 cover-letter.tsx CoverLetterNew · CoverLetterEdit, 12/9 59a672e · 04c94bd)가 쓰는 순수 계산.
  화면 코드는 features/app-ui/app-cover-letter-new.tsx · app-cover-letter-edit.tsx.
  - 진단 결과 추천 양식, 경험을 미리 골라 오기(?exp=), 문항 고르기(최대 6개)
  - 고치기: 재료 경험(작성 시작 때 고른 것, 없으면 경험뱅크 전체), AI 초안을 받을 수 있는지, AI 다듬기 결과 줄(잘함 · 보완), 채운 문항 수, 저장할 값
*/

/** 한 자기소개서에 담을 수 있는 문항 수(웹 작성 시작 화면과 같다) */
export const MAX_COVER_QUESTIONS = 6;

/** 돌봄 · 복지 쪽 직업으로 볼 낱말(직업 분류 occupations.category 가 "돌봄" · "복지", 이름에 이런 말이 든 것) */
const CARE_WORDS = ["돌봄", "복지", "요양", "간병", "보육", "병원동행", "장애인활동"];

/**
 * 직업진단 결과로 추천할 자기소개서 양식 code(확정안 "진단 결과 추천" 딱지, 12/9).
 * 가장 잘 맞는 직업(점수 1등)이 돌봄 · 복지면 복지 · 돌봄 양식, 그 밖이면 중장년 재취업 양식(지금까지 한 일을 새 일에 잇는 문항).
 * 진단 결과가 없거나 그 양식이 지금 없으면(관리자가 끔) 추천하지 않는다.
 */
export function recommendCoverTemplate(
  recommendations: { occupationName: string; occupationCategory?: string; totalScore: number }[] | undefined,
  templateCodes: string[],
): string | null {
  if (!recommendations?.length) return null;
  const top = [...recommendations].sort((a, b) => b.totalScore - a.totalScore)[0];
  const text = `${top.occupationCategory ?? ""} ${top.occupationName}`;
  const code = CARE_WORDS.some((w) => text.includes(w)) ? "CARE_WELFARE" : "MIDLIFE";
  return templateCodes.includes(code) ? code : null;
}

/** 처음 골라 둘 경험. 경험 보기에서 "이 경험으로 자기소개서 쓰기"(?exp=)로 왔으면 그 경험만, 아니면 전부(웹과 같다) */
export function initialExperiencePick(ids: string[], exp?: string | null): string[] {
  return exp && ids.includes(exp) ? [exp] : ids;
}

/** 양식의 기본 문항을 최대 개수까지(웹 toPicked 와 같다) */
export function templateQuestions(questions: CoverLetterTemplateQuestion[]): CoverLetterTemplateQuestion[] {
  return questions.slice(0, MAX_COVER_QUESTIONS);
}

/** 문항 알약 누르기: 담겨 있으면 빼고, 아니면 끝에 더한다(꽉 찼으면 그대로). 같은 종류는 하나만 */
export function toggleQuestionPick(list: CoverLetterTemplateQuestion[], entry: CoverLetterTemplateQuestion): CoverLetterTemplateQuestion[] {
  if (list.some((q) => q.questionType === entry.questionType)) return list.filter((q) => q.questionType !== entry.questionType);
  if (list.length >= MAX_COVER_QUESTIONS) return list;
  return [...list, { questionType: entry.questionType, question: entry.question, characterLimit: entry.characterLimit }];
}

/**
 * 고치기 화면에 올려 둘 재료 경험(웹 편집기와 같다). 작성 시작 때 고른 것만, 고른 기록이 없으면(예전 자기소개서) 경험뱅크 전체.
 * 경험뱅크에서 지운 id 는 저절로 빠진다.
 */
export function experiencePool(bank: ExperienceBankItem[], pickedIds: string[] | undefined): ExperienceBankItem[] {
  const ids = pickedIds ?? [];
  return ids.length > 0 ? bank.filter((e) => ids.includes(e.id)) : bank;
}

/** AI 초안을 받을 수 있는지. 재료 경험이 있는데 이 문항에서 전부 뺐을 때만 막는다(없으면 서버가 이력서 경력을 재료로 쓴다) */
export function canMakeDraft(poolSize: number, chosenSize: number): boolean {
  return poolSize === 0 || chosenSize > 0;
}

/** AI로 다듬기 결과를 확정안 줄(잘함 · 보완)로. 웹 편집기와 같은 내용(잘한 점 → 고칠 점) */
export function reviewLines(result: Pick<AIResumeReviewResult, "strengths" | "improvements">): { good: boolean; text: string }[] {
  return [
    ...result.strengths.filter((s) => s.trim()).map((text) => ({ good: true, text })),
    ...result.improvements.filter((i) => i.comment?.trim()).map((i) => ({ good: false, text: i.comment })),
  ];
}

/** 답을 쓴 문항 수 */
export function writtenCount(sections: { content?: string }[]): number {
  return sections.filter((s) => s.content?.trim()).length;
}

/** 글자 수 줄 "120 / 1,000자"(제한이 없으면 "120자") */
export function charCountText(length: number, limit?: number): string {
  const n = length.toLocaleString("ko-KR");
  return limit ? `${n} / ${limit.toLocaleString("ko-KR")}자` : `${n}자`;
}

/**
 * 저장할 값(웹 편집기 buildSavePayload 와 같은 내용). 저장했는지 비교에도 이 값을 쓴다.
 * 문항 id 는 넣지 않는다 — 서버가 저장 때마다 문항을 새로 깔아 id 가 바뀌므로, 넣으면 저장 직후에도 "고친 게 있다"로 보인다.
 */
export function coverSavePayload(id: string, title: string, sections: Pick<CoverLetterSection, "questionType" | "question" | "content" | "characterLimit" | "orderIndex">[]) {
  return {
    coverLetter: { id, title },
    sections: sections.map((s, i) => ({
      questionType: s.questionType,
      question: s.question,
      content: s.content ?? "",
      characterLimit: s.characterLimit,
      orderIndex: s.orderIndex ?? i,
    })),
  };
}
