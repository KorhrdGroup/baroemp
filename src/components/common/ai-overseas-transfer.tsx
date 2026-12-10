/*
  개인정보처리방침 제25조 제4항(AI 기능 국외 이전) 본문 — 방침 페이지 · 앱 AI 동의 시트 · 가입 화면 · 필수 동의 화면(/consent)이 같은 글을 쓴다.
  앱 동의 시트는 방침 페이지로 넘어가면 쓰던 화면(저장 전 이력서 · 진단 답)을 떠나므로, 이 글을 시트 안에서 그대로 보여 준다.
  글을 고치면 두 곳이 같이 바뀐다(방침 시행일 · 부칙도 같이 볼 것).
*/

export const AI_OVERSEAS_TRANSFER_INTRO =
  "회사는 AI 기능 제공을 위해 다음과 같이 개인정보를 국외로 이전합니다. 이 이전은 이용자가 회원가입 때 또는 AI 기능을 처음 사용할 때 이전 사항을 알리고 받은 동의(선택)에 따라서만 이루어집니다.";

export const AI_OVERSEAS_TRANSFER_ITEMS: { label: string; text: string }[] = [
  { label: "이전받는 자", text: "Anthropic, PBC (정보관리책임자 연락처: privacy@anthropic.com)" },
  { label: "이전되는 국가", text: "미국" },
  {
    label: "이전되는 개인정보 항목",
    text: "AI 기능을 사용할 때 이용자가 작성한 이력서 내용(경력·학력·자격·기술·자기소개 문장, 희망 직무), 자기소개서 문항과 답변·경험 내용, 직업진단 답변 내용. 이름·연락처·주소 칸은 보내지 않으나, 이용자가 본문에 직접 적은 내용은 그대로 전송됩니다.",
  },
  {
    label: "이전 일시 및 방법",
    text: "AI 기능(AI 이력서 점검·문장 다듬기·소개 문장 만들기, AI 자기소개서 초안·점검, 직업진단 맞춤 질문·결과 요약)을 사용할 때마다 암호화된 통신망(HTTPS)으로 전송",
  },
  {
    label: "이전받는 자의 이용 목적",
    text: "이용자가 요청한 AI 결과(점검 의견, 다듬은 문장, 초안, 맞춤 질문, 결과 요약)의 생성. 이전받는 자는 이전받은 내용을 AI 모델 학습에 사용하지 않습니다.",
  },
  {
    label: "보유·이용 기간",
    text: "이전받는 자는 결과 생성 후 원칙적으로 30일 이내에 삭제합니다. 다만 이전받는 자의 이용정책 위반 여부 검토나 법령에 따라 보관이 필요한 경우에는 그 기간 동안 보관될 수 있습니다.",
  },
  {
    label: "거부 방법 및 거부 시 불이익",
    text: "이용자는 회원가입 때 표시되는 선택 동의 항목이나 AI 기능을 처음 사용할 때 표시되는 동의 창에서 동의하지 않을 수 있으며, 동의한 뒤에도 앱의 설정 또는 웹의 마이페이지 > 내 정보에서 언제든지 철회할 수 있습니다. 동의하지 않거나 철회하면 AI 기능만 이용할 수 없으며, 이력서·자기소개서 직접 작성과 직업진단(기본 질문) 등 다른 서비스는 그대로 이용할 수 있습니다.",
  },
];

/** 제25조 제4항의 항목 목록(ul). 목록 모양(글머리표 · 들여쓰기)은 감싸는 쪽이 정한다(방침 페이지는 PolicyArticle 이 준다). */
export function AiOverseasTransferList({ className }: { className?: string }) {
  return (
    <ul className={className}>
      {AI_OVERSEAS_TRANSFER_ITEMS.map((item) => (
        <li key={item.label}>
          {item.label}: {item.text}
        </li>
      ))}
    </ul>
  );
}

/**
 * 동의 화면 안에서 펼쳐 보는 고지 전문(제25조 제4항 본문 + 항목). 가입 화면 · 필수 동의 화면(/consent)이 쓴다.
 * 방침 페이지로 넘어가지 않고 그 자리에서 보여 준다 — 쓰던 가입 입력이 날아가지 않게.
 * hidden 이면 문서에는 남기고 화면에서만 감춘다(펼침 단추의 aria-controls 가 가리킬 수 있게).
 */
export function AiOverseasTransferDetails({
  id,
  hidden,
  className,
}: {
  id: string;
  hidden?: boolean;
  className?: string;
}) {
  return (
    <section id={id} hidden={hidden} aria-label="AI 기능 이용을 위한 개인정보 국외 이전 안내" className={className}>
      <p>{AI_OVERSEAS_TRANSFER_INTRO}</p>
      <AiOverseasTransferList className="mt-2 list-disc space-y-1 pl-5" />
      <p className="mt-2 text-slate-500">개인정보처리방침 제25조(국외 이전 개인정보의 보호) 제4항과 같은 내용이에요.</p>
    </section>
  );
}
