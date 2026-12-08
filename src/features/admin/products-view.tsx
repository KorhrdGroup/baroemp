"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { saveSalesProductAction } from "@/app/admin/products/actions";
import { FUNDING_LABELS, MIN_EDUCATION_LABELS, type Funding, type MinEducation, type SalesProduct } from "@/lib/products/match";

/*
  관리자 > 권할 상품. 위: 등록된 상품 카드(누르면 고치기). 아래: 새 상품 / 고치는 칸.
  목록 칸(연결 직업 · 자격)은 줄바꿈이나 쉼표로 나눠 적는다.
*/

const inputCls =
  "w-full rounded-lg border border-[#E2E5EA] bg-white px-3 py-2 text-[13.5px] outline-none focus:border-[#1F5EFF]";
const labelCls = "flex flex-col gap-1.5 text-[13px] font-semibold text-[#2B2F36]";
const hintCls = "text-[11.5px] font-normal text-[#9AA1AD]";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className={labelCls}>
      <span>
        {label}
        {hint && <span className={cn(hintCls, "ml-1.5")}>{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function ProductForm({ product, occupations, onDone }: { product?: SalesProduct; occupations: string[]; onDone: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const known = new Set(occupations);
  const [linked, setLinked] = useState((product?.linkedOccupations ?? []).join("\n"));
  const unknown = linked
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter((s) => s && known.size > 0 && !known.has(s));

  return (
    <form
      className="flex flex-col gap-4 rounded-xl border border-[#E6E8EC] bg-white p-5"
      // <form action> 은 제출 뒤 칸을 비운다 → 실패해도 적은 것이 남도록 onSubmit 으로 직접 보낸다.
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        setError(null);
        start(async () => {
          try {
            const r = await saveSalesProductAction(form);
            if (!r.ok) return setError(r.error);
            router.refresh();
            onDone();
          } catch {
            setError("저장하지 못했습니다. 관리자 계정으로 다시 로그인해 주세요.");
          }
        });
      }}
    >
      <h2 className="text-[15px] font-bold">{product ? `${product.name} 고치기` : "새 상품 등록"}</h2>
      {product && <input type="hidden" name="id" value={product.id} />}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="상품 이름">
          <input name="name" required maxLength={60} defaultValue={product?.name} className={inputCls} />
        </Field>
        <Field label="권하는 순서" hint="작을수록 먼저 권함">
          <input name="sortOrder" type="number" defaultValue={product?.sortOrder ?? 100} className={inputCls} />
        </Field>
      </div>
      <Field label="한 줄 설명" hint="영업 화면에 보임">
        <input name="summary" maxLength={300} defaultValue={product?.summary} className={inputCls} />
      </Field>
      <Field label="연결 직업" hint="이 직업이 직업진단 1순위인 회원에게 권함 · 줄마다 하나">
        <textarea
          name="linkedOccupations"
          rows={4}
          value={linked}
          onChange={(e) => setLinked(e.target.value)}
          className={inputCls}
        />
        {unknown.length > 0 && (
          <span className="text-[12px] font-normal text-[#C2560C]">
            직업 목록에 없는 이름: {unknown.join(", ")} (이름이 정확히 같아야 연결돼요)
          </span>
        )}
      </Field>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="필요 학력">
          <select name="minEducation" defaultValue={product?.minEducation ?? "high_school"} className={inputCls}>
            {(Object.keys(MIN_EDUCATION_LABELS) as MinEducation[]).map((k) => (
              <option key={k} value={k}>
                {MIN_EDUCATION_LABELS[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="꼭 있어야 하는 자격" hint="비우면 조건 없음">
          <textarea name="requiredQualifications" rows={2} defaultValue={product?.requiredQualifications.join("\n")} className={inputCls} />
        </Field>
        <Field label="이미 있으면 빼는 자격" hint="이미 딴 사람 제외">
          <textarea name="excludedQualifications" rows={2} defaultValue={product?.excludedQualifications.join("\n")} className={inputCls} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-[13px] text-[#2B2F36]">
        <input type="checkbox" name="requiresExistingStudent" defaultChecked={product?.requiresExistingStudent} />
        기존 수강생만 대상 <span className={hintCls}>(예: 실습 · 수강생 여부는 한평생 오피스 연동 뒤 채워져요. 그 전에는 이 상품 대상이 0명)</span>
      </label>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="기간">
          <input name="durationNote" maxLength={200} defaultValue={product?.durationNote} className={inputCls} />
        </Field>
        <Field label="가격">
          <input name="priceNote" maxLength={200} defaultValue={product?.priceNote ?? "교육원별 상이"} className={inputCls} />
        </Field>
      </div>
      <div className="grid gap-4 md:grid-cols-[200px_1fr]">
        <Field label="국비 여부">
          <select name="funding" defaultValue={product?.funding ?? "unknown"} className={inputCls}>
            {(Object.keys(FUNDING_LABELS) as Funding[]).map((k) => (
              <option key={k} value={k}>
                {FUNDING_LABELS[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="국비 메모">
          <input name="fundingNote" maxLength={500} defaultValue={product?.fundingNote} className={inputCls} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-[13px] text-[#2B2F36]">
        <input type="checkbox" name="active" defaultChecked={product?.active ?? true} />
        사용 중 <span className={hintCls}>(끄면 어느 회원에게도 권하지 않아요)</span>
      </label>
      <details className="text-[12px] text-[#6B7280]">
        <summary className="cursor-pointer">직업진단에 있는 직업 이름 보기 ({occupations.length}개)</summary>
        <p className="mt-2 leading-relaxed">{occupations.join(", ")}</p>
      </details>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{error}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="h-10 rounded-lg bg-[#1F5EFF] px-5 text-sm font-semibold text-white hover:bg-[#1A4FD6] disabled:opacity-60"
        >
          {pending ? "저장 중..." : "저장"}
        </button>
        <button type="button" onClick={onDone} className="h-10 rounded-lg px-4 text-sm text-[#6B7280] hover:text-[#191C22]">
          닫기
        </button>
      </div>
    </form>
  );
}

export function ProductsView({
  products,
  occupations,
  loadFailed,
}: {
  products: SalesProduct[];
  occupations: string[];
  loadFailed: boolean;
}) {
  // null: 닫힘 · "new": 새 상품 · 그 밖: 고치는 상품 id
  const [editing, setEditing] = useState<string | null>(null);
  const current = products.find((p) => p.id === editing);

  return (
    <div className="flex flex-col gap-5 text-[#191C22]">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold tracking-tight">권할 상품</h1>
          <p className="text-[13px] text-[#6B7280]">
            상품을 등록하면 직업진단 1순위 직업 · 학력 · 보유 자격이 맞는 회원에게 자동으로 권해요. 영업 리드 · 업셀링 분류 · 회원 상세에
            같은 상품이 보입니다. 교육 의향을 &ldquo;교육 없이 바로&rdquo;로 답한 회원에게는 권하지 않아요.
          </p>
        </div>
        {!loadFailed && (
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="h-10 rounded-lg bg-[#1F5EFF] px-[18px] text-sm font-semibold text-white hover:bg-[#1A4FD6]"
          >
            새 상품 등록
          </button>
        )}
      </header>

      {editing && (
        <ProductForm
          key={editing}
          product={editing === "new" ? undefined : current}
          occupations={occupations}
          onDone={() => setEditing(null)}
        />
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {products.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setEditing(p.id)}
            className={cn(
              "flex flex-col gap-2 rounded-xl border border-[#E6E8EC] bg-white p-4 text-left transition hover:border-[#C9CED6]",
              !p.active && "opacity-55",
            )}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-bold">{p.name}</span>
              <span className="flex gap-1.5">
                {!p.active && <span className="rounded bg-[#F1F2F4] px-1.5 py-0.5 text-[11.5px] text-[#6B7280]">꺼 둠</span>}
                <span className="rounded bg-[#EEF2FF] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#1F5EFF]">
                  {FUNDING_LABELS[p.funding]}
                </span>
              </span>
            </span>
            {p.summary && <span className="text-[12.5px] text-[#4B5260]">{p.summary}</span>}
            <span className="text-[12px] text-[#6B7280]">
              <b className="font-semibold text-[#2B2F36]">연결 직업</b> {p.linkedOccupations.join(", ") || "—"}
            </span>
            <span className="text-[12px] text-[#6B7280]">
              <b className="font-semibold text-[#2B2F36]">조건</b> {MIN_EDUCATION_LABELS[p.minEducation]}
              {p.requiredQualifications.length > 0 && ` · ${p.requiredQualifications.join(", ")} 필요`}
              {p.excludedQualifications.length > 0 && ` · ${p.excludedQualifications.join(", ")} 있으면 제외`}
              {p.requiresExistingStudent && " · 기존 수강생만"}
            </span>
            <span className="text-[12px] text-[#6B7280]">
              <b className="font-semibold text-[#2B2F36]">기간</b> {p.durationNote || "—"} · <b className="font-semibold text-[#2B2F36]">가격</b>{" "}
              {p.priceNote || "—"}
            </span>
            {p.fundingNote && <span className="text-[11.5px] text-[#9AA1AD]">{p.fundingNote}</span>}
          </button>
        ))}
        {products.length === 0 && !loadFailed && (
          <p className="rounded-xl border border-dashed border-[#D6D9DF] p-8 text-center text-[13px] text-[#9AA1AD] md:col-span-2">
            아직 등록한 상품이 없어요
          </p>
        )}
      </div>
    </div>
  );
}
