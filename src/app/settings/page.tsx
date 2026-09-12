import { requireUser, sessionClient } from "@/lib/supabase";
import { revalidatePath } from "next/cache";
export const metadata = {
  title: "Pengaturan",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function Page() {
  const user = await requireUser();
  const db = await sessionClient();
  const { data } = await db
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .single();
  async function save(form: FormData) {
    "use server";
    const user = await requireUser(),
      name = String(form.get("display_name") || "")
        .trim()
        .slice(0, 80);
    const db = await sessionClient();
    const { error } = await db
      .from("profiles")
      .update({ display_name: name })
      .eq("id", user.id);
    if (error) throw new Error("Pengaturan belum dapat disimpan.");
    revalidatePath("/settings");
  }
  return (
    <div className="container page narrow">
      <h1>Pengaturan akun.</h1>
      <p>{user.email}</p>
      <form action={save} className="panel form-stack">
        <label className="field">
          Nama tampilan
          <input
            name="display_name"
            maxLength={80}
            defaultValue={data?.display_name}
          />
        </label>
        <button className="button">Simpan</button>
      </form>
    </div>
  );
}
