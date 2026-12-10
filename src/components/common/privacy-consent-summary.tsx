import { AppDocSheetButton } from "@/features/app-ui/app-doc-sheet";
import { PrivacyPolicyBody } from "./privacy-policy-body";

/*
  [필수] 개인정보 수집·이용 동의 때 알리는 내용(개인정보 보호법 제15조 제2항: 목적 · 항목 · 보유기간 · 거부권과 불이익).
  개인정보처리방침(/privacy) 제1조 · 제5조 · 제10조 · 제11조에서 가져온 요약이다 — 방침을 고치면 여기도 같이 본다.
  필수 동의 화면(/consent)의 "보기"(같은 화면 안 펼침)와 앱 가입 화면에서 쓴다. 꾸밈은 감싸는 쪽이 h2 · ol · ul 선택자로 준다.
  app: 앱에서는 방침 전문을 새 창(앱 껍데기가 휴대폰 브라우저로 넘김)이 아니라 앱 안 판(AppDocSheetButton)으로 연다 — 쓰던 화면이 그대로 남는다.
*/
export function PrivacyConsentSummary({ app = false }: { app?: boolean }) {
  return (
    <>
      <section>
        <h2>1. 수집·이용 목적</h2>
        <ol>
          <li>회원 가입 의사 확인, 회원 자격 유지·관리, 서비스 이용 계약 이행</li>
          <li>직업진단·취업 지원 서비스 제공: 직업 추천, 맞춤 채용정보·정부 지원제도 안내</li>
          <li>취업 상담 신청 처리 및 답변, 공지사항 전달 등 서비스 운영, 불만 처리</li>
        </ol>
      </section>
      <section>
        <h2>2. 수집 항목</h2>
        <ol>
          <li>회원가입 및 관리(필수): 이름, 이메일 주소, 비밀번호, 휴대전화번호 (소셜 로그인 가입 시: 이름, 휴대전화번호)</li>
          <li>
            직업진단·지원금 진단 이용 시(이용자 입력): 출생연도, 거주지역, 취업상태, 경력사항, 보유 자격증, 희망 직종·근무조건,
            고용보험 가입 이력, 가구 소득 수준(구간), 가구 특성(선택)
          </li>
          <li>이력서·자기소개서 작성 시(이용자 입력): 학력, 경력, 자격, 자기소개 내용</li>
          <li>취업 상담 신청 시: 이름, 연락처, 상담 희망 내용</li>
        </ol>
      </section>
      <section>
        <h2>3. 보유·이용 기간</h2>
        <p>
          회원 탈퇴 시까지 보유하며, 탈퇴하면 지체 없이 파기합니다. 다만 관계 법령에 따라 보존해야 하는 정보는 그 기간 동안
          보관합니다(자세한 기간은 개인정보처리방침 제10조 · 제11조).
        </p>
      </section>
      <section>
        <h2>4. 동의를 거부할 권리와 불이익</h2>
        <p>
          동의를 거부할 수 있습니다. 다만 이 항목은 서비스 제공에 꼭 필요한 최소한의 정보라, 동의하지 않으면 회원 서비스를 이용할
          수 없습니다.
        </p>
      </section>
      <p>
        자세한 내용은{" "}
        {app ? (
          <AppDocSheetButton title="개인정보처리방침" className="relative tap-44 font-medium underline underline-offset-2">
            <PrivacyPolicyBody locationTermsLink={false} />
          </AppDocSheetButton>
        ) : (
          <a href="/privacy" target="_blank" rel="noopener" className="underline underline-offset-2">
            개인정보처리방침
          </a>
        )}
        에서 볼 수 있어요.
      </p>
    </>
  );
}
