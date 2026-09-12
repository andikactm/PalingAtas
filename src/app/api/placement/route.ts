import { z } from "zod";
import { service } from "@/lib/supabase";
import { rateLimit, guestError } from "@/lib/guest";
import { demoEnabled, demoBrands } from "@/lib/demo";
export async function GET(request: Request) {
  try {
    const q = z
      .object({
        category: z.uuid(),
        amount: z.coerce.number().int().min(10000).max(1000000000),
        brand: z.uuid().optional(),
      })
      .parse(Object.fromEntries(new URL(request.url).searchParams));
    if (!demoEnabled()) await rateLimit(request, "estimate", 120, 60);
    const amounts = [...new Set([10000, 25000, 50000, 100000, q.amount])];
    const choices = await Promise.all(
      amounts.map(async (amount) => {
        if (demoEnabled()) {
          const rows = demoBrands(),
            total =
              amount +
              Number(rows.find((b) => b.id === q.brand)?.total_spend || 0),
            others = rows.filter(
              (b) => b.id !== q.brand && b.total_spend >= total,
            );
          return {
            amount,
            overall: others.length + 1,
            category:
              others.filter((b) => b.category_id === q.category).length + 1,
            total,
          };
        }
        const { data, error } = await service().rpc("estimate_placement", {
          p_category: q.category,
          p_amount: amount,
          p_brand: q.brand || null,
        });
        if (error) throw error;
        return { amount, ...data };
      }),
    );
    return Response.json(
      { choices },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return guestError(error);
  }
}
