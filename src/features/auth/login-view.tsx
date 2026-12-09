"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";

import * as React from "react";
import { useActionState } from "react";
import {
  AuthShell,
  BottomLinks,
  HelpText,
  Input,
  Label,
  PageTitle,
  PasswordInput,
  PrimaryButton,
  SocialButtons,
} from "./handoff-ui";
import { signInAction, type AuthFormState } from "./auth-actions";
import { isEmployerPath } from "@/lib/auth/redirect";

const initialState: AuthFormState = {};

export function LoginView({
  next,
  notice,
  appleEnabled = false,
}: {
  next: string;
  notice?: string | null;
  /** 서버에 애플 로그인 키가 있을 때만 true. 클라이언트에서는 환경변수를 볼 수 없어 페이지가 넘겨준다. */
  appleEnabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState(signInAction, initialState);
  const [id, setId] = React.useState("");
  const [pw, setPw] = React.useState("");
  const canSubmit = id.trim().length > 0 && pw.length > 0 && !pending;

  const signupHref = `/signup?next=${encodeURIComponent(next)}`;
  // 사장님 보드에서 로그인하러 왔으면 구직자 안내 대신 사장님 보드 말로 맞이한다.
  const forEmployer = isEmployerPath(next);

  return (
    <AuthShell>
      <PageTitle
        title={forEmployer ? "사장님 보드 로그인" : "로그인"}
        desc={
          forEmployer ? (
            <>
              바로취업 계정 하나로 사장님 보드도 써요.
              <br />
              로그인하면 사장님 보드로 바로 돌아가요.
            </>
          ) : (
            <>
              회원님께 맞는 일자리와 안내를
              <br />
              챙겨드리는 회원 전용 무료 서비스예요.
            </>
          )
        }
      />

      {/*
        회원가입 · 계정 찾기는 화면 맨 아래에 두면 휴대폰(아이폰 15 Pro 등)에서 아래 탭 줄 밑으로 숨어
        스크롤하지 않으면 안 보인다(어르신은 찾지 못함). 가입은 제목 바로 아래, 계정 찾기는 로그인 단추 바로 아래로 올린다.
      */}
      <Link
        href={signupHref}
        className="-mt-3 mb-6 flex items-center justify-between rounded-xl bg-baro-blue-50 px-4 py-3.5 text-body-2 font-semibold text-slate-800 no-underline active:bg-baro-blue-100"
      >
        <span>처음 오셨나요?</span>
        <span className="inline-flex items-center gap-1 font-bold text-baro-blue-600">
          회원가입
          <ChevronRight className="size-5" aria-hidden />
        </span>
      </Link>

      <form action={formAction}>
        <input type="hidden" name="next" value={next} />
        {state.error ? <HelpText tone="error">{state.error}</HelpText> : null}
        {/* 소셜 로그인에서 돌아온 이유. 폼 오류가 있으면 그쪽이 더 최근이라 그것만 보여준다. */}
        {!state.error && notice ? <HelpText tone="error">{notice}</HelpText> : null}

        <Label htmlFor="login-id">아이디 (이메일)</Label>
        <Input
          id="login-id"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          placeholder="you@example.com"
          value={id}
          onChange={(e) => setId(e.target.value)}
        />

        <div className="mt-4">
          <Label htmlFor="login-pw">비밀번호</Label>
          <PasswordInput
            id="login-pw"
            name="password"
            autoComplete="current-password"
            placeholder="비밀번호 입력"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
        </div>

        <div className="mt-4">
          <PrimaryButton type="submit" disabled={!canSubmit}>
            {pending ? "로그인 중..." : "로그인"}
          </PrimaryButton>
        </div>
      </form>

      <BottomLinks
        className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-body-2"
        items={[
          { label: "아이디 찾기", href: "/find-id" },
          { label: "비밀번호 찾기", href: "/find-password" },
        ]}
      />

      <div className="mt-5 flex items-center gap-3 text-body-3 font-medium text-slate-500">
        <span className="h-px flex-1 bg-slate-200" />
        간편하게 로그인 · 가입
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      <SocialButtons next={next} apple={appleEnabled} />
    </AuthShell>
  );
}
