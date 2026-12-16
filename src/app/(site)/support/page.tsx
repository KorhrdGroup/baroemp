import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";
import Link from "next/link";
import { ChevronDown, Mail, Phone } from "lucide-react";
import { PageHead } from "@/components/layout/page-head";
import { customerCenter } from "@/lib/site-config";
import { getCurrentUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { AppHelp } from "@/features/app-ui/app-help";

export const metadata: Metadata = pageMetadata({
  title: "고객센터 | 한평생 바로취업",
  description: "한평생 바로취업 이용 방법과 자주 묻는 질문, 문의 전화 · 이메일 · 운영 시간을 안내합니다.",
  path: "/support",
});

type Faq = { q: string; a: React.ReactNode };

const inlineLink = "font-semibold text-baro-blue underline underline-offset-4";

/* 답은 지금 화면에 있는 기능 그대로 적는다. 기능이 바뀌면 여기도 고친다. */
/** 교육포인트를 숨긴 때(12-10: 웹은 숨김, pointsVisible)는 포인트 묶음을 빼고 탈퇴 답에서도 말하지 않는다 — 앱 고객센터(AppHelp)와 같은 규칙. */
const faqGroups = (showPoints: boolean): { title: string; items: Faq[] }[] => [
  {
    title: "회원 · 로그인",
    items: [
      {
        q: "어떻게 가입하나요?",
        a: "카카오 · 네이버 계정으로 바로 가입할 수 있어요. 이메일로도 가입할 수 있어요.",
      },
      {
        q: "아이디나 비밀번호가 기억나지 않아요.",
        a: (
          <>
            로그인 화면 아래{" "}
            <Link href="/find-id" className={inlineLink}>아이디 찾기</Link> ·{" "}
            <Link href="/find-password" className={inlineLink}>비밀번호 찾기</Link>를 눌러 주세요. 가입할 때 등록한
            휴대전화번호로 확인해요. 카카오 · 네이버로 가입하셨다면 그 버튼으로 로그인하시면 돼요.
          </>
        ),
      },
      {
        q: "이름이나 연락처를 바꾸고 싶어요.",
        a: (
          <>
            <Link href="/mypage/account" className={inlineLink}>마이페이지 › 내 정보</Link>에서 고칠 수 있어요.
          </>
        ),
      },
      {
        q: "탈퇴는 어떻게 하나요?",
        a: (
          <>
            <Link href="/mypage/account" className={inlineLink}>마이페이지 › 내 정보</Link> 맨 아래 ‘탈퇴하기’를 눌러
            주세요. 탈퇴하면 찜한 공고 · 이력서{showPoints ? " · 교육포인트" : ""}가 모두 지워지고 되살릴 수 없어요.
          </>
        ),
      },
    ],
  },
  {
    title: "일자리 · 지원금",
    items: [
      {
        q: "일자리 공고는 어디서 가져오나요?",
        a: "고용24 등 공공 채용 정보를 모아 보여 드려요. 공고마다 출처가 적혀 있고, 지원 방법은 공고 상세에서 확인할 수 있어요.",
      },
      {
        q: "지원금 찾기로 바로 신청할 수 있나요?",
        a: (
          <>
            <Link href="/benefits" className={inlineLink}>지원금 찾기</Link>는 몇 가지 질문에 답하면 받을 수 있는
            지원제도를 찾아 드려요. 신청은 각 제도를 운영하는 기관에서 해요. 상세 화면에서 신청 기간 · 방법 · 문의처를
            확인하고, ‘공식 신청페이지 보기’를 누르면 그 기관 페이지로 넘어가요.
          </>
        ),
      },
      {
        q: "지원금을 받을 수 있는지 확실히 알 수 있나요?",
        a: "결과는 입력하신 조건으로 본 참고 정보예요. 실제로 받을 수 있는지는 운영기관에서 최종 확인해 주세요.",
      },
    ],
  },
  {
    title: "알림",
    items: [
      {
        q: "새 공고 알림은 어떻게 받나요?",
        a: (
          <>
            <Link href="/mypage" className={inlineLink}>마이페이지</Link> 알림에서 ‘카카오톡 공고 알림’을 켜고 지역 ·
            직종을 고르면, 그 조건의 새 공고를 매일 아침 10시에 카카오톡으로 하루 1건 보내 드려요.
          </>
        ),
      },
      {
        q: "알림을 그만 받고 싶어요.",
        a: (
          <>
            <Link href="/mypage" className={inlineLink}>마이페이지</Link> 알림에서 스위치를 끄면 바로 멈춰요. 교육 과정
            · 이벤트 소식도 같은 곳에서 끌 수 있어요.
          </>
        ),
      },
    ],
  },
  ...(showPoints
    ? [
      {
        title: "교육포인트",
        items: [
          {
            q: "교육포인트는 무엇인가요?",
            a: (
              <>
                활동하면 쌓이고, 자격증 · 교육 과정을 할인받을 때 쓰는 포인트예요. 1P는 1원이에요. 쌓인 포인트는{" "}
                <Link href="/mypage/points" className={inlineLink}>마이페이지 › 교육포인트</Link>에서 볼 수 있어요.
              </>
            ),
          },
        ],
      },
      ]
    : []),
];

/**
 * 고객센터: 자주 묻는 질문 → 해결되지 않으면 전화 · 메일.
 * 휴대폰에서는 연락처 카드가 먼저, 넓은 화면에서는 오른쪽에 따라 내려온다(공고 상세와 같은 2단 틀).
 * 질문은 <details> 로 펼친다 - 자바스크립트 없이 열리고, 글자 찾기(Ctrl+F)로도 닫힌 답이 찾아진다. 여닫힘은 globals.css .smooth-details 로 부드럽게.
 */
export default async function CustomerCenterPage() {
  // 앱은 확정안 모양의 고객센터(features/app-ui/app-help.tsx). 웹은 아래 그대로.
  if (await isAppRequest()) {
    const [user, showPoints] = await Promise.all([getCurrentUser(), pointsVisible()]);
    return <AppHelp showPoints={showPoints} signedIn={Boolean(user)} />;
  }
  const showPoints = await pointsVisible();
  return (
    <div className="draft3-theme page-fill flex flex-1 flex-col">
      <PageHead
        crumbs={[{ label: "고객센터" }]}
        title="고객센터"
        description="궁금한 점을 먼저 찾아보시고, 해결되지 않으면 전화나 메일로 물어봐 주세요."
      />
      <div className="flex-1 bg-baro-page">
        <div className="mx-auto grid max-w-7xl gap-5 px-4.5 pt-10 pb-20 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8 lg:px-8">
          <ContactCard />

          <div className="space-y-5 lg:order-first">
            <h2 className="text-title-2 font-bold text-slate-900">자주 묻는 질문</h2>
            {faqGroups(showPoints).map((group) => (
              <section key={group.title} aria-label={group.title} className="rounded-card bg-white">
                <h3 className="px-6 pt-6 pb-2 text-body-1 font-bold text-slate-900 sm:px-8">{group.title}</h3>
                <ul className="divide-y divide-slate-100 pb-2">
                  {group.items.map((item) => (
                    <li key={item.q}>
                      <details className="group smooth-details">
                        <summary className="flex cursor-pointer list-none items-center gap-3 px-6 py-4 sm:px-8 [&::-webkit-details-marker]:hidden">
                          <span className="text-body-1 font-bold text-baro-blue" aria-hidden>
                            Q
                          </span>
                          <span className="min-w-0 flex-1 text-body-1 font-semibold break-keep text-slate-900">{item.q}</span>
                          <ChevronDown
                            aria-hidden
                            className="size-5 shrink-0 text-slate-500 transition-transform duration-300 group-open:rotate-180"
                          />
                        </summary>
                        <div className="mx-6 mb-4 rounded-xl bg-baro-page px-5 py-4 text-body-2 leading-7 font-medium break-keep text-slate-700 sm:mx-8">
                          {item.a}
                        </div>
                      </details>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ContactCard() {
  const { phone, email, hours, closed } = customerCenter;
  return (
    <aside aria-label="연락처" className="rounded-card bg-white p-6 sm:p-8 lg:sticky lg:p-6 lg:top-24">
      <h2 className="text-title-3 font-bold text-slate-900">직접 물어보기</h2>
      <p className="mt-1 text-body-2 font-medium break-keep text-slate-600">
        {hours} · {closed}
      </p>

      <a
        href={`tel:${phone.replaceAll("-", "")}`}
        className="mt-5 flex items-center gap-4 rounded-xl bg-baro-blue px-5 py-4 text-white"
      >
        <Phone aria-hidden className="size-6 shrink-0" />
        <span className="min-w-0">
          <span className="block text-body-3 font-semibold text-white/85">전화 상담</span>
          <span className="block text-title-2 font-extrabold tracking-tight">{phone}</span>
        </span>
      </a>

      <a href={`mailto:${email}`} className="mt-3 flex items-center gap-4 rounded-xl bg-baro-page px-5 py-4">
        <Mail aria-hidden className="size-6 shrink-0 text-slate-700" />
        <span className="min-w-0">
          <span className="block text-body-3 font-semibold text-slate-600">메일 문의</span>
          {/* 좁은 칸 · 큰 글씨에서 "korhrdpartners@nav / er.com"처럼 아무 데서나 끊지 않고 @ 뒤에서 넘긴다 */}
          <span className="block text-body-1 font-semibold break-words text-slate-900">
            {email.split("@")[0]}@<wbr />
            {email.split("@")[1]}
          </span>
        </span>
      </a>
    </aside>
  );
}
