import { notFound } from "next/navigation";
import { UserCrmDetailView, type MemberSalesSummary } from "@/features/admin/user-crm-detail";
import { getUserCrmDetail } from "@/services/user-crm.service";
import { getSalesLeads } from "@/services/sales-leads.service";
import { getMemberAssessmentAnswers, listMemberNotes } from "@/services/member-extras.service";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await assertAdminPage();
  const { id } = await params;
  const detail = await getUserCrmDetail(id);
  if (!detail) notFound();

  // 영업 등급 · 권할 상품(9 · 13번), 직업진단 답(14번), 관리자 메모(12번). 하나가 실패해도 나머지는 보인다.
  const [sales, answers, notes] = await Promise.all([
    getSalesLeads({ userIds: [id] })
      .then((rows): { data: MemberSalesSummary | null } => {
        const l = rows.find((r) => r.userId === id);
        if (!l) return { data: null };
        return {
          data: {
            priority: l.priority,
            salesAngle: l.salesAngle,
            reasons: l.priorityReasons,
            actions: l.actions,
            ageLabel: l.ageLabel,
            regionLabel: l.regionLabel,
            employmentLabel: l.employmentLabel,
            topOccupationName: l.topOccupationName,
            topOccupationScore: l.topOccupationScore,
            heldQualifications: l.heldQualifications,
            proposedCourse: l.proposedCourse,
            product: l.recommendedProduct,
            productNote: l.productNote,
            jobOnly: l.jobOnly,
          },
        };
      })
      .catch((e) => ({ data: null, error: `영업 등급을 불러오지 못했습니다: ${message(e)}` })),
    getMemberAssessmentAnswers(id)
      .then((data) => ({ data }))
      .catch((e) => ({ data: undefined, error: message(e) })),
    listMemberNotes(id)
      .then((list) => ({ list }))
      .catch((e) => ({ list: [], error: message(e) })),
  ]);

  return <UserCrmDetailView detail={detail} sales={sales} answers={answers} notes={notes} />;
}
