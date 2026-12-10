"use client";

import * as React from "react";
import { useActionState } from "react";
import {
  AuthShell,
  BottomLinks,
  Checkbox,
  HelpText,
  Input,
  InputWithAction,
  Label,
  PageTitle,
  PasswordInput,
  PhoneVerificationField,
  PrimaryButton,
} from "./handoff-ui";
import { signUpAction, type SignUpFormState } from "./auth-actions";
import { checkEmailAvailableAction } from "./find-account-actions";
import { validateSignup, type SignupValues } from "./signup-validation";
import { allSignupConsentsChecked, setAllSignupConsents } from "./signup-consents";
import { AiOverseasTransferDetails } from "@/components/common/ai-overseas-transfer";

const initialState: SignUpFormState = {};

/**
 * (웹) 약관 본문을 별도 팝업 창으로 띄운다.
 * 가입 폼을 벗어나면 입력하던 값이 날아가므로 같은 탭에서 이동시키지 않는다.
 * 팝업이 차단된 브라우저에서는 새 탭으로 대신 연다.
 * 앱은 쓰지 않는다 — 앱 껍데기가 새 창을 휴대폰 브라우저로 넘겨 앱 밖 웹 화면이 뜬다(아래 docs 로 화면 안에서 펼침).
 */
function openTermsPopup(path: string) {
  const popup = window.open(path, "baro-terms", "width=560,height=760,scrollbars=yes,resizable=yes");
  if (!popup) window.open(path, "_blank", "noopener");
}

type SignupDocKey = "terms" | "privacy" | "marketing";

/** 앱 가입 화면에서 펼쳐 보일 약관 글(서버가 넘긴다). 없으면(웹) 팝업 창 */
export type SignupDocs = Record<SignupDocKey, React.ReactNode>;

const DOC_PATH: Record<SignupDocKey, string> = { terms: "/terms", privacy: "/privacy", marketing: "/marketing-consent" };

/** 펼친 약관 글의 꼴(/consent 의 펼침과 같은 h2 · ol · ul 선택자, 작은 글씨) */
const DOC_BOX =
  "ml-7 max-h-80 space-y-4 overflow-y-auto rounded-lg border border-slate-200 bg-white px-3.5 py-3 text-body-3 leading-relaxed font-medium break-keep text-slate-700 [&_h2]:mb-1 [&_h2]:font-semibold [&_h2]:text-slate-900 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5";

export function SignupView({ next, docs }: { next: string; docs?: SignupDocs }) {
  const [state, formAction, pending] = useActionState(signUpAction, initialState);

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [pw, setPw] = React.useState("");
  const [pw2, setPw2] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [phoneVerificationId, setPhoneVerificationId] = React.useState<string | null>(null);
  // [필수] 이용약관 · [필수] 개인정보 수집·이용 — 둘 다 있어야 가입된다(서버 signUpAction 도 다시 확인).
  const [agreeTerms, setAgreeTerms] = React.useState(false);
  const [agreeRequired, setAgreeRequired] = React.useState(false);
  const [agreeMarketing, setAgreeMarketing] = React.useState(false);
  // [선택] AI 국외 이전 동의 — 다른 동의와 따로, 거부해도 가입된다.
  const [agreeAi, setAgreeAi] = React.useState(false);
  // AI 국외 이전 고지 펼침. 팝업으로 열면 입력 중인 가입 폼을 떠날 수 있어 같은 화면 안에서 펼친다.
  const [aiDetailsOpen, setAiDetailsOpen] = React.useState(false);
  // (앱) 약관 "보기" 펼침
  const [docOpen, setDocOpen] = React.useState<Record<SignupDocKey, boolean>>({ terms: false, privacy: false, marketing: false });

  const docButton = (key: SignupDocKey) => (
    <button
      type="button"
      aria-expanded={docs ? docOpen[key] : undefined}
      aria-controls={docs ? `su-doc-${key}` : undefined}
      onClick={() => (docs ? setDocOpen((o) => ({ ...o, [key]: !o[key] })) : openTermsPopup(DOC_PATH[key]))}
      className="relative tap-44 text-body-3 font-medium text-slate-600 underline underline-offset-2"
    >
      {docs && docOpen[key] ? "접기" : "보기"}
    </button>
  );
  const docBox = (key: SignupDocKey) =>
    docs ? (
      <div id={`su-doc-${key}`} hidden={!docOpen[key]} className={DOC_BOX}>
        {docs[key]}
      </div>
    ) : null;

  const [emailCheckMessage, setEmailCheckMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [emailChecking, setEmailChecking] = React.useState(false);

  async function handleCheckEmail() {
    if (!email.trim()) {
      setEmailCheckMessage({ ok: false, text: "이메일을 입력해주세요." });
      return;
    }
    setEmailChecking(true);
    const result = await checkEmailAvailableAction(email);
    setEmailChecking(false);
    if (result.error) {
      setEmailCheckMessage({ ok: false, text: result.error });
      return;
    }
    setEmailCheckMessage(
      result.available
        ? { ok: true, text: "쓸 수 있는 이메일이에요." }
        : { ok: false, text: "이미 가입된 이메일이에요." }
    );
  }

  const values: SignupValues = {
    name,
    email,
    password: pw,
    passwordConfirm: pw2,
    phone,
    termsConsent: agreeTerms,
    privacyConsent: agreeRequired,
  };
  const errors = validateSignup(values);
  const canSubmit = Object.keys(errors).length === 0 && Boolean(phoneVerificationId) && !pending;

  const pwValid = pw.length >= 8 && /[a-zA-Z]/.test(pw) && /[0-9]/.test(pw);
  const pwMatch = pw2.length > 0 && pw === pw2;

  return (
    <AuthShell>
      <PageTitle
        title="회원가입"
        desc={
          <>
            가입해두시면 회원님께 맞는 일자리와 안내를
            <br />
            놓치지 않게 무료로 챙겨드릴게요.
          </>
        }
      />

      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="phoneVerificationId" value={phoneVerificationId ?? ""} />
        {state.error ? <HelpText tone="error">{state.error}</HelpText> : null}

        <div>
          <Label htmlFor="su-name">이름</Label>
          <Input
            id="su-name"
            name="name"
            placeholder="홍길동"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {state.fieldErrors?.name ? <HelpText tone="error">{state.fieldErrors.name}</HelpText> : null}
        </div>

        <div>
          <Label htmlFor="su-email">이메일</Label>
          <InputWithAction
            action={emailChecking ? "확인 중..." : "중복확인"}
            onAction={handleCheckEmail}
            inputProps={{
              id: "su-email",
              name: "email",
              type: "email",
              inputMode: "email",
              autoComplete: "username",
              placeholder: "you@example.com",
              value: email,
              onChange: (e) => {
                setEmail(e.target.value);
                setEmailCheckMessage(null);
              },
            }}
          />
          {emailCheckMessage ? (
            <HelpText tone={emailCheckMessage.ok ? "ok" : "error"}>{emailCheckMessage.text}</HelpText>
          ) : null}
          {state.fieldErrors?.email ? <HelpText tone="error">{state.fieldErrors.email}</HelpText> : null}
        </div>

        <div>
          <Label htmlFor="su-pw">비밀번호</Label>
          <PasswordInput
            id="su-pw"
            name="password"
            autoComplete="new-password"
            placeholder="비밀번호 입력"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
          <HelpText tone={pw.length === 0 || pwValid ? "muted" : "error"}>영문·숫자 포함 8자 이상</HelpText>
        </div>

        <div>
          <Label htmlFor="su-pw2">비밀번호 확인</Label>
          <PasswordInput
            id="su-pw2"
            name="passwordConfirm"
            autoComplete="new-password"
            placeholder="비밀번호 재입력"
            invalid={pw2.length > 0 && !pwMatch}
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
          />
          {pw2.length > 0 ? (
            <HelpText tone={pwMatch ? "ok" : "error"}>
              {pwMatch ? "비밀번호가 일치해요" : "비밀번호가 일치하지 않아요"}
            </HelpText>
          ) : null}
        </div>

        <input type="hidden" name="phone" value={phone} />
        <PhoneVerificationField
          purpose="signup"
          phone={phone}
          onPhoneChange={setPhone}
          onVerified={(id) => setPhoneVerificationId(id)}
          idPrefix="su"
        />
        {state.fieldErrors?.phone ? <HelpText tone="error">{state.fieldErrors.phone}</HelpText> : null}

        <div className="flex flex-col gap-[11px] rounded-xl bg-gov-surface px-[18px] py-4">
          <Checkbox
            strong
            checked={allSignupConsentsChecked({ terms: agreeTerms, privacy: agreeRequired, marketing: agreeMarketing, ai: agreeAi })}
            onChange={(v) => {
              const all = setAllSignupConsents(v);
              setAgreeTerms(all.terms);
              setAgreeRequired(all.privacy);
              setAgreeMarketing(all.marketing);
              setAgreeAi(all.ai);
            }}
          >
            약관 전체 동의
          </Checkbox>
          <div className="h-px bg-slate-200" />
          <Checkbox
            checked={agreeTerms}
            onChange={setAgreeTerms}
            right={docButton("terms")}
          >
            [필수] 이용약관 동의
          </Checkbox>
          {docBox("terms")}
          <Checkbox
            checked={agreeRequired}
            onChange={setAgreeRequired}
            right={docButton("privacy")}
          >
            [필수] 개인정보 수집·이용 동의
          </Checkbox>
          {docBox("privacy")}
          <Checkbox
            checked={agreeMarketing}
            onChange={setAgreeMarketing}
            right={docButton("marketing")}
          >
            [선택] 마케팅 정보·알림톡 수신 동의
          </Checkbox>
          <p className="-mt-1 pl-7 text-body-3 leading-relaxed font-medium break-keep text-slate-600">
            받을 수 있는 지원금·교육 안내와 서비스 소식을 카카오 알림톡으로 보내드려요. 무료이며 마이페이지에서 언제든 철회할 수 있어요.
          </p>
          {docBox("marketing")}
          <Checkbox
            checked={agreeAi}
            onChange={setAgreeAi}
            right={
              <button
                type="button"
                aria-expanded={aiDetailsOpen}
                aria-controls="su-ai-transfer"
                onClick={() => setAiDetailsOpen((v) => !v)}
                className="relative tap-44 text-body-3 font-medium whitespace-nowrap text-slate-600 underline underline-offset-2"
              >
                {aiDetailsOpen ? "접기" : "보기"}
              </button>
            }
          >
            [선택] AI 기능 이용을 위한 개인정보 국외 이전 동의 (Anthropic, 미국)
          </Checkbox>
          <p className="-mt-1 pl-7 text-body-3 leading-relaxed font-medium break-keep text-slate-600">
            이력서 점검 · 자기소개서 · AI 직업진단에 써요. 동의하지 않아도 가입할 수 있고, 처음 쓸 때 다시 물어요. 앱 설정이나
            마이페이지 내 정보에서 언제든 철회할 수 있어요.
          </p>
          {/* 고지 전문(개인정보처리방침 제25조 제4항과 같은 글). 접혀 있어도 문서에는 있어 화면 읽기 · 검색이 찾을 수 있다. */}
          <AiOverseasTransferDetails
            id="su-ai-transfer"
            hidden={!aiDetailsOpen}
            className="ml-7 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white px-3.5 py-3 text-body-3 leading-relaxed break-keep text-slate-700"
          />
          {/* 서버 액션이 checkbox 값을 formData에서 읽으므로 실제 name 속성이 붙은 hidden input으로 동기화한다. */}
          <input type="hidden" name="termsConsent" value={agreeTerms ? "on" : ""} />
          <input type="hidden" name="privacyConsent" value={agreeRequired ? "on" : ""} />
          <input type="hidden" name="marketingConsent" value={agreeMarketing ? "on" : ""} />
          <input type="hidden" name="aiConsent" value={agreeAi ? "on" : ""} />
        </div>
        {state.fieldErrors?.termsConsent ? <HelpText tone="error">{state.fieldErrors.termsConsent}</HelpText> : null}
        {state.fieldErrors?.privacyConsent ? (
          <HelpText tone="error">{state.fieldErrors.privacyConsent}</HelpText>
        ) : null}

        <PrimaryButton type="submit" disabled={!canSubmit}>
          {pending ? "가입 처리 중..." : "회원가입"}
        </PrimaryButton>
      </form>

      <BottomLinks
        items={[
          { label: "이미 계정이 있으신가요?", href: `/login?next=${encodeURIComponent(next)}` },
          { label: "로그인", href: `/login?next=${encodeURIComponent(next)}`, strong: true },
        ]}
      />
    </AuthShell>
  );
}
