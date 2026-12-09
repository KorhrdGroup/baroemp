import { getEmploymentDestinationRepository, getJobRepository, getOccupationRepository } from "@/lib/repositories";
import type { EmploymentDestination, Job } from "@/types";

/**
 * Job -> Employment Destination 분류 (STEP 7.5 스펙 5번).
 * V1은 Rule/Keyword 기반이다. destination.classifierKeywords 중 title/company/description에
 * 가장 많이 매칭되는 destination을 선택한다 (동률이면 orderIndex가 낮은 destination을 우선한다).
 *
 * 향후 AI Classification으로 교체하더라도 classifyJob()의 시그니처만 유지하면
 * 호출부(재분류 배치, Job Sync 이후 재분류 등)를 바꿀 필요가 없다.
 */
export function classifyJob(job: Job, destinations: EmploymentDestination[]): EmploymentDestination | null {
  if (destinations.length === 0) return null;
  const haystack = `${job.title} ${job.companyName} ${job.description ?? ""}`.toLowerCase();

  let best: { destination: EmploymentDestination; score: number } | null = null;
  for (const destination of destinations) {
    const score = destination.classifierKeywords.filter((keyword) => haystack.includes(keyword.toLowerCase())).length;
    if (score === 0) continue;
    if (!best || score > best.score || (score === best.score && destination.orderIndex < best.destination.orderIndex)) {
      best = { destination, score };
    }
  }
  return best?.destination ?? null;
}

/** 분류 배치가 한 번에 읽는 공고 수(쪽 크기). PostgREST 한도 1000 안. */
const CLASSIFY_PAGE_SIZE = 500;

/**
 * 특정 occupation에 속한 jobCategory의 게시 중 공고를 순회해 destination을 재분류하고
 * jobs.employment_destination_id를 갱신한다 (관리자 수동 재분류/Job Sync 이후 배치용).
 * 예전엔 마감 포함 직종 공고를 select * 로 한꺼번에 읽었다(요양보호사 4.5만 건). 이제 게시 중 공고만,
 * 분류에 쓰는 열만, id 순으로 한 쪽씩 읽어 메모리에 직종 전체를 올리지 않는다.
 */
export async function classifyJobsForOccupation(occupationId: string): Promise<{ scanned: number; classified: number }> {
  const [occupation, destinations] = await Promise.all([
    getOccupationRepository().findById(occupationId),
    getEmploymentDestinationRepository().findAll({ occupationId, status: "active" }),
  ]);
  if (!occupation?.jobCategoryCode || destinations.length === 0) return { scanned: 0, classified: 0 };

  const jobRepo = getJobRepository();
  let scanned = 0;
  let classified = 0;
  let afterId: string | undefined;
  for (;;) {
    const page = await jobRepo.findActivePageByCategory({ jobCategory: occupation.jobCategoryCode, afterId, limit: CLASSIFY_PAGE_SIZE });
    for (const job of page) {
      const destination = classifyJob(job, destinations);
      if (destination && job.employmentDestinationId !== destination.id) {
        await jobRepo.update(job.id, { employmentDestinationId: destination.id } as never);
        classified += 1;
      }
    }
    scanned += page.length;
    if (page.length < CLASSIFY_PAGE_SIZE) break;
    afterId = page[page.length - 1].id;
  }
  return { scanned, classified };
}
