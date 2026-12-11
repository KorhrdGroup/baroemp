"use client";

import { useState, useTransition } from "react";
import { MapPin, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { openPostcode } from "@/features/employer/postcode";
import { AppSheet } from "./app-sheet";
import { BOSS_INPUT, BossField } from "./app-boss-parts";

/*
  업체 정보 시트(확정안 boss.tsx ShopSheet, 12/10): 주소 · 대표 번호 · 공고 담당자. 공고를 쓸 때 근무지 · 담당자를 미리 채운다.
  시안과 다른 점: 주소는 공고 근무지처럼 주소 검색(우편번호 위젯)으로 골라 시 · 도까지 받는다(공고 지역이 맞게).
  대표 번호는 구직자에게 보이지 않는다(정책 9). 담당자에는 이름만(공고에 연락처를 적을 수 없어서).
*/

export interface BossShop {
  address: string;
  sido: string;
  sigungu: string;
  phone: string;
  contactName: string;
}

export function BossShopSheet({
  initial,
  saveAction,
  onSaved,
  onClose,
}: {
  initial: BossShop;
  saveAction: (shop: BossShop) => Promise<{ error?: string }>;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <AppSheet
      label="업체 정보"
      onClose={onClose}
      locked={busy}
      className="max-h-[90dvh] overflow-y-auto px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      {(close) => (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-title-3 font-semibold text-slate-900">업체 정보</h2>
              <p className="mt-1 text-body-2 break-keep text-slate-600">공고를 쓸 때 근무지와 담당자를 미리 채워 드려요.</p>
            </div>
            <button type="button" aria-label="닫기" onClick={close} className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center text-slate-700">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <div className="mt-5 space-y-5">
            <div>
              <p className="mb-2 text-body-2 font-semibold text-slate-800">주소</p>
              <button
                type="button"
                onClick={() => openPostcode((p) => setV((x) => ({ ...x, address: p.address, sido: p.sido, sigungu: p.sigungu })), "업체 주소 검색")}
                className={cn(BOSS_INPUT, "flex items-center gap-2 text-left")}
              >
                <MapPin className="size-5 shrink-0 text-baro-blue" aria-hidden />
                <span className={cn("min-w-0 flex-1 truncate [html[data-ah-big]_&]:break-keep [html[data-ah-big]_&]:whitespace-normal", !v.address && "text-slate-400")}>{v.address || "눌러서 주소를 찾아 주세요"}</span>
                <span className="shrink-0 text-body-2 font-semibold text-baro-blue-600">{v.address ? "바꾸기" : "검색"}</span>
              </button>
              {v.address && (
                <button
                  type="button"
                  onClick={() => setV((x) => ({ ...x, address: "", sido: "", sigungu: "" }))}
                  className="mt-1 h-11 text-body-3 font-medium text-slate-500 underline underline-offset-4"
                >
                  주소 지우기
                </button>
              )}
            </div>
            <BossField label="대표 번호">
              <input
                inputMode="tel"
                value={v.phone}
                maxLength={20}
                onChange={(e) => setV({ ...v, phone: e.target.value })}
                placeholder="예: 031-000-0000"
                className={BOSS_INPUT}
              />
            </BossField>
            <BossField label="공고 담당자" optional>
              <input
                value={v.contactName}
                maxLength={30}
                onChange={(e) => setV({ ...v, contactName: e.target.value })}
                placeholder="예: 이시안 실장"
                className={BOSS_INPUT}
              />
            </BossField>
            <p className="text-body-3 break-keep text-slate-500">대표 번호는 구직자에게 보이지 않아요. 지원은 바로 지원으로 받아요.</p>
          </div>
          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-body-2 font-semibold break-keep text-rose-700">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={busy}
            aria-busy={busy}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await saveAction({
                  address: v.address.trim(),
                  sido: v.sido,
                  sigungu: v.sigungu,
                  phone: v.phone.trim(),
                  contactName: v.contactName.trim(),
                });
                if (r.error) {
                  setError(r.error);
                  return;
                }
                onSaved();
                close();
              })
            }
            className="mt-7 h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:opacity-60 [html[data-ah-big]_&]:mt-5"
          >
            {busy ? "저장하는 중…" : "저장하기"}
          </button>
        </>
      )}
    </AppSheet>
  );
}
