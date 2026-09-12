import { activity } from "@/lib/data";
import { ActivityFeed } from "@/components/ui";
import { LiveRefresh } from "@/components/refresh";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Recent Moves",
  alternates: { canonical: "/activity" },
};
export default async function Page() {
  return (
    <div className="container page narrow">
      <LiveRefresh />
      <p className="eyebrow">RECENT MOVES</p>
      <h1>Jejak para pendaki.</h1>
      <p>Aktivitas promotional spend dari pembayaran yang berhasil.</p>
      <ActivityFeed items={await activity()} />
    </div>
  );
}
