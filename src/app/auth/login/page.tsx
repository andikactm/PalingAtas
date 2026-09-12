import { AuthForm } from "@/components/auth-form";
export const metadata = {
  title: "Masuk",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <div className="container page narrow">
      <p className="eyebrow">SELAMAT DATANG DI BASECAMP</p>
      <h1>Langkah pertama ke atas.</h1>
      <p>Masuk dengan kode email. Tanpa password.</p>
      <AuthForm />
    </div>
  );
}
