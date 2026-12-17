import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Mail, Phone } from "lucide-react";
import { POINT_NAME, POINT_NAME_TOPIC } from "@/lib/points/labels";
import { WELFARE_JOB_DATA_URL } from "@/lib/app-shell/job-detail-view";
import { GOV24_BENEFITS_URL } from "@/lib/app-shell/support-view";
import { customerCenter } from "@/lib/site-config";
import { isCreditUseOff } from "@/services/point-use.service";
import { AppArt, type AppArtName } from "./app-art";
import { AppScreenHeader } from "./app-screen-header";
import { OfficialSourceLink } from "./app-support-parts";

/*
  앱 고객센터(확정안 help.tsx HelpScreen, 12/8 3차). (site)/support/page.tsx 가 앱 요청일 때만 그린다. 웹 고객센터는 그대로.
  연락처 카드(위 작은 파란 글씨 · 굵은 두 줄 · 3D 헤드셋 · 꽉 찬 전화 단추 · 메일 단추) → 자주 묻는 질문 묶음(머리에 3D 그림).
  연락처는 웹과 같은 lib/site-config customerCenter. 질문 답은 확정안 앱 문구를 따르되, 지금 운영과 다른 말은 사실대로 고쳤다:
  - 가입: 이메일 가입도 있다(확정안은 카카오 · 네이버만)
  - 새 공고 알림: 휴대폰 알림으로 새 공고를 보내는 기능은 아직 없다 — 카카오톡 공고 알림만(웹 답과 같게)
  - 교육포인트 쌓기: 출석 금액은 DB 규칙이라 숫자를 적지 않는다(확정안 300P 는 예시), 휴대폰 인증 뒤에 쌓인다
  - 교육포인트 쓰기: 12/9 사용 신청(1단계)이 열려 확정안 답으로 바꿨다. 학점은행제를 닫았으면(POINT_USE_CREDIT_OFF) 자격증만 말한다.
  교육포인트를 꺼 두었으면(POINTS_HIDDEN) 교육포인트 묶음은 빼고, 탈퇴 답에서도 교육포인트를 말하지 않는다.
*/

const inlineLink = "font-semibold text-baro-blue underline underline-offset-4";

type Group = { id: string; art: AppArtName; title: string; items: { q: string; a: ReactNode }[] };

function faqGroups(showPoints: boolean): Group[] {
  const groups: (Group | null)[] = [
    {
      id: "member",
      art: "check",
      title: "회원 · 로그인",
      items: [
        {
          q: "어떻게 가입하나요?",
          a: "카카오 · 네이버 · Apple 계정으로 바로 시작할 수 있어요. 따로 아이디와 비밀번호를 만들지 않아도 돼요. 이메일로 가입할 수도 있어요.",
        },
        {
          q: "이름이나 휴대폰 번호를 바꾸고 싶어요.",
          a: (
            <>
              <Link href="/mypage/account" className={inlineLink}>
                마이 › 내 정보
              </Link>
              에서 고칠 수 있어요.
            </>
          ),
        },
        {
          q: "탈퇴는 어떻게 하나요?",
          a: (
            <>
              <Link href="/mypage/settings" className={inlineLink}>
                마이 › 설정
              </Link>{" "}
              맨 아래 <span className="whitespace-nowrap">‘회원 탈퇴’를</span> 눌러 주세요. 탈퇴하면 찜한 공고 · 이력서{showPoints ? ` · ${POINT_NAME}` : ""}가 모두
              지워지고 되살릴 수 없어요.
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
        {
          q: "일자리 공고는 어디서 가져오나요?",
          a: "고용24 등 공공 채용 정보를 모아 보여 드려요. 공고마다 출처가 적혀 있고, 지원 방법은 공고 상세에서 볼 수 있어요.",
        },
        {
          q: "바로취업은 정부 기관인가요?",
          a: (
            <>
              아니에요. 바로취업은 민간 회사가 운영하고, 정부 · 공공기관을 대표하지 않아요. 공고와 지원금 정보는 공식 자료에서 가져와요. 아래에서 원본을 볼 수 있어요.
              <span className="mt-1 flex flex-col items-start">
                <OfficialSourceLink url={GOV24_BENEFITS_URL}>지원금: 정부24 (www.gov.kr)</OfficialSourceLink>
                <OfficialSourceLink url="https://www.work24.go.kr">공고: 고용24 (www.work24.go.kr)</OfficialSourceLink>
                <OfficialSourceLink url={WELFARE_JOB_DATA_URL}>사회복지시설 공고: 공공데이터포털 (www.data.go.kr)</OfficialSourceLink>
              </span>
            </>
          ),
        },
        {
          q: "지원금은 앱에서 바로 신청하나요?",
          a: "지원금 탭에서 받을 수 있는 지원제도를 찾아 드려요. 신청은 각 제도를 운영하는 기관에서 해요. 상세 화면 아래 ‘공식 신청페이지 보기’를 누르면 그 기관 페이지로 넘어가요.",
        },
        {
          q: "지원금을 받을 수 있는지 확실히 알 수 있나요?",
          a: "결과는 고르신 조건으로 본 참고 정보예요. 실제로 받을 수 있는지는 운영기관에서 최종 확인해 주세요.",
        },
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
              <Link href="/mypage#alerts" className={inlineLink}>
                마이 › 알림
              </Link>
              에서 ‘카카오톡 공고 알림’을 켜고 지역 · 직종을 고르면, 그 조건의 새 공고를 매일 아침 10시에 카카오톡으로 하루 1건 보내 드려요.
            </>
          ),
        },
        {
          q: "알림을 그만 받고 싶어요.",
          a: (
            <>
              <Link href="/mypage#alerts" className={inlineLink}>
                마이 › 알림
              </Link>
              에서 스위치를 끄면 바로 멈춰요. 교육 · 이벤트 소식도 같은 곳에서 끌 수 있어요.
            </>
          ),
        },
      ],
    },
    showPoints
      ? {
          id: "points",
          art: "pouch",
          title: POINT_NAME,
          items: [
            {
              q: `${POINT_NAME_TOPIC} 어떻게 쌓이나요?`,
              a: "휴대폰 인증을 마치면 매일 출석하거나 희망 조건 적기 · 직업진단 · 이력서 쓰기 · 공고 지원 같은 구직활동을 할 때 쌓여요. 1P는 1원이에요.",
            },
            {
              q: `${POINT_NAME_TOPIC} 어디에 쓰나요?`,
              a: (
                <>
                  {isCreditUseOff()
                    ? "1만P부터 자격증 발급비에 쓸 수 있어요. 쓰기를 신청하면 담당자가 연락드려 상담을 진행해요. 정확한 발급비 안내를 위해 상담이 꼭 필요해요."
                    : "1만P부터 자격증 발급비 · 학점은행제 수강료에 쓸 수 있어요. 쓰기를 신청하면 담당자가 연락드려 상담을 진행해요. 자격증은 정확한 발급비 안내를 위해, 학점은행제는 나라에서 운영하는 학위 제도라 상담이 꼭 필요해요."}{" "}
                  <Link href="/mypage/points" className={inlineLink}>
                    마이 › {POINT_NAME}
                  </Link>
                  에서 쓸 수 있어요.
                </>
              ),
            },
          ],
        }
      : null,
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
              <Link href="/consulting" className={inlineLink}>
                상담 신청
              </Link>
              을 남기시면 담당자가 연락드려요.
            </>
          ),
        },
      ],
    },
  ];
  return groups.filter((g): g is Group => g !== null);
}

/** signedIn: 회원은 마이 › 고객센터에서 오므로 "← 마이"(앞 화면이 없으면 마이로), 손님은 "← 뒤로"(없으면 홈으로) */
export function AppHelp({ showPoints, signedIn }: { showPoints: boolean; signedIn: boolean }) {
  // 쉬는 날 문구는 확정안 help.tsx 말("주말 · 공휴일은 쉬어요", 12/9). 웹 고객센터는 site-config 의 "휴무" 그대로
  const { phone, email, hours } = customerCenter;
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <AppScreenHeader label={signedIn ? "마이" : "뒤로"} fallback={signedIn ? "/mypage" : "/"} />
      <div className="space-y-4 px-5 pb-10">
        <h1 className="px-1 text-title-1 font-bold tracking-[-0.02em] text-slate-900">고객센터</h1>

        {/* 연락처: 위 작은 파란 글씨(언제) · 굵은 두 줄(무엇) · 오른쪽 3D 그림 · 아래 꽉 찬 단추 */}
        <section aria-label="연락처" className="rounded-card bg-white p-5">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-body-2 font-semibold whitespace-nowrap text-baro-blue">{hours}</p>
              <p className="mt-1 text-title-2 font-bold break-keep text-slate-900">
                궁금한 건<br />
                전화로 물어보세요
              </p>
            </div>
            <AppArt name="headset" className="size-20 shrink-0" />
          </div>
          {/* 큰 글자에서도 번호가 한 줄에 들어가게 번호와 "전화하기"를 묶어 두고, 모자라면 둘 사이에서만 나뉜다 */}
          <a
            href={`tel:${phone.replaceAll("-", "")}`}
            className="mt-4 flex min-h-14 flex-wrap items-center justify-center gap-x-2 rounded-xl bg-baro-blue px-4 py-2 text-white"
          >
            <span className="flex items-center gap-2 text-title-3 font-bold whitespace-nowrap">
              <Phone aria-hidden className="size-5 shrink-0" />
              {phone}
            </span>
            <span className="text-body-1 font-semibold whitespace-nowrap">전화하기</span>
          </a>
          <a
            href={`mailto:${email}`}
            className="mt-2 flex min-h-13 items-center justify-center gap-2 rounded-xl bg-baro-field px-4 text-body-1 font-semibold text-slate-800"
          >
            <Mail aria-hidden className="size-5 shrink-0 text-slate-600" />
            메일로 문의하기
          </a>
          <p className="mt-3 text-center text-body-2 text-slate-500">주말 · 공휴일은 쉬어요</p>
        </section>

        <h2 className="px-1 pt-2 text-title-3 font-semibold text-slate-900">자주 묻는 질문</h2>
        {faqGroups(showPoints).map((group) => (
          <section key={group.id} aria-label={group.title} className="rounded-card bg-white">
            <h3 className="flex items-center gap-2 px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">
              <AppArt name={group.art} className="size-8 shrink-0" />
              {group.title}
            </h3>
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
