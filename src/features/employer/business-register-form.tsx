"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { registerBusinessAction, type RegisterState } from "./employer-actions";

export function BusinessRegisterForm() {
  const [state, action, pending] = useActionState<RegisterState, FormData>(registerBusinessAction, {});
  const v = state.values;
  return (
    <form key={state.nonce ?? 0} action={action} className="space-y-5 rounded-card bg-white p-6">
      <div className="space-y-2">
        <Label htmlFor="businessNumber">사업자등록번호</Label>
        <Input id="businessNumber" name="businessNumber" inputMode="numeric" defaultValue={v?.businessNumber} placeholder="000-00-00000" required maxLength={12} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="businessName">상호(가게 · 회사 이름)</Label>
        <Input id="businessName" name="businessName" defaultValue={v?.businessName} required maxLength={60} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="representativeName">대표자 이름</Label>
        <Input id="representativeName" name="representativeName" defaultValue={v?.representativeName} required maxLength={30} />
      </div>
      <p className="text-body-3 font-medium text-slate-600">
        국세청에서 지금 영업 중인 사업자인지 확인해요. 상호와 담당자 이름은 공고에 함께 보여요.
        새 지원자가 생기면 휴대폰 인증한 번호로 알림 문자를 보내 드려요.
      </p>
      {state.error && <p role="alert" className="text-body-3 font-semibold text-rose-600">{state.error}</p>}
      <Button type="submit" disabled={pending} className="h-12 w-full rounded-xl text-body-1 font-semibold">
        {pending ? "확인하는 중…" : "사업자 확인하고 등록하기"}
      </Button>
    </form>
  );
}
