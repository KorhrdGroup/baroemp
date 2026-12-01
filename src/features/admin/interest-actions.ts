"use server";

import { getInterestRelated, type InterestKeyword, type InterestKind } from "@/services/interest-keywords.service";

/** 버블을 눌렀을 때: 그 말에 관심 둔 사람들이 함께 관심 둔 다른 말(관리자만, 서비스에서 다시 확인). */
export async function loadInterestRelatedAction(days: number, kind: InterestKind, key: string): Promise<InterestKeyword[]> {
  return getInterestRelated(days, kind, key);
}
