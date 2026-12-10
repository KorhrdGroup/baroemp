import { redirect } from "next/navigation";
import { Check, FileText, MessageSquareText, Users } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getBusinessByUser, isPhoneVerified } from "@/services/employer/employer-business.service";
import { BusinessRegisterForm } from "@/features/employer/business-register-form";
import { EmployerHead } from "@/features/employer/employer-head";
import { PointPhoneVerify } from "@/features/points/point-phone-verify";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { formatPhone } from "@/lib/utils/phone";
import { cn } from "@/lib/utils";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { sanitizeNextPath } from "@/lib/auth/redirect";
import { registerBusinessAction } from "@/features/employer/employer-actions";
import { reverifyBusinessAction } from "@/features/employer/employer-app-actions";
import { AppBossBiz } from "@/features/app-ui/app-boss-biz";
import { bossBizView } from "@/features/app-ui/app-boss-data";

export const metadata = { title: "사업자 등록 | 사장님 보드" };

const STEPS = ["휴대폰 인증", "사업자 확인", "공고 올리기"];

const BENEFITS = [
  { icon: FileText, title: "구인 공고를 직접 올려요", body: "일자리 찾기 목록에 ‘사장님 직접’ 공고로 보여요." },
  { icon: Users, title: "지원자 이력서를 바로 봐요", body: "구직자가 바로취업에서 쓴 이력서로 지원해요." },
  { icon: MessageSquareText, title: "새 지원은 문자로 알려 드려요", body: "인증한 휴대폰으로 보내 드려요." },
];

/** 인증 전이면 회원 정보의 번호를 미리 채워 둔다(교육포인트 화면과 같은 방식). */
async function profilePhone(userId: string): Promise<string> {
  const { data } = (await createAdminSupabaseClient()?.from("profiles").select("phone").eq("id", userId).maybeSingle()) ?? { data: null };
  const phone = (data as { phone: string | null } | null)?.phone;
  return phone ? formatPhone(phone) : "";
}

export default async function EmployerRegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const user = await requireUser("/employer/register");
  if (await isAppRequest()) {
    // 앱 사업자 확인(확정안 BizCheck, 12/10): 확인 전 · 후를 한 화면에서. next 는 사장님 화면 안(/employer/...)만 받는다
    const raw = (await searchParams).next;
    const safe = sanitizeNextPath(typeof raw === "string" ? raw : "", "");
    const next = safe.startsWith("/employer/") ? safe : undefined;
    const [business, verified] = await Promise.all([getBusinessByUser(user.id), isPhoneVerified(user.id)]);
    const view = bossBizView(business, verified, next);
    return (
      <AppBossBiz
        view={view}
        verifySlot={view.step === "verify" ? <PointPhoneVerify pending={0} defaultPhone={await profilePhone(user.id)} purpose="employer" /> : undefined}
        registerAction={registerBusinessAction}
        reverifyAction={reverifyBusinessAction}
      />
    );
  }
  if (await getBusinessByUser(user.id)) redirect("/employer");
  const verified = await isPhoneVerified(user.id);
  const defaultPhone = verified ? "" : await profilePhone(user.id);
  const current = verified ? 1 : 0;
  return (
    <div className="draft3-theme page-gray bg-baro-page">
      <EmployerHead
        crumbs={[{ label: "사장님 보드", href: "/employer" }, { label: "사업자 등록" }]}
        title="사장님 보드 시작하기"
        description="사업자를 확인하면 바로 구인 공고를 올릴 수 있어요."
      >
        <ol className="mp-rise mt-6 flex flex-wrap items-center gap-x-2 gap-y-2" style={{ ["--mp-d" as string]: "80ms" }}>
          {STEPS.map((label, i) => {
            const done = i < current;
            const now = i === current;
            return (
              <li key={label} className="flex items-center gap-2" aria-current={now ? "step" : undefined}>
                {i > 0 && <span aria-hidden className="h-px w-5 bg-slate-300" />}
                <span
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-3.5 py-2 text-body-3 font-semibold",
                    now ? "bg-baro-blue text-white" : done ? "bg-baro-blue-50 text-baro-blue-600" : "bg-slate-100 text-slate-600",
                  )}
                >
                  {done ? <Check aria-hidden className="size-4" /> : <span aria-hidden>{i + 1}</span>}
                  {label}
                  {done && <span className="sr-only">(완료)</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </EmployerHead>
      <div className="mx-auto grid max-w-5xl items-start gap-8 px-4.5 pt-10 pb-24 lg:grid-cols-[minmax(0,1fr)_320px] lg:px-8">
        <div className="mp-rise" style={{ ["--mp-d" as string]: "120ms" }}>
          {verified ? (
            <BusinessRegisterForm />
          ) : (
            <PointPhoneVerify pending={0} defaultPhone={defaultPhone} purpose="employer" />
          )}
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
