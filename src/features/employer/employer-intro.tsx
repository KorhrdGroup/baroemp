import Link from "next/link";
import { ArrowRight, BadgeCheck, LogIn, Smartphone } from "lucide-react";
import { EmployerHead } from "./employer-head";
import { EmployerHowItWorks } from "./employer-how-it-works";

const NEXT = encodeURIComponent("/employer");

/** 시작 전에 할 일. 로그인 → 휴대폰 인증 → 사업자 확인을 마치면 바로 공고를 올린다. */
const READY = [
  { icon: LogIn, title: "로그인 · 회원가입", body: "바로취업 계정으로 시작해요. 구직자 계정이 있으면 그대로 써요." },
  { icon: Smartphone, title: "휴대폰 인증", body: "인증한 번호로 새 지원자 알림 문자를 보내 드려요." },
  { icon: BadgeCheck, title: "사업자 확인", body: "사업자등록번호 · 상호 · 대표자 이름으로 국세청에서 바로 확인해요." },
];

/** 로그인 전 사장님 보드 첫 화면: 무엇을 하는 곳인지 보여 주고, 로그인하면 이 자리(/employer)로 돌아온다. */
export function EmployerIntro() {
  return (
    <div className="draft3-theme page-gray bg-baro-page">
      <EmployerHead
        crumbs={[{ label: "홈", href: "/" }, { label: "사장님 보드" }]}
        title="직원을 구하시나요?"
        description="사장님 보드에서 구인 공고를 올리고, 지원자 이력서를 바로 받아 보세요."
      >
        <div
          style={{ ["--mp-d" as string]: "80ms" }}
          className="mp-rise mt-6 flex flex-col gap-5 rounded-card bg-[linear-gradient(115deg,#EEF4FF_0%,#D6E5FF_55%,#B9D2FF_100%)] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-9"
        >
          <div className="min-w-0">
            <p className="inline-flex -translate-y-1 rounded-full bg-white px-3 py-1 text-body-3 font-semibold text-baro-blue-600">사장님 보드</p>
            <h2 className="mt-2 text-title-2 font-extrabold tracking-[-0.02em] break-keep text-baro-navy">로그인하면 바로 시작해요</h2>
            <p className="mt-2 text-body-1 font-medium break-keep text-slate-700">휴대폰 인증과 사업자 확인을 마치면 첫 공고를 올릴 수 있어요.</p>
          </div>
          <div className="flex shrink-0 flex-col gap-2">
            <Link
              href={`/login?next=${NEXT}`}
              className="flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue px-7 text-body-1 font-semibold text-white"
            >
              로그인하고 시작하기
              <ArrowRight aria-hidden className="size-5" />
            </Link>
            <Link href={`/signup?next=${NEXT}`} className="flex h-11 items-center justify-center text-body-2 font-semibold text-baro-navy">
              처음이에요 · 회원가입
            </Link>
          </div>
        </div>
      </EmployerHead>

      <div className="mx-auto max-w-5xl space-y-11 px-4.5 pt-10 pb-24 lg:px-8">
        <EmployerHowItWorks title="이렇게 쓰여요" delay={160} />

        <section aria-labelledby="employer-ready" className="mp-rise" style={{ ["--mp-d" as string]: "200ms" }}>
          <h2 id="employer-ready" className="text-title-3 font-bold text-slate-900">
            시작 전에 준비해요
          </h2>
          <ol className="mt-3.5 divide-y divide-slate-100 rounded-card bg-white">
            {READY.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex items-start gap-4 p-5 sm:px-6">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                  <Icon aria-hidden className="size-5" />
                </span>
                <div>
                  <p className="text-body-1 font-semibold text-slate-900">{title}</p>
                  <p className="mt-0.5 text-body-2 font-medium break-keep text-slate-600">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-body-3 font-medium break-keep text-slate-600">사업자등록증을 옆에 두면 금방 끝나요.</p>
        </section>
      </div>
    </div>
  );
}
