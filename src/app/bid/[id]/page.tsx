import { service } from "@/lib/supabase";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { data } = await service()
    .from("brands")
    .select("slug")
    .eq("id", id)
    .eq("status", "active")
    .maybeSingle();
  if (!data) notFound();
  const query = await searchParams;
  const forwarded = new URLSearchParams();
  for (const key of ["amount", "rank", "scope"])
    if (query[key]) forwarded.set(key, query[key]);
  redirect(`/brand/${data.slug}/bid?${forwarded}`);
}
