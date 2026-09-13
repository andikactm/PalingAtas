"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Category, Brand } from "@/lib/types";
import { currency, DISCLOSURE } from "@/lib/config";
type Estimate = {
  amount: number;
  overall: number;
  category: number;
  total: number;
};
export type BidTarget = {
  label: string;
  amount: number;
  rank: number;
  scope: "overall" | "category";
};
export function SubmissionForm({
  categories,
  brand,
  targets = [],
  initialAmount = 10000,
  initialTarget = null,
}: {
  categories: Category[];
  brand?: Pick<
    Brand,
    "id" | "name" | "tagline" | "slug" | "category_id" | "logo_path"
  >;
  targets?: BidTarget[];
  initialAmount?: number;
  initialTarget?: BidTarget | null;
}) {
  const [name, setName] = useState(brand?.name || ""),
    [tagline, setTagline] = useState(brand?.tagline || ""),
    [category, setCategory] = useState(brand?.category_id || ""),
    [amount, setAmount] = useState(initialTarget?.amount || initialAmount);
  const [choices, setChoices] = useState<Estimate[]>([]),
    [estimateError, setEstimateError] = useState(""),
    [logo, setLogo] = useState("");
  const [message, setMessage] = useState(""),
    [duplicate, setDuplicate] = useState(""),
    [existingName, setExistingName] = useState(""),
    [resume, setResume] = useState<{
      url: string;
      name: string;
      amount: number;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [target, setTarget] = useState<BidTarget | null>(initialTarget);
  const requestKey = useRef("");
  useEffect(() => {
    let active = true;
    fetch("/api/guest/session", { method: "POST" })
      .then(async (r) => {
        if (active) {
          setReady(r.ok);
          if (!r.ok) setMessage((await r.json()).error);
        }
      })
      .catch(() => {
        if (active) setMessage("Checkout belum terhubung. Muat ulang halaman.");
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(
    () => () => {
      if (logo) URL.revokeObjectURL(logo);
    },
    [logo],
  );
  useEffect(() => {
    if (!category || amount < 10000 || amount > 1000000000) return;
    const controller = new AbortController();
    let active = true;
    const load = async () => {
      if (document.hidden) return;
      try {
        const params = new URLSearchParams({
          category,
          amount: String(amount),
          ...(brand ? { brand: brand.id } : {}),
        });
        const r = await fetch(`/api/placement?${params}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const data = await r.json();
        if (active) {
          setChoices(r.ok ? data.choices : []);
          setEstimateError(
            r.ok
              ? ""
              : "Estimasi belum tersedia. Posisi akhir mengikuti pembayaran berhasil.",
          );
        }
      } catch {
        if (active)
          setEstimateError("Estimasi belum tersedia. Coba lagi sebentar.");
      }
    };
    const timer = setTimeout(load, 300),
      refresh = setInterval(load, 30000);
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
      clearInterval(refresh);
    };
  }, [category, amount, brand]);
  const estimate = choices.find((c) => c.amount === amount),
    categoryName =
      categories.find((c) => c.id === category)?.name || "Pilih kategori";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setDuplicate("");
    setResume(null);
    requestKey.current ||= crypto.randomUUID();
    const form = new FormData(event.currentTarget);
    form.set("request_key", requestKey.current);
    try {
      const response = await fetch(
        brand ? "/api/payments" : "/api/submissions",
        {
          method: "POST",
          ...(brand
            ? {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  brand_id: brand.id,
                  amount,
                  contact_email: form.get("contact_email"),
                  request_key: requestKey.current,
                  company_fax: form.get("company_fax"),
                  ...(target ? { scope: target.scope, rank: target.rank } : {}),
                }),
              }
            : { body: form }),
        },
      );
      const data = await response.json();
      if (data.code === "PENDING_PAYMENT_EXISTS") {
        setMessage(data.message);
        setResume({
          url: data.url,
          name: data.brand_name,
          amount: data.amount,
        });
      } else if (data.code === "TARGET_CHANGED") {
        setAmount(data.amount);
        setTarget((t) => (t ? { ...t, amount: data.amount } : null));
        setMessage(
          `${data.error} Jumlah terbaru ${currency(data.amount)}. Klik bayar lagi untuk mengonfirmasi.`,
        );
      } else if (!response.ok) {
        setMessage(data.error || "Checkout belum berhasil.");
        setDuplicate(data.slug || "");
        setExistingName(data.brand_name || "");
      } else {
        sessionStorage.setItem("pa_last_payment", data.url);
        window.location.assign(data.url);
      }
    } catch {
      setMessage(
        "Koneksi terputus. Klik lagi untuk melanjutkan order yang sama.",
      );
    } finally {
      setBusy(false);
    }
  }
  function choose(value: number) {
    setTarget(null);
    setAmount(value);
  }
  return (
    <div className="placement-grid">
      <form onSubmit={submit} className="panel form-grid placement-form">
        {!brand && (
          <>
            <label className="field">
              Nama brand
              <input
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                maxLength={60}
                required
              />
            </label>
            <label className="field">
              Website
              <input
                name="website"
                type="url"
                placeholder="https://brandmu.id"
                maxLength={500}
                required
              />
            </label>
            <label className="field full">
              Tagline
              <input
                name="tagline"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                minLength={5}
                maxLength={120}
                required
              />
            </label>
            <label className="field full">
              Deskripsi singkat
              <textarea
                name="description"
                rows={4}
                minLength={10}
                maxLength={1200}
                required
              />
            </label>
            <label className="field">
              Kategori utama
              <select
                name="category_id"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setChoices([]);
                }}
                required
              >
                <option value="" disabled>
                  Pilih satu kategori
                </option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <small>Satu pembayaran masuk ke Overall dan kategori.</small>
            </label>
            <label className="field">
              Logo brand
              <input
                type="file"
                name="logo"
                accept="image/png,image/jpeg,image/webp"
                required
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && f.size > 2000000) {
                    e.target.setCustomValidity("Logo maksimal 2 MB.");
                  } else e.target.setCustomValidity("");
                  setLogo(f && f.size <= 2000000 ? URL.createObjectURL(f) : "");
                }}
              />
              <small>PNG/JPEG/WebP, maks. 2 MB. Minimal 32 × 32 px.</small>
            </label>
          </>
        )}
        <label className="field full">
          Email kontak
          <input name="contact_email" type="email" maxLength={254} required />
          <small>
            Untuk bukti pembayaran dan komunikasi. Gmail, Outlook, dan Yahoo
            boleh. Tanpa OTP sebelum pembayaran.
          </small>
        </label>
        {!brand && (
          <>
            <label className="field">
              Instagram (opsional)
              <input name="instagram" type="url" maxLength={500} />
            </label>
            <label className="field">
              LinkedIn (opsional)
              <input name="linkedin" type="url" maxLength={500} />
            </label>
          </>
        )}
        <label className="bot-trap" aria-hidden="true">
          Company fax
          <input name="company_fax" tabIndex={-1} autoComplete="off" />
        </label>
        <div className="full">
          <p className="eyebrow">PILIH LANGKAHMU</p>
          <h2>{brand ? "Lanjut mendaki." : "Mulai dari Rp10.000."}</h2>
          {targets.length > 0 && (
            <div className="bid-targets">
              {targets.map((t) => (
                <button
                  type="button"
                  key={`${t.scope}-${t.rank}`}
                  className={target === t ? "active" : ""}
                  onClick={() => {
                    setTarget(t);
                    setAmount(t.amount);
                  }}
                >
                  {t.label}
                  <strong>Tambah {currency(t.amount)}</strong>
                </button>
              ))}
            </div>
          )}
          <div className="bid-amounts">
            {[10000, 25000, 50000, 100000].map((n) => {
              const e = choices.find((c) => c.amount === n);
              return (
                <button
                  type="button"
                  key={n}
                  aria-pressed={amount === n && !target}
                  className={amount === n && !target ? "active" : ""}
                  onClick={() => choose(n)}
                >
                  <strong>{currency(n)}</strong>
                  <small>
                    {e
                      ? `Estimasi #${e.overall} Overall`
                      : "Pilih kategori untuk estimasi"}
                  </small>
                  {e && (
                    <small>
                      #{e.category} {categoryName}
                    </small>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <label className="field full">
          Promotional Spend / Bid Amount (rupiah)
          <input
            name="amount"
            type="number"
            min={10000}
            max={1000000000}
            step={1}
            value={amount || ""}
            onChange={(e) => choose(Number(e.target.value))}
            required
          />
        </label>
        <label className="full">
          <input type="checkbox" required /> Saya menyetujui aturan listing dan
          memahami bahwa pembayaran tidak memberikan hak kepemilikan brand.
        </label>
        <p className="muted full">
          {DISCLOSURE} Posisi merupakan estimasi, bukan reservasi.
        </p>
        {message && (
          <div className="message full" role="alert">
            {message}
            {resume && (
              <p>
                <strong>{resume.name}</strong> · {currency(resume.amount)}
                <br />
                <Link className="button" href={resume.url}>
                  LANJUTKAN PEMBAYARAN
                </Link>
              </p>
            )}
            {duplicate && (
              <p>
                <Link href={`/brand/${duplicate}`}>
                  {existingName || "Lihat brand yang sudah ada"}
                </Link>
                <br />
                <Link href={`/brand/${duplicate}/bid`}>
                  LANJUT MENDAKI ↑
                </Link> · <Link href="/claim">Kelola / Klaim Brand</Link>
              </p>
            )}
          </div>
        )}
        <button className="button full" disabled={busy || !ready}>
          {busy ? "Menyiapkan pembayaran…" : "BAYAR & MULAI MENDAKI"}
        </button>
      </form>
      <aside
        className="placement-preview panel"
        aria-label="Preview penempatan brand"
        aria-live="polite"
      >
        <p className="eyebrow">PREVIEW PENDAKIAN</p>
        <div className="preview-rank">
          {estimate ? `#${estimate.category}` : "#—"}
          <small>{categoryName}</small>
        </div>
        {logo ||
        brand?.logo_path /* Local object URL is only used for an unsubmitted preview. */ ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="brand-logo"
            src={
              logo || `/api/logo?path=${encodeURIComponent(brand!.logo_path!)}`
            }
            alt="Preview logo brand"
            width={64}
            height={64}
          />
        ) : (
          <span className="preview-placeholder">↑</span>
        )}
        <h2>{name || "BRAND KAMU"}</h2>
        <p>{tagline || "Langkah kecil menuju posisi baru."}</p>
        <strong className="preview-amount">{currency(amount || 0)}</strong>
        {estimate && (
          <p>
            Estimasi #{estimate.overall} Overall · #{estimate.category}{" "}
            {categoryName}
          </p>
        )}
        <p className="preview-outcome">
          {estimate?.overall === 1
            ? "👑 Kamu diperkirakan mencapai Summit!"
            : estimate?.category === 1
              ? "🏔 Kamu bisa mencapai puncak kategori!"
              : estimate
                ? `Kamu diperkirakan mencapai #${estimate.category} di ${categoryName}.`
                : "Pilih kategori dan bid untuk melihat perkiraan posisi."}
        </p>
        {estimateError && <small>{estimateError}</small>}
        <small>
          Posisi akhir mengikuti data saat pembayaran terverifikasi.
        </small>
      </aside>
    </div>
  );
}
