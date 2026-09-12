"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { currency, CONFIG } from "@/lib/config";
export function PaymentButton({
  brandId,
  amount,
  rank,
  scope,
  label = "Mulai mendaki ↑",
}: {
  brandId: string;
  amount: number;
  rank?: number;
  scope?: "overall" | "category";
  label?: string;
}) {
  return (
    <a
      className="button"
      href={`/bid/${brandId}?amount=${amount}${rank ? `&rank=${rank}&scope=${scope}` : ""}`}
    >
      {label}
    </a>
  );
}

export function CustomSpend({ brandId }: { brandId: string }) {
  const [amount, setAmount] = useState<number>(CONFIG.MIN_TOP_UP);
  return (
    <div className="panel">
      <h3>Atur langkahmu sendiri.</h3>
      <p>Top-up mulai Rp10.000. Setiap pembayaran berhasil terakumulasi.</p>
      <div className="spend-select">
        {[10000, 25000, 50000, 100000].map((n) => (
          <button
            type="button"
            key={n}
            className={n === amount ? "active" : ""}
            onClick={() => setAmount(n)}
          >
            +{currency(n)}
          </button>
        ))}
      </div>
      <label className="field">
        Jumlah top-up (rupiah)
        <input
          type="number"
          min={CONFIG.MIN_TOP_UP}
          max={CONFIG.MAX_PAYMENT}
          step="1"
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
        />
      </label>
      <div style={{ marginTop: 18 }}>
        <PaymentButton
          brandId={brandId}
          amount={amount}
          label={`Tambah ${currency(amount)} ↑`}
        />
      </div>
    </div>
  );
}
export function PaymentStatusButton({
  order,
  mock = false,
}: {
  order: string;
  mock?: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState(""),
    [pending, setPending] = useState(false);
  return (
    <>
      <button
        className="button button-outline"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          try {
            const r = await fetch(
              mock ? "/api/payments/mock" : "/api/payments/status",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ order }),
              },
            );
            const data = await r.json();
            if (!r.ok) setMessage(data.error || "Status belum bisa diperiksa.");
            else {
              setMessage(
                mock
                  ? "Pembayaran mock berhasil diproses."
                  : "Status terbaru sudah diperiksa.",
              );
              router.refresh();
            }
          } catch {
            setMessage("Koneksi terputus. Coba periksa lagi.");
          } finally {
            setPending(false);
          }
        }}
      >
        {pending
          ? "Memeriksa…"
          : mock
            ? "DEV: Simulasikan pembayaran berhasil"
            : "Periksa status pembayaran"}
      </button>
      {message && (
        <p role="status" className="message">
          {message}
        </p>
      )}
    </>
  );
}
