/**
 * 검색 로봇에게만 주는 일자리 목록. 화면 · 제목 · 설명 · 대표 주소(/jobs)는 jobs/page.tsx 그대로이고,
 * 이 폴더에 loading.tsx 가 없어 공고 목록이 처음부터 본문에 담겨 나간다. 여기에 loading.tsx 를 만들지 말 것.
 * 사람은 이 주소로 오지 않는다 — proxy.ts 의 crawlerJobsResponse 가 로봇의 /jobs 만 이리로 돌리고, 직접 열면 /jobs 로 보낸다.
 */
export { default, metadata } from "../jobs/page";
