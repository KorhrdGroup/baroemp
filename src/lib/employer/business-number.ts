/** 사업자등록번호: 숫자 10자리. 끝자리는 국세청 검증식으로 맞춘다. */
const WEIGHTS = [1, 3, 7, 1, 3, 7, 1, 3, 5];

export function normalizeBusinessNumber(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return /^\d{10}$/.test(digits) ? digits : null;
}

export function isValidBusinessNumber(bno: string): boolean {
  if (!/^\d{10}$/.test(bno)) return false;
  const d = bno.split("").map(Number);
  let sum = WEIGHTS.reduce((acc, w, i) => acc + d[i] * w, 0);
  sum += Math.floor((d[8] * 5) / 10);
  return (10 - (sum % 10)) % 10 === d[9];
}

export function formatBusinessNumber(bno: string): string {
  return `${bno.slice(0, 3)}-${bno.slice(3, 5)}-${bno.slice(5)}`;
}
