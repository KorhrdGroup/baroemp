"use server";

import { revalidatePath } from "next/cache";

import type {
  AICoverLetterDraftResult,
  AIResumeReviewResult,
  CoverLetter,
  CoverLetterDetail,
  CoverLetterDetailSaveInput,
  CoverLetterTemplate,
  CoverLetterTemplateQuestion,
  ResumeMarketComparisonView,
} from "@/types";

export type CoverLetterSaveActionInput = Omit<CoverLetterDetailSaveInput, "coverLetter"> & {
  coverLetter: Omit<CoverLetterDetailSaveInput["coverLetter"], "userId"> & { id: string };
};
import { requireSessionUser } from "@/lib/auth/session";
import { getCoverLetterRepository, getCoverLetterTemplateRepository, getResumeRepository } from "@/lib/repositories";
import { getExperienceBankRepository } from "@/lib/repositories/experience-bank-repository";
import { isOwnResume, keepOwnIds } from "@/lib/cover-letter/owned-links";
import {
  createCoverLetterFromTemplate,
  deleteCoverLetter,
  getCoverLetterDetail,
  listCoverLettersForUser,
  saveCoverLetterDetail,
} from "@/services/cover-letter.service";
import { generateCoverLetterDraftWithAI, reviewCoverLetterSectionWithAI } from "@/services/ai-resume.service";
import { getCoverLetterMarketComparison } from "@/services/resume-market-comparison.service";
import type { AiConsentRequired } from "@/lib/ai/ai-consent";
import { checkAiConsent } from "@/features/ai-consent/ai-consent.server";

async function requireOwnCoverLetter(coverLetterId: string): Promise<CoverLetter> {
  const user = await requireSessionUser();
  const coverLetter = await getCoverLetterRepository().findById(coverLetterId);
  if (!coverLetter || coverLetter.userId !== user.id) {
    throw new Error("본인의 자기소개서만 접근할 수 있습니다.");
  }
  return coverLetter;
}

/**
 * 화면에서 받은 연결(이력서 · 재료 경험)을 본인 것으로만 좁힌다. 남의 이력서면 거절하고, 남의 · 없는 경험 id 는 뺀다.
 * 빈 이력서 id("")는 보내지 않은 것과 같게 뺀다(uuid 칸에 "" 를 쓰면 DB 오류). 보내지 않은 칸은 건드리지 않는다(undefined 그대로).
 */
async function ownLinks<T extends { resumeId?: string; experienceBankIds?: string[] }>(userId: string, input: T): Promise<T> {
  const out = { ...input };
  if (out.resumeId === "") out.resumeId = undefined;
  if (out.resumeId) {
    const resume = await getResumeRepository().findById(out.resumeId);
    if (!isOwnResume(resume, userId)) throw new Error("연결할 이력서를 찾을 수 없어요. 다시 해 주세요.");
  }
  if (out.experienceBankIds?.length) {
    const mine = await getExperienceBankRepository().findAll({ userId });
    out.experienceBankIds = keepOwnIds(out.experienceBankIds, mine.map((e) => e.id));
  }
  return out;
}

export async function listCoverLetterTemplatesAction(): Promise<CoverLetterTemplate[]> {
  const templates = await getCoverLetterTemplateRepository().findAll({ status: "active" });
  return [...templates].sort((a, b) => a.orderIndex - b.orderIndex);
}

export async function listMyCoverLettersAction(): Promise<CoverLetter[]> {
  const user = await requireSessionUser();
  return listCoverLettersForUser(user.id);
}

export async function getMyCoverLetterDetailAction(coverLetterId: string): Promise<CoverLetterDetail | null> {
  await requireOwnCoverLetter(coverLetterId);
  return getCoverLetterDetail(coverLetterId);
}

export async function createCoverLetterAction(input: {
  templateId: string;
  title?: string;
  resumeId?: string;
  targetJobId?: string;
  targetOccupationId?: string;
  /** 작성 시작 화면에서 고른 문항. 비우면 양식의 기본 문항을 쓴다. */
  questions?: CoverLetterTemplateQuestion[];
  /** 작성 시작 화면에서 고른 재료 경험 */
  experienceBankIds?: string[];
}): Promise<CoverLetterDetail> {
  const user = await requireSessionUser();
  return createCoverLetterFromTemplate({ ...(await ownLinks(user.id, input)), userId: user.id });
}

export async function saveCoverLetterAction(input: CoverLetterSaveActionInput): Promise<CoverLetterDetail> {
  if (!input.coverLetter.id) throw new Error("coverLetter.id가 필요합니다.");
  const coverLetter = await requireOwnCoverLetter(input.coverLetter.id);
  // 저장 때 이력서 · 재료 경험을 바꿔 보내도 본인 것만(지금 화면들은 이 칸을 보내지 않는다)
  const fields = await ownLinks(coverLetter.userId, input.coverLetter);
  return saveCoverLetterDetail({ ...input, coverLetter: { ...fields, userId: coverLetter.userId } });
}

export async function deleteCoverLetterAction(coverLetterId: string): Promise<void> {
  await requireOwnCoverLetter(coverLetterId);
  await deleteCoverLetter(coverLetterId);
  // 목록은 서버 컴포넌트라 캐시를 비워야 삭제 결과가 화면에 반영된다.
  revalidatePath("/resume");
}

export async function reviewCoverLetterSectionAiAction(input: {
  coverLetterId: string;
  question: string;
  content: string;
}): Promise<AIResumeReviewResult | AiConsentRequired> {
  // 자기소개서 내용을 외부 AI(Anthropic Claude, 미국)로 보낸다 — 본인 확인 뒤 동의부터(없으면 보내지 않고 동의 필요를 돌려준다).
  const coverLetter = await requireOwnCoverLetter(input.coverLetterId);
  const gate = await checkAiConsent(coverLetter.userId);
  if (gate) return gate;
  return reviewCoverLetterSectionWithAI(input);
}

export async function getCoverLetterMarketComparisonAction(coverLetterId: string): Promise<ResumeMarketComparisonView> {
  await requireOwnCoverLetter(coverLetterId);
  return getCoverLetterMarketComparison(coverLetterId);
}

export async function generateCoverLetterDraftAiAction(input: {
  coverLetterId: string;
  question: string;
  questionType: string;
  characterLimit?: number;
  candidateExperiences: { title: string; situation?: string; task?: string; action?: string; result?: string }[];
}): Promise<AICoverLetterDraftResult | AiConsentRequired> {
  const coverLetter = await requireOwnCoverLetter(input.coverLetterId);
  const gate = await checkAiConsent(coverLetter.userId);
  if (gate) return gate;
  return generateCoverLetterDraftWithAI(input);
}
