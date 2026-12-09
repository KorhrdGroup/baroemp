import { redirect } from "next/navigation";
import { FileText, MessageSquareText, Users } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getBusinessByUser, isPhoneVerified } from "@/services/employer/employer-business.service";
import { EmployerHead } from "@/features/employer/employer-head";
import { EmployerRegisterSteps } from "@/features/employer/employer-register-steps";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { formatPhone } from "@/lib/utils/phone";

export const metadata = { title: "사업자 등록 | 사장님 보드" };

const BENEFITS = [
  { icon: FileText, title: "구인 공고를 직접 올려요", body: "일자리 찾기 목록에 ‘사장님 직접’ 공고로 보여요." },
  { icon: Users, title: "지원자 이력서를 바로 봐요", body: "구직자가 바로취업에서 쓴 이력서로 지원해요." },
  { icon: MessageSquareText, title: "새 지원은 문자로 알려 드려요", body: "인증한 휴대폰으로 보내 드려요." },
];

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
    <div className="draft3-theme page-gray bg-baro-page">
      <EmployerHead
        crumbs={[{ label: "사장님 보드", href: "/employer" }, { label: "사업자 등록" }]}
        title="사장님 보드 시작하기"
        description="휴대폰 인증과 사업자 확인을 마치면 바로 구인 공고를 올릴 수 있어요."
      />
      <div className="mx-auto grid max-w-5xl items-start gap-8 px-4.5 pt-10 pb-24 lg:grid-cols-[minmax(0,1fr)_320px] lg:px-8">
        <div className="mp-rise" style={{ ["--mp-d" as string]: "120ms" }}>
          <EmployerRegisterSteps initiallyVerified={verified} defaultPhone={defaultPhone} />
        </div>
        <aside className="mp-rise rounded-card bg-white p-6" style={{ ["--mp-d" as string]: "160ms" }}>
          <p className="text-body-1 font-bold text-slate-900">사장님 보드로 이런 걸 해요</p>
          <ul className="mt-5 space-y-5">
            {BENEFITS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-3">
                <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
                  <Icon className="size-5" />
                </span>
                <div>
                  <p className="text-body-2 font-semibold text-slate-900">{title}</p>
                  <p className="mt-0.5 text-body-3 font-medium break-keep text-slate-600">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
