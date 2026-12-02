import type { LucideIcon } from "lucide-react";
import { LayoutDashboard, BarChart3, Network, Coins, ClipboardList, Briefcase, FileText, Users, Target, MessageSquare, BellRing, Smartphone, Layers } from "lucide-react";

export interface AdminNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

/**
 * 관리자 사이드바 메뉴.
 * 배열 기반이므로 향후 LMS/CRM 메뉴를 코드 구조 변경 없이 추가할 수 있다.
 */
export const adminNavItems: AdminNavItem[] = [
  { label: "대시보드", href: "/admin", icon: LayoutDashboard },
  { label: "회원 관리", href: "/admin/users", icon: Users },
  { label: "내게 맞는 직업찾기", href: "/admin/assessments", icon: ClipboardList },
  { label: "전국 채용공고", href: "/admin/jobs", icon: Briefcase },
  { label: "지원금찾기", href: "/admin/support", icon: Coins },
  { label: "이력서·자소서 첨삭", href: "/admin/resumes", icon: FileText },
  { label: "취업 컨설팅", href: "/admin/consultations", icon: MessageSquare },
  { label: "공고 알림", href: "/admin/job-alerts", icon: BellRing },
  { label: "앱 푸시", href: "/admin/push", icon: Smartphone },
  // 각 서비스 관리 메뉴를 다 지난 뒤에 둔다. 앞의 메뉴들을 가로질러 보는 화면이라 순서상 마지막이다.
  { label: "영업 리드", href: "/admin/sales-leads", icon: Target },
  // 직업진단 필수 문항(교육 의향 · 취업 시기)으로 회원을 제안 묶음별로 나눈 화면.
  { label: "업셀링 분류", href: "/admin/upsell", icon: Layers },
  { label: "통계", href: "/admin/stats", icon: BarChart3 },
  // 숫자 표 대신 그림으로 보는 화면(회원 여정 트리 · 키워드 버블 …). 통계와 나눠 둔다.
  { label: "시각화", href: "/admin/visual", icon: Network },
];

export const adminTopNavItems = [
  { label: "회원", href: "/admin/users" },
  { label: "직업찾기", href: "/admin/assessments" },
  { label: "채용공고", href: "/admin/jobs" },
  { label: "지원금", href: "/admin/support" },
  { label: "이력서", href: "/admin/resumes" },
  { label: "컨설팅", href: "/admin/consultations" },
  { label: "공고 알림", href: "/admin/job-alerts" },
  { label: "앱 푸시", href: "/admin/push" },
  { label: "영업 리드", href: "/admin/sales-leads" },
  { label: "업셀링", href: "/admin/upsell" },
  { label: "통계", href: "/admin/stats" },
  { label: "시각화", href: "/admin/visual" },
];
