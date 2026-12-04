import { getSalesLeads } from "@/services/sales-leads.service";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { LoadError } from "@/features/admin/stats/ui/section";
import { SalesLeadsView, type LeadItem } from "@/features/admin/sales-leads-view";
import { kstDate } from "@/lib/utils/kst-time";

/** 한국 날짜로 며칠 지났는지(오늘 신청 = 0). 서버에서 한 번만 계산해 화면 시계와 어긋나지 않게 한다. */
function kstDaysSince(iso: string): number {
  const today = Date.parse(kstDate(new Date().toISOString()));
  const day = Date.parse(kstDate(iso));
  return Number.isNaN(today) || Number.isNaN(day) ? 0 : Math.max(0, Math.round((today - day) / 86_400_000));
}

export default async function AdminSalesLeadsPage({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  await assertAdminPage();
  const { course } = await searchParams;
  // 조회가 실패하면 빈 목록 대신 "못 불러왔다"를 보인다(빈 목록은 "영업 대상 0명"으로 읽힌다).
  let allLeads: Awaited<ReturnType<typeof getSalesLeads>> = [];
  let loadError: string | null = null;
  try {
    allLeads = await getSalesLeads();
  } catch (e) {
    loadError = e instanceof Error ? e.message : String(e);
  }
  // 통계 > 영업 > "어떤 자격증을 팔 수 있나"의 "명단 →"에서 오면 그 자격이 없는 회원만 보인다.
  const courseFilter = course?.trim() || undefined;
  // "공고만 연결" 회원은 과정 제안 대상이 아니라 뺀다(통계 숫자 · 엑셀 요약과 같은 기준).
  const leads = courseFilter ? allLeads.filter((l) => !l.jobOnly && l.missingQualifications.includes(courseFilter)) : allLeads;

  // 같은 번호 중복은 거르기 전 전체 명단으로 센다(자격 필터 화면에서도 중복이 보이게).
  const digits = (p?: string) => (p ? p.replace(/[^0-9]/g, "") : "");
  const phoneCount = new Map<string, number>();
  for (const l of allLeads) {
    const p = digits(l.phone);
    if (p) phoneCount.set(p, (phoneCount.get(p) ?? 0) + 1);
  }

  // 화면에 쓰는 칸만 넘긴다.
  const items: LeadItem[] = leads.map((l) => ({
    userId: l.userId,
    name: l.name,
    phone: l.phone,
    dupPhone: (phoneCount.get(digits(l.phone)) ?? 0) > 1,
    priority: l.priority,
    ageLabel: l.ageLabel,
    regionLabel: l.regionLabel,
    employmentLabel: l.employmentLabel,
    jobName: l.topOccupationName,
    jobScore: l.topOccupationScore,
    proposedCourse: l.proposedCourse,
    salesAngle: l.salesAngle,
    reasons: l.priorityReasons,
    product: l.recommendedProduct,
    productNote: l.productNote,
    jobOnly: l.jobOnly,
    held: l.heldQualifications,
    consult: l.openConsultation
      ? {
          requestedAt: l.openConsultation.requestedAt,
          isNew: l.openConsultation.status === "new",
          statusLabel: l.openConsultation.statusLabel,
          topic: l.openConsultation.topic,
          days: kstDaysSince(l.openConsultation.requestedAt),
        }
      : undefined,
    insurance: l.insurance,
    incomeBand: l.incomeBand,
    trainingWillingness: l.trainingWillingness,
    marketingConsent: l.marketingConsent,
  }));

  return (
    <div className="flex max-w-[1400px] flex-col gap-4">
      {loadError && <LoadError message={loadError} />}
      <SalesLeadsView leads={items} courseFilter={courseFilter} loadFailed={!!loadError} />
    </div>
  );
}
