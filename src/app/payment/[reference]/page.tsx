import { notFound } from "next/navigation";
import { publicPayment } from "@/lib/payments/public-status";
import { PaymentResult } from "@/components/payment-result";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Status Pembayaran",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function Page({
  params,
}: {
  params: Promise<{ reference: string }>;
}) {
  const data = await publicPayment((await params).reference);
  if (!data) notFound();
  return (
    <div className="container page narrow">
      <PaymentResult initial={data} />
    </div>
  );
}
