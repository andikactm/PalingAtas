export default function Loading() {
  return (
    <div className="container page" aria-busy="true">
      <div className="skeleton" style={{ height: 60, width: "70%" }} />
      <p>Menyiapkan jalur pendakian…</p>
      <div className="skeleton" style={{ height: 650 }} />
    </div>
  );
}
