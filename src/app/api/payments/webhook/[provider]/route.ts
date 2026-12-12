import { paymentWebhook } from "@/modules/payments";

export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  return paymentWebhook(request, (await params).provider);
}
