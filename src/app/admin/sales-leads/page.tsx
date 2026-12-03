import { getSalesLeads } from "@/services/sales-leads.service";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { LoadError } from "@/features/admin/stats/ui/section";
import { SalesLeadsView, type LeadItem } from "@/features/admin/sales-leads-view";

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
  const leads = courseFilter ? allLeads.filter((l) => l.missingQualifications.includes(courseFilter)) : allLeads;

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
