/*
  앱 지원금 상세에서 공공데이터 원문을 "모양만" 정리하는 규칙(12/11 피드백: 필요서류 · 긴 문단 · 여러 조건이 한 덩어리라 핵심이 안 보임).
  원칙: 원문 낱말은 바꾸거나 빼지 않는다. 끊고 · 묶고 · 강조만 한다. 규칙에 안 맞는 글은 원문 그대로 둔다.
*/

/** 괄호 밖 쉼표 · 빗금(/) · 줄바꿈에서 끊는다. "1,000" 같은 숫자 쉼표와 괄호 안 쉼표는 끊지 않는다. */
function splitTopLevel(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ("([{（「".includes(ch)) depth++;
    if (")]}）」".includes(ch)) depth = Math.max(0, depth - 1);
    const numberComma = ch === "," && /\d/.test(text[i - 1] ?? "") && /^\d{3}(?!\d)/.test(text.slice(i + 1));
    const cut = depth === 0 && !numberComma && (ch === "," || ch === "\n" || ch === "，" || (ch === "/" && text[i - 1] === " " && text[i + 1] === " "));
    if (cut) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((s) => s.replace(/^[-\s○●•·*]+/, "").trim()).filter(Boolean);
}

/** "근로자의 경우 …", "자영업자인 경우: …" 처럼 조건으로 시작하는 조각. 조건 글은 원문 그대로 둔다. */
const CASE_PREFIX = /^(.{1,24}?(?:의|인|일|한|은|는)?\s*경우)\s*[:：,]?\s*(.*)$/;

export interface DocumentGroup {
  /** 원문의 조건 글("근로자의 경우"). 없으면 맨 앞 묶음. */
  label?: string;
  items: string[];
}

/**
 * 필요서류: 쉼표로 이어 붙인 한 덩어리를 서류 하나씩 끊고, "~의 경우"가 나오면 그 뒤 서류를 그 조건 아래로 묶는다.
 * 원문이 이미 줄마다 나뉘어 와도(["신분증", "소득증빙서류"]) 같은 결과가 된다.
 */
export function supportDocumentGroups(docs: string[] | undefined): DocumentGroup[] {
  if (!docs?.length) return [];
  const groups: DocumentGroup[] = [{ items: [] }];
  for (const doc of docs) {
    for (const piece of splitTopLevel(doc)) {
      const m = piece.match(CASE_PREFIX);
      if (m && m[2]) {
        groups.push({ label: m[1].trim(), items: [m[2].trim()] });
      } else if (m && !m[2]) {
        groups.push({ label: m[1].trim(), items: [] });
      } else {
        groups[groups.length - 1].items.push(piece);
      }
    }
  }
  return groups.filter((g) => g.items.length > 0);
}

const METHOD_WORDS: [RegExp, string][] = [
  [/온라인|인터넷|홈페이지|누리집/, "온라인 신청"],
  [/방문/, "방문 신청"],
  [/우편/, "우편 신청"],
  [/팩스|FAX/i, "팩스 신청"],
  [/전화/, "전화 신청"],
  [/이메일|전자우편/, "이메일 신청"],
];

const METHOD_FILLER = /온라인|인터넷|홈페이지|누리집|방문|우편|팩스|FAX|전화|이메일|전자우편|신청|접수|기타|또는|및|[·,/\s]/gi;

export interface ApplyMethod {
  /** 신청 방식 칩(원문에 그 말이 있을 때만). */
  methods: string[];
  /** 방식 말 밖의 나머지 원문 조각("접수기관: 고용노동부 각 지역 관할 고용센터"). */
  notes: string[];
}

/** 신청방법: 방식 말(온라인 · 방문 …)은 칩으로, 나머지(접수기관 등)는 원문 줄로. 방식 말이 없으면 원문 그대로 한 줄. */
export function supportApplyMethod(raw: string | undefined): ApplyMethod | null {
  const text = raw?.trim();
  if (!text) return null;
  const segments = text.split(/\s+\/\s+|\n|\s*\|\|\s*/).map((s) => s.trim()).filter(Boolean);
  const methods: string[] = [];
  const notes: string[] = [];
  for (const seg of segments) {
    // 방식 말과 이음말("신청 · 또는 · 기타")만 있는 조각만 칩으로 바꾼다. "고용센터 방문 또는 워크넷 온라인 신청"처럼
    // 다른 낱말(어디로)이 섞이면 칩으로 바꾸는 순간 그 낱말이 빠지므로 원문 줄로 둔다.
    const onlyMethodWords = !seg.replace(METHOD_FILLER, "").trim();
    const found = onlyMethodWords ? METHOD_WORDS.filter(([re]) => re.test(seg)).map(([, label]) => label) : [];
    if (found.length) {
      for (const f of found) if (!methods.includes(f)) methods.push(f);
    } else {
      notes.push(seg);
    }
  }
  if (!methods.length) return { methods: [], notes: [text] };
  return { methods, notes };
}

export interface ContactLine {
  /** 전화번호를 뺀 이름 쪽 원문("고용노동부 고객상담센터"). */
  name: string;
  /** 화면에 보일 번호(원문 그대로) · 걸 번호(숫자만). */
  phone?: { display: string; dial: string };
}

const PHONE = /(?<![\d-])(0\d{1,2}-\d{3,4}-\d{4}|0\d{9,10}|1[5-9]\d{2}-\d{4}|1[3-9]\d{2}|1[0-3]\d)(?![\d\-가-힣])/;

/** 문의처: 여러 곳이면 줄마다, 전화번호는 눌러서 거는 단추로 뗀다. 번호가 없으면 이름(원문)만. */
export function supportContactLines(raw: string | undefined): ContactLine[] {
  const text = raw?.trim();
  if (!text) return [];
  return text
    .split(/\s*\|\|\s*|\n|\s*,\s*(?=\D)/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(PHONE);
      if (!m) return { name: part };
      const name = part.replace(m[0], "").replace(/[\s/·:()（）-]+$/, "").replace(/^[\s/·:()（）-]+/, "").trim();
      // "국번없이 1350"은 이름이 아니라 번호 설명이라 원문 그대로 둔다
      return { name: !name || /^국번\s*없이$/.test(name) ? part : name, phone: { display: m[0], dial: m[0].replace(/\D/g, "") } };
    });
}

/**
 * 사업 상세 원문은 한 문장을 쉼표에서 줄바꿈해 보내기도 한다("…파악하고,\n희망하는 …").
 * 쉼표로 끝나는 줄은 다음 줄(기호로 시작하지 않을 때)과 이어 붙여 문장 조각이 따로 놀지 않게 한다. 낱말은 그대로.
 */
export function joinBrokenLines(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    const startsWithMark = /^\s*[○●◦❍◯■□▶▷◆◇※*•·\-–‐]/.test(line);
    if (prev !== undefined && /,\s*$/.test(prev) && line.trim() && !startsWithMark) {
      out[out.length - 1] = `${prev.trimEnd()} ${line.trim()}`;
    } else {
      out.push(line);
    }
  }
  return out.join("\n");
}

/** 훑어볼 때 눈에 걸리게 굵게 칠할 숫자 조각: "4~7회차", "1/2", "12개월", "최대 500만원", "1:1". */
export const SUPPORT_NUMBER_PATTERN =
  /(?:최대\s*)?\d[\d,.]*(?:\s*[~∼\-/:]\s*\d[\d,.]*)?\s*(?:회차|회|개월|년|일|주|시간|%|퍼센트|만\s*원|억\s*원|천\s*원|원|세|명|배|단계|차)?/g;

/** 글을 [보통, 숫자, 보통, 숫자, …] 조각으로 나눈다(홀수 칸이 숫자). 한 자리 숫자 하나뿐인 조각("1")도 칠한다. */
export function splitNumbers(text: string): string[] {
  const parts: string[] = [];
  let last = 0;
  for (const m of text.matchAll(SUPPORT_NUMBER_PATTERN)) {
    const start = m.index ?? 0;
    const hit = m[0].trimEnd();
    if (!hit) continue;
    parts.push(text.slice(last, start), hit);
    last = start + hit.length;
  }
  parts.push(text.slice(last));
  return parts;
}
