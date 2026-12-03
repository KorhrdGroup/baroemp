import { Draft3Home } from "@/features/home-draft3/draft3-home";
import { notFound } from "next/navigation";

/* 시안 주소. 운영 홈(/)도 같은 화면이라 본문은 Draft3Home 한 곳에 둔다. */
export default function Draft3HomePage() {
  // layout 이 막아도 page 는 따로 실행돼 데이터를 읽는다(Next 16). 운영에서는 page 에서도 바로 멈춘다.
  if (process.env.VERCEL_ENV === "production") notFound();
  return <Draft3Home />;
}
