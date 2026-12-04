import { unstable_rethrow } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { getUpsellMembers, type UpsellMember, type UpsellSegmentInfo } from "@/services/upsell-segments.service";
import { UpsellView } from "@/features/admin/upsell-view";

/**
 * 관리자 > 업셀링 분류. 직업진단(교육 의향 필수 문항 + 1순위 직업 · 보유 자격 · 학력)과 관리자 > 권할 상품으로
 * 회원을 "○○ 대상"(상품마다) · 공고만 연결 · 해당 없음 · 분류 전으로 나눈다.
 * ?seg=job_now 로 들어오면 그 묶음을 고른 채로 연다(화면이 주소에서 읽는다). 줄을 누르면 회원 상세(활동 기록)로 간다.
 */
export default async function AdminUpsellPage() {
  if (!(await requireAdmin("/admin/upsell"))) return null;

  let members: UpsellMember[] = [];
  let segments: UpsellSegmentInfo[] = [];
  let loadError: string | null = null;
  try {
    ({ members, segments } = await getUpsellMembers());
  } catch (error) {
    unstable_rethrow(error);
    loadError = error instanceof Error ? error.message : "불러오지 못했습니다.";
  }

  return (
    <div className="flex max-w-[1400px] flex-col gap-4">
      {loadError ? (
        <>
          <h1 className="text-2xl font-bold tracking-tight text-[#191C22]">업셀링 분류</h1>
          <p className="rounded-xl bg-rose-50 px-4 py-3 text-body-3 text-rose-700">{loadError}</p>
        </>
      ) : (
        <UpsellView members={members} segments={segments} />
      )}
    </div>
  );
}
