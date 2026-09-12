"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
export function ClaimForm() {
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const token = new URLSearchParams(location.hash.slice(1)).get("token");
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      sessionStorage.setItem("pa_claim", token);
      history.replaceState(null, "", "/claim");
    }
  }, []);
  return (
    <div className="panel">
      <Link href="/auth/login" className="text-link">
        Masuk untuk pengelolaan opsional ↗
      </Link>
      <p>Setelah masuk, kembali ke halaman ini untuk mengajukan klaim.</p>
      <button
        className="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const token = sessionStorage.getItem("pa_claim");
            if (!token) {
              setMessage(
                "Buka link klaim dari email pembayaran terlebih dahulu.",
              );
              return;
            }
            const r = await fetch("/api/claims", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token }),
            });
            const data = await r.json();
            setMessage(
              data.error ||
                "Klaim diterima untuk verifikasi admin. Pembayaran tidak otomatis memberikan hak mengedit.",
            );
            if (r.ok) sessionStorage.removeItem("pa_claim");
          } catch {
            setMessage("Klaim belum terkirim. Coba lagi.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Ajukan klaim pengelolaan
      </button>
      <p role="status">{message}</p>
    </div>
  );
}
