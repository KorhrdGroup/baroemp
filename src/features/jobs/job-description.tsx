import { cn } from "@/lib/utils";

/*
  일자리 상세 설명 본문(웹 · 앱 공용).
  복지 일자리 공고는 받아 올 때 "[담당 업무]\n…\n\n[지원 자격]\n…" 꼴로 조립한다(providers/ssis-welfare-provider.ts buildDescription).
  전에는 이 글을 한 덩어리로 뿌려 대괄호 제목이 본문과 똑같이 보였다. 여기서 구역 · 목록으로 나눠 실제 공고처럼 보여 준다.
  대괄호 제목이 하나도 없는 글(사장님 직접 등록 · 고용24 등)은 손대지 않고 그대로 보여 준다.
*/

type Line = { marker?: string; text: string; sub: boolean };
type Block = { title?: string; lines: Line[] };

const HEADING = /^\[\s*([^\[\]]{1,20}?)\s*\]$/;
/** 줄 머리 기호: ○ ● 같은 도형, - · 같은 작은 기호, "1)" "1." "①" 같은 번호 */
const MARKER = /^(○|●|◎|◇|◆|□|■|▶|▷|※|•|·|-|–|\*|\d{1,2}[.)]|[①-⑮]|[가-하][.)])\s*(.+)$/;
const SUB_MARKERS = new Set(["-", "–", "·", "*"]);

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block = { lines: [] };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = HEADING.exec(line);
    if (heading) {
      if (current.title || current.lines.length) blocks.push(current);
      current = { title: heading[1], lines: [] };
      continue;
    }
    const m = MARKER.exec(line);
    current.lines.push(m ? { marker: m[1], text: m[2], sub: SUB_MARKERS.has(m[1]) } : { text: line, sub: false });
  }
  if (current.title || current.lines.length) blocks.push(current);
  return blocks;
}

function Lines({ lines }: { lines: Line[] }) {
  // "- " 같은 작은 기호는 위에 큰 기호(○ · 번호) 줄이 있을 때만 한 단 들여쓴다
  const hasMain = lines.some((l) => l.marker && !l.sub);
  return (
    <ul className="space-y-1.5">
      {lines.map((l, i) =>
        l.marker ? (
          <li key={i} className={cn("flex gap-2", l.sub && hasMain && "pl-5 text-slate-600")}>
            <span aria-hidden className="w-4 shrink-0 text-center text-slate-500">
              {l.sub ? "·" : /^\d|^[①-⑮가-하]/.test(l.marker) ? l.marker : "•"}
            </span>
            <span className="min-w-0 flex-1">{l.text}</span>
          </li>
        ) : (
          <li key={i}>{l.text}</li>
        ),
      )}
    </ul>
  );
}

export function JobDescription({ text, className }: { text: string; className?: string }) {
  const blocks = parse(text);
  if (!blocks.some((b) => b.title)) {
    return <p className={cn("break-keep whitespace-pre-line", className)}>{text}</p>;
  }
  return (
    <div className={cn("divide-y divide-slate-100 break-keep", className)}>
      {/* 한 줄짜리("모집 인원 2명")도 다른 구역과 똑같이 제목 아래 왼쪽에 둔다. 값만 오른쪽에 두면 읽는 줄이 둘로 갈린다. */}
      {blocks.map((b, i) => (
        <section key={i} className="scroll-mt-20 py-5 first:pt-0 last:pb-0">
          {b.title && <h3 className="mb-2 font-semibold text-slate-900">{b.title}</h3>}
          <Lines lines={b.lines} />
        </section>
      ))}
    </div>
  );
}
