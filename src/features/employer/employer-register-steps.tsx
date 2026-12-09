"use client";

import { useState } from "react";
import { Check, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { PointPhoneVerify } from "@/features/points/point-phone-verify";
import { BusinessRegisterForm } from "./business-register-form";

const STEPS = ["휴대폰 인증", "사업자 확인", "공고 올리기"];

/**
 * 사업자 등록 두 걸음(휴대폰 인증 → 사업자 확인)을 한 화면에서 이어 간다.
 * 인증되면 화면을 새로 불러오지 않고 단계 표시와 카드만 바꿔, 멈췄다 넘어가는 느낌 없이 다음 칸으로 간다.
 */
export function EmployerRegisterSteps({ initiallyVerified, defaultPhone }: { initiallyVerified: boolean; defaultPhone: string }) {
  const [verified, setVerified] = useState(initiallyVerified);
  const [justVerified, setJustVerified] = useState(false);
  const current = verified ? 1 : 0;
  return (
    <div>
      <ol aria-label="등록 단계" className="flex flex-wrap items-center gap-x-2 gap-y-2">
        {STEPS.map((label, i) => {
          const done = i < current;
          const now = i === current;
          return (
            <li key={label} className="flex items-center gap-2" aria-current={now ? "step" : undefined}>
              {i > 0 && <span aria-hidden className="h-px w-5 bg-slate-300" />}
              <span
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3.5 py-2 text-body-3 font-semibold transition-colors duration-300",
                  now ? "bg-baro-blue text-white" : done ? "bg-baro-blue-50 text-baro-blue-600" : "bg-white text-slate-600",
                )}
              >
                {done ? <Check aria-hidden className="size-4" /> : <span aria-hidden>{i + 1}</span>}
                {label}
                {done && <span className="sr-only">(완료)</span>}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-5">
        {verified ? (
          // key 로 새 카드가 아래에서 살짝 올라오게 한다(mp-rise).
          <div key="business" className="mp-rise">
            {justVerified && (
              <p role="status" className="mb-3 flex items-center gap-2 rounded-xl bg-baro-blue-50 px-4 py-3 text-body-2 font-semibold text-baro-blue-600">
                <CircleCheck aria-hidden className="size-5 shrink-0" />
                휴대폰 인증을 마쳤어요. 이제 사업자 정보만 적으면 돼요.
              </p>
            )}
            <BusinessRegisterForm autoFocus={justVerified} />
          </div>
        ) : (
          <PointPhoneVerify
            pending={0}
            defaultPhone={defaultPhone}
            purpose="employer"
            onVerified={() => {
              setJustVerified(true);
              setVerified(true);
            }}
          />
        )}
      </div>
    </div>
  );
}
