"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { saveSalesProduct } from "@/services/sales-products.service";
import type { Funding, MinEducation } from "@/lib/products/match";

const MIN_EDUCATION: MinEducation[] = ["none", "high_school", "associate", "bachelor"];
const FUNDING: Funding[] = ["yes", "no", "partial", "unknown"];

/** 줄바꿈 · 쉼표로 나눈 목록 → 앞뒤 공백 없앤 고유 값 */
function list(v: unknown): string[] {
  if (typeof v !== "string") return [];
  return [...new Set(v.split(/[\n,]/).map((s) => s.trim()).filter(Boolean))].slice(0, 50);
}
function text(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/**
 * 권할 상품 저장. 운영 빌드는 Server Action 이 던진 문구를 지우므로 실패는 { ok:false, error } 로 돌려준다.
 * Server Action 은 화면 밖에서도 부를 수 있어 관리자 확인 · 값 확인을 여기서 다시 한다.
 */
export async function saveSalesProductAction(form: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) return { ok: false, error: "관리자만 할 수 있습니다." };

  const id = text(form.get("id"), 64) || undefined;
  const name = text(form.get("name"), 60);
  if (!name) return { ok: false, error: "상품 이름을 적어 주세요." };
  const minEducation = text(form.get("minEducation"), 20) as MinEducation;
  if (!MIN_EDUCATION.includes(minEducation)) return { ok: false, error: "필요 학력을 골라 주세요." };
  const funding = text(form.get("funding"), 20) as Funding;
  if (!FUNDING.includes(funding)) return { ok: false, error: "국비 여부를 골라 주세요." };
  const linkedOccupations = list(form.get("linkedOccupations"));
  if (linkedOccupations.length === 0) return { ok: false, error: "연결 직업을 하나 이상 적어 주세요(이 직업이 1순위인 회원에게 권합니다)." };
  const sortRaw = text(form.get("sortOrder"), 10);
  const sortOrder = sortRaw === "" ? NaN : Number(sortRaw); // 비워 두면 0(맨 먼저)이 아니라 기본 100

  const result = await saveSalesProduct(
    {
      id,
      name,
      summary: text(form.get("summary"), 300),
      linkedOccupations,
      minEducation,
      requiredQualifications: list(form.get("requiredQualifications")),
      excludedQualifications: list(form.get("excludedQualifications")),
      requiresExistingStudent: form.get("requiresExistingStudent") === "on",
      durationNote: text(form.get("durationNote"), 200),
      priceNote: text(form.get("priceNote"), 200),
      funding,
      fundingNote: text(form.get("fundingNote"), 500),
      sortOrder: Number.isFinite(sortOrder) ? Math.round(sortOrder) : 100,
      active: form.get("active") === "on",
    },
    user.id,
  );
  if (result.ok) {
    revalidatePath("/admin/products");
    revalidatePath("/admin/sales-leads");
    revalidatePath("/admin/upsell");
  }
  return result;
}
