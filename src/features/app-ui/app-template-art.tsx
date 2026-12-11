import { cn } from "@/lib/utils";

/*
  이력서 · 자기소개서 양식 고르기 그림(12/11). 공고 카드 직종 그림(app-job-map-parts MapCategoryIcon)과
  같은 3색(진회색 · 연회색 · 파랑) · 바탕 없이 그림만. 꾸밈 그림이라 화면 읽기에서는 건너뛴다.
*/
const INK = "#4A515E";
const SOFT = "#CED3DA";
const POINT = "#2469FF";

const ART: Record<string, React.ReactNode> = {
  // 표준 · 일반: 사진 칸과 글 줄이 있는 종이
  STANDARD: (
    <>
      <rect x="4" y="2.5" width="16" height="19" rx="2.5" fill={SOFT} />
      <rect x="7" y="5.5" width="4.5" height="5" rx="1.2" fill={POINT} />
      <path
        d="M13.5 7h3.5M13.5 9.5h3.5M7 14h10M7 17.5h7"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </>
  ),
  // 경력직: 서류 가방(공고 카드 "그 밖" 그림과 같은 꼴)
  EXPERIENCED: (
    <>
      <path
        d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7"
        stroke={INK}
        strokeWidth="2"
      />
      <rect x="3" y="7" width="18" height="13" rx="2.5" fill={SOFT} />
      <path
        d="M3 9.5A2.5 2.5 0 0 1 5.5 7h13A2.5 2.5 0 0 1 21 9.5V13H3z"
        fill={INK}
      />
      <rect x="10" y="11" width="4" height="4" rx="1" fill={POINT} />
    </>
  ),
  // 중장년 재취업: 사람 + 위로 가는 화살표
  MIDLIFE: (
    <>
      <circle cx="9" cy="7" r="3.5" fill={INK} />
      <path d="M2.5 20.5c0-3.9 2.9-6.5 6.5-6.5s6.5 2.6 6.5 6.5z" fill={SOFT} />
      <path
        d="M18.5 19V9.5M15.5 12.5l3-3 3 3"
        stroke={POINT}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  // 복지 · 돌봄: 공고 카드 요양 · 돌봄 그림(하트 + 받치는 손)
  CARE_WELFARE: (
    <>
      <path
        d="M12 14.5s-5.5-3.1-5.5-7a3 3 0 0 1 5.5-1.7 3 3 0 0 1 5.5 1.7c0 3.9-5.5 7-5.5 7z"
        fill={POINT}
      />
      <path
        d="M2.5 17c2.4 0 4 2.5 6.5 2.5h5.5c1.4 0 1.4-2.2 0-2.2H11"
        stroke={INK}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
};
// 자기소개서 일반 양식은 표준 이력서와 같은 종이 그림
ART.GENERAL = ART.STANDARD;

/*
  같은 3색 그림을 화면 곳곳의 줄 그림으로도 쓴다(12/11: 3D 대신 이 스타일로).
  손님 홈 가입 혜택 · 직업진단 다음 할 일 · 포인트 휴대폰 인증.
*/
const FLAT: Record<string, React.ReactNode> = {
  // 경험뱅크 비었을 때: 전구(유리 연회색 · 받침 진회색 · 파란 빛)
  idea: (
    <>
      <path d="M12 2.5a7 7 0 0 0-4 12.7V17h8v-1.8a7 7 0 0 0-4-12.7z" fill={SOFT} />
      <rect x="8.5" y="18" width="7" height="3.5" rx="1.2" fill={INK} />
      <path d="M12 0.8v1.2M3.5 4.5l1 .8M20.5 4.5l-1 .8M2 10.5h1.3M22 10.5h-1.3" stroke={POINT} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M9.5 15v-4.5l1.25 1.2L12 10.5l1.25 1.2 1.25-1.2V15" stroke={INK} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  job: ART.EXPERIENCED,
  resume: ART.STANDARD,
  // 교육포인트: 학사모
  gradcap: (
    <>
      <path d="M12 4 1.5 9 12 14l10.5-5z" fill={INK} />
      <path
        d="M6 11.5V16c0 1.7 2.7 3.5 6 3.5s6-1.8 6-3.5v-4.5L12 14.5z"
        fill={SOFT}
      />
      <path
        d="M21 9.5v6"
        stroke={POINT}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="21" cy="17" r="1.6" fill={POINT} />
    </>
  ),
  // 카카오톡 알림: 말풍선 + 파란 점
  alarm: (
    <>
      <path
        d="M12 4C6.8 4 2.5 7.3 2.5 11.4c0 2.6 1.7 4.9 4.3 6.2L6 21l4-2.3c.7.1 1.3.2 2 .2 5.2 0 9.5-3.3 9.5-7.5S17.2 4 12 4z"
        fill={SOFT}
      />
      <path
        d="M8 10.5h8M8 13.5h5"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="19" cy="5" r="3" fill={POINT} />
    </>
  ),
  // 사업자 확인: 방패(연회색) + 파란 체크
  shieldCheck: (
    <>
      <path d="M12 2.2 4 5.2v6.1c0 5 3.4 9.1 8 10.5 4.6-1.4 8-5.5 8-10.5V5.2z" fill={SOFT} />
      <path d="M12 2.2v19.6c4.6-1.4 8-5.5 8-10.5V5.2z" fill={INK} opacity="0.18" />
      <path d="m8.3 12 2.6 2.6 4.9-5.2" stroke={POINT} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // 상담: 헤드셋
  headset: (
    <>
      <path
        d="M4 14v-2a8 8 0 0 1 16 0v2"
        stroke={INK}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect x="2.5" y="12.5" width="5" height="7.5" rx="2" fill={SOFT} />
      <rect x="16.5" y="12.5" width="5" height="7.5" rx="2" fill={SOFT} />
      <path
        d="M19 20c0 1.5-1.5 2-3.5 2H13"
        stroke={POINT}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  // 휴대폰 인증: 휴대폰 + 파란 체크
  phoneCheck: (
    <>
      <rect x="4.5" y="2" width="12" height="20" rx="2.5" fill={SOFT} />
      <path
        d="M8.5 5h4M9 19h3"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="17" cy="15" r="5" fill={POINT} />
      <path
        d="m14.8 15 1.5 1.5 2.9-3"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
};

export type AppFlatArtName =
  "job" | "resume" | "gradcap" | "alarm" | "headset" | "phoneCheck" | "idea" | "shieldCheck";

export function AppFlatArt({
  name,
  className,
}: {
  name: AppFlatArtName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={cn("size-8 shrink-0", className)}
    >
      {FLAT[name]}
    </svg>
  );
}

export function AppTemplateArt({
  code,
  className,
}: {
  code: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={cn("size-8 shrink-0", className)}
    >
      {ART[code] ?? ART.STANDARD}
    </svg>
  );
}
