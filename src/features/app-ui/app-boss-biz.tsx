"use client";

import { useActionState, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmployerRulesCheck } from "@/features/employer/employer-rules-check";
import type { RegisterState } from "@/features/employer/employer-actions";
import type { ReverifyState } from "@/features/employer/employer-app-actions";
import { AppScreenHeader } from "./app-screen-header";
import { BOSS_INPUT, BossBottomBar, BossConfirm, BossField, BossScreen } from "./app-boss-parts";

/*
  앱 사업자 확인(확정안 boss.tsx BizCheck, 12/10). 주소 /employer/register 의 앱 갈래.
  ① 휴대폰 인증 전: 인증 칸(PointPhoneVerify, page 가 slot 으로 넘김) ② 세 칸 + [필수] 사장님 이용 규칙 동의 → 확인하기
  ③ 확인 뒤: 완료 카드("확인 완료 · 정상 영업 중") + 공고 올리기에서 왔으면(next) "공고 올리러 가기".
  저장은 넘겨받은 액션(registerAction = 웹과 같은 registerBusinessAction, reverifyAction = 같은 번호 재조회, 정책 7).
  시안과 다른 점: 국세청 조회 실패 · 휴폐업 · 이미 등록된 번호는 웹과 같은 쉬운 말 오류. "다시 확인하기"는 번호는 그대로 두고 상호 · 대표자만 고친다.
*/

const bizNo = (v: string) =>
  v
    .replace(/\D/g, "")
    .slice(0, 10)
    .replace(/^(\d{3})(\d{1,2})?(\d{1,5})?$/, (_, a, b, c) => [a, b, c].filter(Boolean).join("-"));

export interface BossBizView {
  step: "verify" | "form" | "done";
  business?: { name: string; numberText: string; representative: string; verifiedText: string; blocked: boolean };
  /** 확인 뒤 이어 갈 곳(공고 올리기에서 왔을 때) */
  next?: string;
}

export function AppBossBiz({
  view,
  verifySlot,
  registerAction,
  reverifyAction,
}: {
  view: BossBizView;
  /** 휴대폰 인증 칸(step verify) */
  verifySlot?: ReactNode;
  registerAction: (prev: RegisterState, formData: FormData) => Promise<RegisterState>;
  reverifyAction: (prev: ReverifyState, formData: FormData) => Promise<ReverifyState>;
}) {
  return (
    <BossScreen white>
      <AppScreenHeader fallback="/employer" white />
      {view.step === "done" && view.business ? (
        <Done business={view.business} next={view.next} reverifyAction={reverifyAction} />
      ) : view.step === "form" ? (
        <RegisterForm next={view.next} registerAction={registerAction} />
      ) : (
        <div className="flex-1 px-5 pb-8">
          <Title />
          <p className="mt-6 text-body-2 font-semibold text-slate-800">먼저 휴대폰을 인증해 주세요</p>
          <p className="mt-1 text-body-2 break-keep text-slate-600">새 지원자 알림을 이 번호로 보내 드려요.</p>
          <div className="mt-4">{verifySlot}</div>
        </div>
      )}
    </BossScreen>
  );
}

function Title() {
  return (
    <>
      <h1 className="pt-2 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">사업자 확인</h1>
      <p className="mt-2 text-body-1 break-keep text-slate-600">사업자를 확인하면 바로 구인 공고를 올릴 수 있어요.</p>
    </>
  );
}

function RegisterForm({ next, registerAction }: { next?: string; registerAction: (prev: RegisterState, formData: FormData) => Promise<RegisterState> }) {
  const [state, action, pending] = useActionState(registerAction, {});
  const v = state.values;
  const [no, setNo] = useState(() => bizNo(v?.businessNumber ?? ""));
  const [name, setName] = useState(v?.businessName ?? "");
  const [owner, setOwner] = useState(v?.representativeName ?? "");
  const [agreed, setAgreed] = useState(v?.rulesAgreed ?? false);
  const ok = no.replace(/\D/g, "").length === 10 && name.trim() && owner.trim() && agreed;
  return (
    <form
      key={state.nonce ?? 0}
      action={action}
      onChange={(e) => {
        const box = e.currentTarget.elements.namedItem("rulesAgreed");
        if (box instanceof HTMLInputElement) setAgreed(box.checked);
      }}
      className="flex flex-1 flex-col"
    >
      {next && <input type="hidden" name="next" value={next} />}
      <div className="flex-1 px-5 pb-6">
        <Title />
        <div className="mt-6 space-y-5">
          <BossField label="사업자등록번호">
            <input
              name="businessNumber"
              inputMode="numeric"
              value={no}
              onChange={(e) => setNo(bizNo(e.target.value))}
              placeholder="000-00-00000"
              required
              className={BOSS_INPUT}
            />
          </BossField>
          <BossField label="상호(가게 · 회사 이름)">
            <input name="businessName" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className={BOSS_INPUT} />
          </BossField>
          <BossField label="대표자 이름">
            <input name="representativeName" value={owner} onChange={(e) => setOwner(e.target.value)} maxLength={30} required className={BOSS_INPUT} />
          </BossField>
          <p className="text-body-2 break-keep text-slate-500">국세청에 등록된 사업자인지 확인해요. 휴폐업한 사업자는 공고를 올릴 수 없어요.</p>
          <EmployerRulesCheck defaultChecked={v?.rulesAgreed} inline />
        </div>
        {state.error && (
          <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-body-2 font-semibold break-keep text-rose-700">
            {state.error}
          </p>
        )}
      </div>
      <BossBottomBar>
        <button
          type="submit"
          disabled={!ok || pending}
          aria-busy={pending}
          className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          {pending ? "확인하는 중…" : "확인하기"}
        </button>
      </BossBottomBar>
    </form>
  );
}

function Done({
  business,
  next,
  reverifyAction,
}: {
  business: NonNullable<BossBizView["business"]>;
  next?: string;
  reverifyAction: (prev: ReverifyState, formData: FormData) => Promise<ReverifyState>;
}) {
  const [again, setAgain] = useState(false);
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(reverifyAction, {});
  const fixed = state.ok && !pending;
  return (
    <>
      <div className="flex-1 px-5 pb-6">
        <Title />
        <section className="mt-6 rounded-card border border-slate-200 p-5">
          {business.blocked ? (
            <p className="flex items-center gap-2 text-body-1 font-semibold text-rose-700">
              <ShieldAlert className="size-6" aria-hidden />
              이용이 제한된 사업자예요
            </p>
          ) : (
            <p className="flex items-center gap-2 text-body-1 font-semibold text-emerald-700">
              <span className="flex size-6 items-center justify-center rounded-full bg-emerald-600 text-white">
                <Check className="size-4" strokeWidth={3} aria-hidden />
              </span>
              확인 완료 · 정상 영업 중
            </p>
          )}
          <dl className="mt-4 space-y-3 text-body-1">
            {[
              ["상호", business.name],
              ["사업자등록번호", business.numberText],
              ["대표자", business.representative],
              ["확인한 날", business.verifiedText],
            ].map(([k, val]) => (
              <div key={k} className="flex gap-3">
                <dt className="w-28 shrink-0 text-slate-600">{k}</dt>
                <dd className="min-w-0 flex-1 font-semibold break-keep text-slate-900">{val}</dd>
              </div>
            ))}
          </dl>
        </section>
        {business.blocked ? (
          <p className="mt-4 text-body-2 break-keep text-slate-600">새 공고를 올리거나 지원자 정보를 볼 수 없어요. 고객센터(02-2135-6513)로 문의해 주세요.</p>
        ) : fixed ? (
          <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-body-2 font-semibold break-keep text-emerald-800">
            {state.pending
              ? "다시 확인했어요. 바뀐 상호는 관리자가 확인한 뒤(보통 하루 안) 공고에 보여요. 그동안 게시 중인 공고는 잠시 숨겨져요."
              : "다시 확인했어요. 바뀐 상호 · 대표자로 보여요."}
          </p>
        ) : editing ? (
          <form key={state.nonce ?? 0} action={action} className="mt-4 space-y-4 rounded-xl bg-baro-field p-4">
            <p className="text-body-2 break-keep text-slate-600">
              같은 사업자등록번호로 국세청에 다시 확인해요. 번호가 바뀌었으면 고객센터(02-2135-6513)로 문의해 주세요.
            </p>
            <BossField label="상호(가게 · 회사 이름)">
              <input name="businessName" defaultValue={business.name} maxLength={60} required className={BOSS_INPUT} />
            </BossField>
            <BossField label="대표자 이름">
              <input name="representativeName" defaultValue={business.representative} maxLength={30} required className={BOSS_INPUT} />
            </BossField>
            {state.error && (
              <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-body-2 font-semibold break-keep text-rose-700">
                {state.error}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={pending} onClick={() => setEditing(false)} className="h-12 rounded-xl bg-white text-body-1 font-semibold text-slate-800">
                그만두기
              </button>
              <button type="submit" disabled={pending} aria-busy={pending} className={cn("h-12 rounded-xl bg-slate-800 text-body-1 font-semibold text-white", pending && "opacity-60")}>
                {pending ? "확인하는 중…" : "다시 확인하기"}
              </button>
            </div>
          </form>
        ) : again ? (
          <div className="mt-4">
            <BossConfirm
              tone="field"
              title="사업자 정보를 다시 확인할까요?"
              desc="올린 공고는 그대로 남아요. 상호 · 대표자가 바뀌었을 때 다시 확인해 주세요."
              confirmLabel="다시 확인하기"
              confirmClass="bg-slate-800"
              onCancel={() => setAgain(false)}
              onConfirm={() => {
                setAgain(false);
                setEditing(true);
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAgain(true)}
            className="mt-3 flex h-12 w-full items-center justify-center text-body-2 font-medium text-slate-600 underline underline-offset-4"
          >
            정보가 바뀌었나요? 다시 확인하기
          </button>
        )}
      </div>
      <BossBottomBar>
        <Link href={next ?? "/employer"} className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
          {next ? "공고 올리러 가기" : "사장님 홈으로"}
        </Link>
      </BossBottomBar>
    </>
  );
}
