"use server";
import { sessionClient, configured } from "@/lib/supabase";
import { redirect } from "next/navigation";
import { z } from "zod";
import { appUrl } from "@/lib/config";
export async function requestOtp(_: unknown, form: FormData) {
  if (!configured())
    return {
      error:
        "Supabase belum terhubung. Konfigurasi environment untuk mengaktifkan login.",
    };
  const parsed = z.email().safeParse(form.get("email"));
  if (!parsed.success) return { error: "Masukkan email yang valid." };
  const db = await sessionClient();
  const { error } = await db.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: `${appUrl()}/auth/callback` },
  });
  return error
    ? {
        error:
          "Kode belum dapat dikirim. Tunggu sebentar sebelum mencoba lagi.",
      }
    : { sent: true, email: parsed.data };
}
export async function verifyOtp(_: unknown, form: FormData) {
  if (!configured()) return { error: "Supabase belum terhubung." };
  const email = z.email().safeParse(form.get("email")),
    token = z
      .string()
      .regex(/^\d{6,8}$/)
      .safeParse(form.get("token"));
  if (!email.success || !token.success)
    return { error: "Email atau kode tidak valid." };
  const db = await sessionClient();
  const { error } = await db.auth.verifyOtp({
    email: email.data,
    token: token.data,
    type: "email",
  });
  if (error) return { error: "Kode tidak valid atau kedaluwarsa." };
  redirect("/dashboard");
}
export async function signOut() {
  const db = await sessionClient();
  await db.auth.signOut();
  redirect("/");
}
