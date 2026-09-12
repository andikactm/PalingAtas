import Link from "next/link";
import { requireUser, service } from "@/lib/supabase";
import { currency } from "@/lib/config";
import { EmptyState } from "@/components/ui";
export default async function Page() {
  const user = await requireUser();
  const { data: members, error } = await service()
    .from("brand_members")
    .select("brand_id")
    .eq("user_id", user.id);
  if (error) throw error;
  const ids = members?.map((m) => m.brand_id) || [];
  const { data: brands } = ids.length
    ? await service().from("brands").select("*").in("id", ids)
    : { data: [] };
  return (
    <>
      <p className="eyebrow">BASECAMP MILIKMU</p>
      <h1>Siap naik lagi?</h1>
      <p>Pilih brand untuk melihat posisi dan langkah berikutnya.</p>
      {brands?.length ? (
        <div className="target-grid section">
          {brands.map((b) => (
            <Link
              className="target-card"
              key={b.id}
              href={`/dashboard/brand/${b.id}`}
            >
              <span className="eyebrow">{b.status}</span>
              <h2>{b.name}</h2>
              <strong>{currency(b.total_spend)}</strong>
              <span>Lihat pendakian ↗</span>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState
          title="Brand kamu belum ada di Basecamp."
          description="Masukkan brand dan pilih bid. Brand aktif setelah pembayaran terverifikasi. Pengelolaan akun bersifat opsional."
        />
      )}
    </>
  );
}
