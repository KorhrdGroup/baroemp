"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import {
  reverifyBusiness,
  saveEmployerNotify,
  saveEmployerShop,
  type ReverifyFailure,
  type SaveSettingsResult,
} from "@/services/employer/employer-app.service";

/*
  앱 사장님 화면(더보기 업체 정보 · 알림 설정, 사업자 다시 확인) 저장 액션. 화면은 이 함수를 prop 으로 받아 부른다
  (app-boss-*.tsx 는 서버 함수를 직접 부르지 않아, 디자인을 갈아 끼워도 저장 규칙은 여기 그대로).
*/

const SESSION_LOST = "로그인이 끊겼어요. 다시 로그인해 주세요.";
const TEMP_ERROR = "잠시 문제가 생겼어요. 다시 시도해 주세요.";

const SETTINGS_MESSAGES: Record<Extract<SaveSettingsResult, { ok: false }>["reason"], string> = {
  no_business: "사업자 확인을 먼저 해 주세요.",
  invalid_phone: "대표 번호는 숫자와 - 만 적어 주세요. (예: 031-000-0000)",
  too_long: "너무 길어요. 조금 줄여 주세요.",
  not_ready: "아직 저장할 수 없어요. 잠시 뒤 다시 시도해 주세요.",
};

export interface ShopInput {
  address: string;
  sido: string;
  sigungu: string;
  phone: string;
  contactName: string;
}

export async function saveEmployerShopAction(input: ShopInput): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SESSION_LOST };
  // 서버 액션은 누구나 부를 수 있어 모양을 다시 본다
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  let r: SaveSettingsResult;
  try {
    r = await saveEmployerShop(user.id, {
      address: s(input?.address),
      sido: s(input?.sido),
      sigungu: s(input?.sigungu),
      phone: s(input?.phone),
      contactName: s(input?.contactName),
    });
  } catch (e) {
    console.error("[employer] 업체 정보 저장 실패", e);
    return { error: TEMP_ERROR };
  }
  if (!r.ok) return { error: SETTINGS_MESSAGES[r.reason] };
  revalidatePath("/employer", "layout");
  return {};
}

export async function saveEmployerNotifyAction(input: { newApplicant: boolean; deadline: boolean }): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SESSION_LOST };
  let r: SaveSettingsResult;
  try {
    r = await saveEmployerNotify(user.id, { newApplicant: input?.newApplicant === true, deadline: input?.deadline === true });
  } catch (e) {
    console.error("[employer] 알림 설정 저장 실패", e);
    return { error: TEMP_ERROR };
  }
  if (!r.ok) return { error: SETTINGS_MESSAGES[r.reason] };
  revalidatePath("/employer", "layout");
  return {};
}

const REVERIFY_MESSAGES: Record<ReverifyFailure, string> = {
  no_business: "사업자 확인을 먼저 해 주세요.",
  blocked: "이용이 제한되었어요. 고객센터(02-2135-6513)로 문의해 주세요.",
  invalid: "상호와 대표자 이름을 다시 확인해 주세요.",
  rejected: "상호 · 대표자에는 연락처나 올릴 수 없는 말을 적을 수 없어요. 사업자등록증에 적힌 그대로 적어 주세요.",
  suspended: "휴업 중인 사업자로 나와요. 고객센터(02-2135-6513)로 문의해 주세요.",
  closed: "폐업한 사업자로 나와요. 고객센터(02-2135-6513)로 문의해 주세요.",
  unregistered: "국세청에서 찾을 수 없는 번호예요. 고객센터(02-2135-6513)로 문의해 주세요.",
  unavailable: "국세청 확인이 잠시 안 돼요. 잠시 뒤 다시 시도해 주세요.",
};

export interface ReverifyState {
  ok?: boolean;
  /** 저장했지만 관리자 확인 대기(게시 중 공고도 확인 대기로 바뀜) */
  pending?: boolean;
  error?: string;
  nonce?: number;
}

/** 사업자 다시 확인(정책 7): 같은 번호로 국세청을 다시 조회하고 상호 · 대표자만 고친다 */
export async function reverifyBusinessAction(_prev: ReverifyState, formData: FormData): Promise<ReverifyState> {
  const user = await getCurrentUser();
  if (!user) return { error: SESSION_LOST, nonce: Date.now() };
  let r: Awaited<ReturnType<typeof reverifyBusiness>>;
  try {
    r = await reverifyBusiness(user.id, {
      businessName: String(formData.get("businessName") ?? ""),
      representativeName: String(formData.get("representativeName") ?? ""),
    });
  } catch (e) {
    console.error("[employer] 사업자 다시 확인 실패", e);
    return { error: TEMP_ERROR, nonce: Date.now() };
  }
  if (!r.ok) return { error: REVERIFY_MESSAGES[r.reason], nonce: Date.now() };
  revalidatePath("/employer", "layout");
  return { ok: true, pending: r.pending, nonce: Date.now() };
}
