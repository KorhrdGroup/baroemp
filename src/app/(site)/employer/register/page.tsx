import { redirect } from "next/navigation";
import { PageHead } from "@/components/layout/page-head";
import { requireUser } from "@/lib/auth/session";
import { getBusinessByUser, isPhoneVerified } from "@/services/employer/employer-business.service";
import { BusinessRegisterForm } from "@/features/employer/business-register-form";
import { PointPhoneVerify } from "@/features/points/point-phone-verify";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { formatPhone } from "@/lib/utils/phone";

export const metadata = { title: "사업자 등록 | 사장님 보드" };

export default async function EmployerRegisterPage() {
  const user = await requireUser("/employer/register");
  if (await getBusinessByUser(user.id)) redirect("/employer");
  const verified = await isPhoneVerified(user.id);
  // 인증 전이면 회원 정보의 번호를 미리 채워 둔다(교육포인트 화면과 같은 방식).
  let defaultPhone = "";
  if (!verified) {
    const { data } = (await createAdminSupabaseClient()?.from("profiles").select("phone").eq("id", user.id).maybeSingle()) ?? { data: null };
    const phone = (data as { phone: string | null } | null)?.phone;
    defaultPhone = phone ? formatPhone(phone) : "";
  }
  return (
    <div className="draft3-theme page-fill">
      <PageHead crumbs={[{ label: "사장님 보드", href: "/employer" }, { label: "사업자 등록" }]} title="사업자 등록" description="사업자를 확인하면 바로 구인 공고를 올릴 수 있어요." />
      <div className="mx-auto max-w-xl px-4.5 py-8">
        {verified ? (
          <BusinessRegisterForm />
        ) : (
          <PointPhoneVerify pending={0} defaultPhone={defaultPhone} purpose="employer" />
        )}
      </div>
    </div>
  );
}
