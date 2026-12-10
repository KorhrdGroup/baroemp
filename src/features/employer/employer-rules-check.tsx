import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { EMPLOYER_RULES_SECTIONS } from "./employer-rules-content";

/**
 * [필수] 사장님 이용 규칙 동의 체크(설계 4-4). 사업자 등록 폼 · (동의 전 기존 사장님의) 공고 폼에 쓴다.
 * 서버(registerBusiness · 공고 저장)가 다시 확인하므로 화면 체크는 안내용이다.
 * - 웹: "사장님 이용 규칙 보기"는 새 탭(쓰던 폼이 그대로 남는다).
 * - 앱(inline): 웹뷰에서 새 탭은 같은 화면을 갈아 끼워 쓰던 입력이 날아갈 수 있어, 그 자리에서 규칙 전문을 접었다 편다.
 */
export function EmployerRulesCheck({ defaultChecked = false, inline = false }: { defaultChecked?: boolean; inline?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          name="rulesAgreed"
          required
          defaultChecked={defaultChecked}
          className="mt-1 size-5 shrink-0 accent-baro-blue"
        />
        <span className="text-body-2 font-semibold break-keep text-slate-900">
          <span className="text-baro-blue-600">[필수]</span> 사장님 이용 규칙에 동의해요
          <span className="mt-0.5 block text-body-3 font-medium text-slate-600">
            연락처 · 돈 요구 · 불법 · 성인 · 차별 공고는 올릴 수 없고, 어기면 바로 이용이 제한돼요(무관용).
          </span>
        </span>
      </label>
      {inline ? (
        <details className="group mt-2 ml-8">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-body-3 font-semibold text-baro-blue-600 [&::-webkit-details-marker]:hidden">
            <span className="underline underline-offset-2">사장님 이용 규칙 보기</span>
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-1 max-h-80 space-y-4 overflow-y-auto rounded-lg bg-baro-field p-4 text-body-3 leading-6 font-medium break-keep text-slate-700">
            {EMPLOYER_RULES_SECTIONS.map((sec) => (
              <section key={sec.heading}>
                <h3 className="mb-1 font-semibold text-slate-900">{sec.heading}</h3>
                <ul className="list-disc space-y-1 pl-5">
                  {sec.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </section>
            ))}
            <p>자세한 내용은 이용약관 제 8조(구인 공고 등 게시물)를 따라요. 문의: 고객센터 02-2135-6513</p>
          </div>
        </details>
      ) : (
        <Link
          href="/employer/rules"
          target="_blank"
          className="mt-2 ml-8 inline-block text-body-3 font-semibold text-baro-blue-600 underline underline-offset-2"
        >
          사장님 이용 규칙 보기
        </Link>
      )}
    </div>
  );
}
