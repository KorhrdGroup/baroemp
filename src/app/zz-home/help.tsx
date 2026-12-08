import Link from "next/link";
import { ChevronDown, Mail, Phone } from "lucide-react";
import { BackButton } from "./detail";
import { Art, type ArtName } from "./duck";

/*
  확정안 고객센터(12/8). 웹사이트 /support 고객센터를 앱 모양으로: 연락처(전화 · 메일 · 운영 시간) → 자주 묻는 질문.
  마이 › 내 계정 › 고객센터에서 온다. 연락처는 웹사이트와 같다(site-config customerCenter). 질문 답은 이 시안의 화면대로
  고쳤다 - 앱 로그인(카카오 · 네이버), 휴대폰 알림, 출석 · 구직활동 포인트, 교육포인트 사용 신청(12/8 할인권 대신 상담 연락), 무료 상담(12/7 사용자 결정).
  질문은 <details> 로 펼치고 globals.css .smooth-details 로 부드럽게 여닫는다(웹사이트 고객센터와 같게).
  고워크식(12/8 요청): 회색 바탕에 흰 카드를 쌓는다. 맨 위 카드는 홈 카드처럼 위 작은 파란 글씨 · 굵은 두 줄 · 오른쪽 3D 그림 ·
  꽉 찬 단추(전화). 묶음마다 머리에 3D 그림. 동그란 그림 바로가기 카드는 과하다고 해 뺐다(12/8). 파랑은 작은 글씨 · 전화 단추 · 답 속 링크에만(파랑 + 노란 P 동전 원칙), 질문 줄은 무채색.
*/
const PHONE = "02-2135-6513";
const EMAIL = "korhrdpartners@naver.com";

const inlineLink = "font-semibold text-baro-blue underline underline-offset-4";

const FAQ_GROUPS: { id: string; art: ArtName; title: string; items: { q: string; a: React.ReactNode }[] }[] = [
  {
    id: "member",
    art: "check",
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
            <Link href="/zz-home/final/my/settings" className={inlineLink}>마이 › 설정</Link> 맨 아래 <span className="whitespace-nowrap">‘회원 탈퇴’를</span> 눌러
            주세요. 탈퇴하면 찜한 공고 · 이력서 · 교육포인트가 모두 지워지고 되살릴 수 없어요.
          </>
        ),
      },
    ],
  },
  {
    id: "jobs",
    art: "briefcase",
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
    id: "alerts",
    art: "bell",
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
    id: "points",
    art: "pouch",
    title: "교육포인트",
    items: [
      { q: "교육포인트는 어떻게 쌓이나요?", a: "매일 출석하면 300P가 쌓이고, 희망 조건 적기 · 직업진단 · 이력서 완성 같은 구직활동을 마칠 때도 쌓여요. 1P는 1원이에요." },
      {
        q: "교육포인트는 어디에 쓰나요?",
        a: (
          <>
            1만P부터 자격증 발급비 · 학점은행제 수강료에 쓸 수 있어요. 쓰기를 신청하면 상담사가 연락드려 상담을 진행해요. 자격증은 정확한 발급비 안내를 위해, 학점은행제는 나라에서 운영하는 학위 제도라 상담이 꼭 필요해요.{" "}
            <Link href="/zz-home/final/my/points" className={inlineLink}>마이 › 교육포인트</Link>에서 볼 수 있어요.
          </>
        ),
      },
    ],
  },
  {
    id: "consult",
    art: "send",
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
        <h1 className="px-1 text-title-1 font-bold tracking-[-0.02em] text-slate-900">고객센터</h1>

        {/* 연락처: 고워크 홈 카드처럼 위 작은 파란 글씨(언제) · 굵은 두 줄(무엇) · 오른쪽 3D 그림 · 아래 꽉 찬 단추 */}
        <section aria-label="연락처" className="rounded-card bg-white p-5">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-body-2 font-semibold whitespace-nowrap text-baro-blue">평일 09:00 - 18:00</p>
              <p className="mt-1 text-title-2 font-bold break-keep text-slate-900">
                궁금한 건<br />
                전화로 물어보세요
              </p>
            </div>
            <Art name="headset" className="size-20 shrink-0" />
          </div>
          {/* 큰 글자(12/8)에서도 번호가 한 줄에 들어가게 번호와 "전화하기"를 묶어 두고, 모자라면 둘 사이에서만 나뉜다 */}
          <a
            href={`tel:${PHONE.replaceAll("-", "")}`}
            className="mt-4 flex min-h-14 flex-wrap items-center justify-center gap-x-2 rounded-xl bg-baro-blue px-4 py-2 text-white"
          >
            <span className="flex items-center gap-2 text-title-3 font-bold whitespace-nowrap">
              <Phone aria-hidden className="size-5 shrink-0" />
              {PHONE}
            </span>
            <span className="text-body-1 font-semibold whitespace-nowrap">전화하기</span>
          </a>
          <a href={`mailto:${EMAIL}`} className="mt-2 flex min-h-13 items-center justify-center gap-2 rounded-xl bg-baro-field px-4 text-body-1 font-semibold text-slate-800">
            <Mail aria-hidden className="size-5 shrink-0 text-slate-600" />
            메일로 문의하기
          </a>
          <p className="mt-3 text-center text-body-2 text-slate-500">주말 · 공휴일은 쉬어요</p>
        </section>

        <h2 className="px-1 pt-2 text-title-3 font-semibold text-slate-900">자주 묻는 질문</h2>
        {FAQ_GROUPS.map((group) => (
          <section key={group.id} aria-label={group.title} className="rounded-card bg-white">
            <h2 className="flex items-center gap-2 px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">
              <Art name={group.art} className="size-8 shrink-0" />
              {group.title}
            </h2>
            <ul className="divide-y divide-slate-100 pb-1">
              {group.items.map((item) => (
                <li key={item.q}>
                  <details className="group smooth-details">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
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
