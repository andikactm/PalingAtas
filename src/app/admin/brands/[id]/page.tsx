import { ClaimReview } from "@/components/claim-review";
import { notFound } from "next/navigation";
import { requireAdmin, service } from "@/lib/supabase";
import { RevisionForm } from "@/components/admin-forms";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params,
    db = service();
  const [{ data: b }, { data: p }, { data: audit }] = await Promise.all([
    db.from("brands").select("*").eq("id", id).single(),
    db.from("brand_private").select("*").eq("brand_id", id).single(),
    db
      .from("admin_audit_logs")
      .select("*")
      .eq("entity_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (!b) notFound();
  const { data: revisions } = await db
    .from("brand_revisions")
    .select("*")
    .eq("brand_id", id)
    .eq("status", "pending");
  const owner = b.created_by
    ? (await db.auth.admin.getUserById(b.created_by)).data
    : { user: null };
  const { data: claims } = await db
    .from("brand_claim_requests")
    .select("id,email,created_at")
    .eq("brand_id", id)
    .eq("status", "pending");
  const logo = b.logo_path
    ? (await db.storage.from("brand-logos").createSignedUrl(b.logo_path, 300))
        .data?.signedUrl
    : null;
  return (
    <>
      <h1>{b.name} · Review</h1>
      {claims?.map((c) => (
        <section className="panel" key={c.id}>
          <h2>Klaim pengelolaan</h2>
          <p>{c.email}</p>
          <ClaimReview id={c.id} />
        </section>
      ))}
      <div className="panel">
        <p>Email akun: {owner.user?.email || "Tamu — belum diklaim"}</p>
        <p>Email kontak: {p?.contact_email || "Sama dengan akun"}</p>
        <p>Instagram: {p?.instagram || "—"}</p>
        <p>LinkedIn: {p?.linkedin || "—"}</p>
        {logo && (
          <p>
            <a href={logo} target="_blank" rel="noopener noreferrer">
              Lihat logo yang diajukan ↗
            </a>
          </p>
        )}
        <p>Domain: {b.normalized_domain}</p>
        <p>Alasan penolakan: {p?.rejection_reason || "—"}</p>
      </div>
      {revisions?.map((r) => (
        <article className="panel" key={r.id}>
          <h2>Perubahan menunggu review</h2>
          <p>{r.tagline}</p>
          <p>{r.description}</p>
          <RevisionForm revision={r.id} />
        </article>
      ))}
      <h2 className="section">Audit history</h2>
      {audit?.map((a) => (
        <article className="panel" key={a.id}>
          <strong>{a.action}</strong>
          <p>{a.reason}</p>
          <small>
            {a.created_at} · admin {a.admin_user_id || "system"}
          </small>
        </article>
      ))}
    </>
  );
}
