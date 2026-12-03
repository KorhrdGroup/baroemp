/** tabs.ts 의 카드 순서대로 그린다. [a, b] 로 묶인 줄은 넓은 화면에서 나란히. */
export function CardRows<K extends string>({
  order,
  cards,
}: {
  order: readonly (K | readonly K[])[];
  cards: Record<K, React.ReactNode>;
}) {
  return (
    <div className="flex flex-col gap-5">
      {order.map((item) =>
        typeof item === "string" ? (
          <div key={item}>{cards[item]}</div>
        ) : (
          <div key={item.join("+")} className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr))]">
            {item.map((k) => (
              <div key={k} className="h-full [&>section]:h-full">
                {cards[k]}
              </div>
            ))}
          </div>
        ),
      )}
    </div>
  );
}
