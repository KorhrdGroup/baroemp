import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { LoadError } from "@/features/admin/stats/ui/section";
import { listOccupationNames, listSalesProducts } from "@/services/sales-products.service";
import { ProductsView } from "@/features/admin/products-view";
import type { SalesProduct } from "@/lib/products/match";

/**
 * 관리자 > 권할 상품(2026-12-04 이사님 요청 "상품 중심").
 * 상품마다 연결 직업 · 필요 학력 · 보유 자격 조건 · 기간 · 가격 · 국비 여부를 적어 두면,
 * 영업 리드 · 업셀링 분류 · 회원 상세가 회원 조건과 맞춰 자동으로 권한다(src/lib/products/match.ts).
 */
export default async function AdminProductsPage() {
  await assertAdminPage();
  let products: SalesProduct[] = [];
  let loadError: string | null = null;
  try {
    products = await listSalesProducts();
  } catch (e) {
    loadError = e instanceof Error ? e.message : String(e);
  }
  const occupations = await listOccupationNames();

  return (
    <div className="flex max-w-[1100px] flex-col gap-4">
      {loadError && <LoadError message={loadError} />}
      <ProductsView products={products} occupations={occupations} loadFailed={!!loadError} />
    </div>
  );
}
