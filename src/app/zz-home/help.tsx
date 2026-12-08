import Link from "next/link";
import { ChevronDown, Mail, Phone } from "lucide-react";
import { BackButton } from "./detail";

/*
  확정안 고객센터(12/8). 웹사이트 /support 고객센터를 앱 모양으로: 연락처(전화 · 메일 · 운영 시간) → 자주 묻는 질문.
  마이 › 내 계정 › 고객센터에서 온다. 연락처는 웹사이트와 같다(site-config customerCenter). 질문 답은 이 시안의 화면대로
  고쳤다 - 앱 로그인(카카오 · 네이버), 휴대폰 알림, 출석 · 구직활동 포인트, 할인권, 무료 상담(12/7 사용자 결정).
  질문은 <details> 로 펼치고 globals.css .smooth-details 로 부드럽게 여닫는다(웹사이트 고객센터와 같게).
*/
const PHONE = "02-2135-6513";
const EMAIL = "korhrdpartners@naver.com";

const inlineLink = "font-semibold text-baro-blue underline underline-offset-4";

const FAQ_GROUPS: { title: string; items: { q: string; a: React.ReactNode }[] }[] = [
  {
    title: "회원 · 로그인",
    items: [
      { q: "어떻게 가입하나요?", a: "카카오 · 네이버 계정으로 바로 시작할 수 있어요. 따로 아이디와 비밀번호를 만들지 않아도 돼요." },
      {
        q: "이름이나 휴대폰 번호를 바꾸고 싶어요.",
        a: (
          <>
            <Link href="/zz-home/final/my/account" className={inlineLink}>마이 › 내 정보</Link>에서 고칠 수 있어요.
          </>
        ),
      },
      {
        q: "탈퇴는 어떻게 하나요?",
        a: (
          <>
            <Link href="/zz-home/final/my/settings" className={inlineLink}>마이 › 설정</Link> 맨 아래 ‘회원 탈퇴’를 눌러
            주세요. 탈퇴하면 찜한 공고 · 이력서 · 교육포인트가 모두 지워지고 되살릴 수 없어요.
          </>
        ),
      },
    ],
  },
  {
    title: "일자리 · 지원금",
    items: [
      { q: "일자리 공고는 어디서 가져오나요?", a: "고용24 등 공공 채용 정보를 모아 보여 드려요. 공고마다 출처가 적혀 있고, 지원 방법은 공고 상세에서 볼 수 있어요." },
      {
        q: "지원금은 앱에서 바로 신청하나요?",
        a: "지원금 탭에서 받을 수 있는 지원제도를 찾아 드려요. 신청은 각 제도를 운영하는 기관에서 해요. 상세 화면 아래 ‘공식 신청페이지 보기’를 누르면 그 기관 페이지로 넘어가요.",
      },
      { q: "지원금을 받을 수 있는지 확실히 알 수 있나요?", a: "결과는 고르신 조건으로 본 참고 정보예요. 실제로 받을 수 있는지는 운영기관에서 최종 확인해 주세요." },
    ],
  },
  {
    title: "알림",
    items: [
      {
        q: "새 공고 알림은 어떻게 받나요?",
        a: (
          <>
            <Link href="/zz-home/final/my#alerts" className={inlineLink}>마이 › 알림</Link>에서 ‘카카오톡 공고 알림’이나
            ‘휴대폰 알림’을 켜 주세요. 희망 조건에 맞는 새 공고를 알려 드려요.
          </>
        ),
      },
      {
        q: "알림을 그만 받고 싶어요.",
        a: (
          <>
            <Link href="/zz-home/final/my#alerts" className={inlineLink}>마이 › 알림</Link>에서 스위치를 끄면 바로 멈춰요.
            교육 · 이벤트 소식도 같은 곳에서 끌 수 있어요.
          </>
        ),
      },
    ],
  },
  {
    title: "교육포인트",
    items: [
      { q: "교육포인트는 어떻게 쌓이나요?", a: "매일 출석하면 300P가 쌓이고, 희망 조건 적기 · 직업진단 · 이력서 완성 같은 구직활동을 마칠 때도 쌓여요. 1P는 1원이에요." },
      {
        q: "교육포인트는 어디에 쓰나요?",
        a: (
          <>
            1만P부터 민간자격증 · 학점은행제 과정을 할인받는 할인권으로 바꿀 수 있어요.{" "}
            <Link href="/zz-home/final/my/points" className={inlineLink}>마이 › 교육포인트</Link>에서 볼 수 있어요.
          </>
        ),
      },
    ],
  },
  {
    title: "취업 상담",
    items: [
      {
        q: "취업 상담은 돈이 드나요?",
        a: (
          <>
            아니요, 무료 1:1 취업 상담이에요.{" "}
            <Link href="/zz-home/final/consulting" className={inlineLink}>상담 신청</Link>을 남기시면 상담사가 연락드려요.
          </>
        ),
      },
    ],
  },
];

export function HelpScreen() {
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <header className="sticky top-0 z-30 bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center">
          <BackButton fallback="/zz-home/final/my" label="마이" />
        </div>
      </header>
      <div className="space-y-4 px-5 pb-10">
        <div className="px-1">
          <h1 className="text-title-1 font-bold tracking-[-0.02em] text-slate-900">고객센터</h1>
          <p className="mt-1 text-body-2 break-keep text-slate-600">궁금한 점을 먼저 찾아보시고, 해결되지 않으면 전화로 물어봐 주세요.</p>
        </div>

        {/* 흰 카드로 한 번 더 감싸지 않는다 - 큰 글자(12/8)에서 전화번호가 한 줄에 들어갈 폭을 남긴다 */}
        <section aria-label="연락처">
          <a href={`tel:${PHONE.replaceAll("-", "")}`} className="flex items-center gap-3 rounded-card bg-baro-blue px-5 py-4 text-white">
            <Phone aria-hidden className="size-6 shrink-0" />
            <span className="min-w-0">
              <span className="block text-body-2 font-medium text-white/85">전화 상담</span>
              <span className="block text-title-2 font-bold tracking-tight whitespace-nowrap">{PHONE}</span>
            </span>
          </a>
          {/* 줄이 모자라면 시간과 휴무 사이에서만 나뉜다 */}
          <p className="mt-2.5 text-center text-body-2 text-slate-600">
            <span className="whitespace-nowrap">평일 09:00 - 18:00</span> · <span className="whitespace-nowrap">주말 · 공휴일 휴무</span>
          </p>
          <a href={`mailto:${EMAIL}`} className="mt-3 flex items-center gap-3 rounded-card bg-white px-5 py-4">
            <Mail aria-hidden className="size-6 shrink-0 text-slate-700" />
            <span className="min-w-0">
              <span className="block text-body-2 font-medium text-slate-600">메일 문의</span>
              {/* 좁거나 큰 글자일 때는 @ 뒤에서 줄을 나눈다 */}
              <span className="block text-body-1 font-semibold [overflow-wrap:anywhere] text-slate-900">
                {EMAIL.split("@")[0]}@<wbr />
                {EMAIL.split("@")[1]}
              </span>
            </span>
          </a>
        </section>

        <h2 className="px-1 pt-2 text-title-3 font-semibold text-slate-900">자주 묻는 질문</h2>
        {FAQ_GROUPS.map((group) => (
          <section key={group.title} aria-label={group.title} className="rounded-card bg-white">
            <h3 className="px-5 pt-5 pb-1 text-body-1 font-semibold text-slate-600">{group.title}</h3>
            <ul className="divide-y divide-slate-100 pb-1">
              {group.items.map((item) => (
                <li key={item.q}>
                  <details className="group smooth-details">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
                      <span aria-hidden className="text-body-1 font-bold text-baro-blue">
                        Q
                      </span>
                      <span className="min-w-0 flex-1 text-body-1 font-semibold break-keep text-slate-900">{item.q}</span>
                      <ChevronDown aria-hidden className="size-5 shrink-0 text-slate-400 transition-transform duration-300 group-open:rotate-180" />
                    </summary>
                    <div className="mx-5 mb-4 rounded-xl bg-baro-field px-4 py-3.5 text-body-2 leading-[1.55] break-keep text-slate-700">{item.a}</div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
