"use client";

/*
  "본인 또는 가족에게 장애가 있어요"를 고를 때 펼치는 민감정보 따로 동의(개인정보 보호법 제23조). 웹 진단(support-flow) · 앱 진단(app-support-quiz)이 같이 쓴다.
  동의하면 그 항목이 골라지고 동의 시각이 답에 남는다. 동의하지 않아도 진단은 그대로 이어진다(장애인 대상 제도만 따로 안내하지 않음).
*/
export function SensitiveTraitConsent({ onAgree, onCancel }: { onAgree: () => void; onCancel: () => void }) {
  return (
    <div role="group" aria-label="민감정보 수집·이용 동의" className="rounded-xl border border-slate-300 bg-slate-50 p-4">
      <p className="text-body-1 font-semibold break-keep text-slate-900">[선택] 민감정보(장애 여부) 수집·이용 동의</p>
      <dl className="mt-2 space-y-1 text-body-2 break-keep text-slate-700">
        <div className="flex gap-2">
          <dt className="w-16 flex-none font-medium text-slate-900">목적</dt>
          <dd>장애인 대상 지원금 · 우선지원 제도 안내</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-16 flex-none font-medium text-slate-900">항목</dt>
          <dd>본인 또는 가족의 장애 여부</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-16 flex-none font-medium text-slate-900">보유 기간</dt>
          <dd>회원 탈퇴 또는 진단 기록 삭제 때까지</dd>
        </div>
      </dl>
      <p className="mt-2 text-body-2 break-keep text-slate-600">
        동의하지 않아도 진단은 그대로 할 수 있어요. 장애인 대상 제도만 따로 안내되지 않아요.
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onCancel} className="h-12 flex-1 rounded-lg border border-slate-300 bg-white text-body-1 font-medium text-slate-800">
          선택 안 할게요
        </button>
        <button type="button" onClick={onAgree} className="h-12 flex-1 rounded-lg bg-slate-900 text-body-1 font-semibold text-white">
          동의하고 선택
        </button>
      </div>
    </div>
  );
}
