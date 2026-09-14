"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { currency } from "@/lib/config";
import type { PublicPayment } from "@/lib/payments/public-status";
import { ShareAchievement } from "./share";
export function PaymentResult({ initial }: { initial: PublicPayment }) {
  const [data, setData] = useState(initial),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const retryKey = useRef<string>("");
  const pending = ["created", "pending"].includes(data.status),
    paid = data.status === "paid";
  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    const controller = new AbortController();
    const tick = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/payment/${data.reference}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (r.ok && !stopped) setData(await r.json());
      } catch {
        /* Retry on the next visible tick. */
      }
    };
    const timer = setInterval(tick, 5000);
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [pending, data.reference]);
  async function action(kind: "mock" | "status" | "retry") {
    setBusy(true);
    setMessage("");
    try {
      if (kind === "retry") {
        const session = await fetch("/api/guest/session", { method: "POST" });
        if (!session.ok) throw new Error("CHECKOUT_UNAVAILABLE");
      }
      retryKey.current ||= crypto.randomUUID();
      const r = await fetch(
        kind === "retry"
          ? `/api/payment/${data.reference}/retry`
          : `/api/payments/${kind}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            kind === "retry"
              ? { request_key: retryKey.current }
              : { reference: data.reference },
          ),
        },
      );
      const result = await r.json();
      if (!r.ok || result.error) {
        setMessage(result.error || "Status belum tersedia.");
        return;
      }
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      const update = await fetch(`/api/payment/${data.reference}`, {
        cache: "no-store",
      });
      if (update.ok) setData(await update.json());
    } catch {
      setMessage("Koneksi terputus. Status akan diperiksa kembali.");
    } finally {
      setBusy(false);
    }
  }
  const b = data.brand;
  return (
    <section className="panel payment-result" aria-live="polite">
      <p className="eyebrow">
        {paid ? "PEMBAYARAN BERHASIL" : "STATUS PEMBAYARAN"}
      </p>
      <h1>
        {paid
          ? `🚀 ${b.name} naik!`
          : data.status === "expired"
            ? "Pembayaran kedaluwarsa."
            : pending
              ? "Menunggu konfirmasi pembayaran…"
              : "Pembayaran belum berhasil."}
      </h1>
      {paid && b.status === "active" ? (
        <>
          <p>
            {b.rank === 1
              ? "👑 KAMU MENCAPAI SUMMIT PALINGATAS"
              : b.category_rank === 1
                ? `🥇 KAMU MENCAPAI PUNCAK ${b.category_name.toUpperCase()}`
                : "Brand kamu sudah masuk leaderboard."}
          </p>
          <div className="stats-grid">
            <div className="stat">
              <span>Overall</span>
              <strong>#{b.rank}</strong>
            </div>
            <div className="stat">
              <span>{b.category_name}</span>
              <strong>#{b.category_rank}</strong>
            </div>
            <div className="stat">
              <span>Total promotional spend</span>
              <strong>{currency(b.total_spend)}</strong>
            </div>
          </div>
          <div className="hero-actions">
            <Link
              className="button"
              href={`/?q=${encodeURIComponent(b.name)}&climbed=${b.id}#mountain`}
            >
              LIHAT POSISI ↑
            </Link>
            <ShareAchievement name={b.name} slug={b.slug} />
            <Link
              className="button button-outline"
              href={`/brand/${b.slug}/bid`}
            >
              LANJUT MENDAKI
            </Link>
          </div>
        </>
      ) : paid ? (
        <p>
          Pembayaran tercatat. Listing sedang dinonaktifkan oleh pengelola;
          riwayat pembayaran tetap tersimpan.
        </p>
      ) : (
        <>
          <p>
            {b.name} · {currency(data.amount)}
          </p>
          <p>
            {pending && data.can_retry
              ? "Checkout sebelumnya belum berhasil disiapkan. Klik Coba Lagi untuk melanjutkan pada brand yang sama."
              : pending
                ? "Pembayaran sedang diverifikasi oleh server. Halaman ini diperbarui otomatis; kamu tidak perlu membayar ulang."
                : "Spend belum ditambahkan ke leaderboard."}
          </p>
        </>
      )}
      {pending && data.can_manage_payment && (
        <div className="hero-actions">
          {!data.mock && data.checkout_url && (
            <a className="button" href={data.checkout_url}>
              Lanjutkan pembayaran
            </a>
          )}
          <button
            className="button button-outline"
            disabled={busy}
            onClick={() => action(data.mock ? "mock" : "status")}
          >
            {busy
              ? "Memeriksa…"
              : data.mock
                ? "DEV: Simulasikan pembayaran berhasil"
                : "Periksa status pembayaran"}
          </button>
        </div>
      )}
      {data.can_retry && (
        <button
          className="button"
          disabled={busy}
          onClick={() => action("retry")}
        >
          Coba Lagi
        </button>
      )}
      {paid && (
        <p className="muted">
          Kepemilikan terpisah dari pembayaran.{" "}
          <Link href="/claim">Kelola / Klaim Brand</Link> bersifat opsional.
        </p>
      )}
      {message && (
        <p role="alert" className="message">
          {message}
        </p>
      )}
    </section>
  );
}
