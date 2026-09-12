"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="container page empty">
      <h1>Jalur sedang berkabut.</h1>
      <p>Data belum bisa dimuat. Silakan coba lagi sebentar.</p>
      <button className="button" onClick={reset}>
        Coba lagi
      </button>
    </div>
  );
}
