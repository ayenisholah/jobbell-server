import { DeliveryStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { safeError } from "@/lib/errors";
import { buildDigestChunks, sendTelegramMessage, telegramErrorStatus } from "@/lib/telegram";

export async function deliverPendingDigest(limit = 100) {
  const owner = await db.botState.findUnique({ where: { id: "owner" } });
  if (!owner?.telegramChatId || owner.paused) return 0;

  const deliveries = await db.notificationDelivery.findMany({
    where: {
      status: DeliveryStatus.PENDING,
      nextAttemptAt: { lte: new Date() },
    },
    include: {
      job: { include: { company: true, sources: { include: { source: true } } } },
    },
    orderBy: { nextAttemptAt: "asc" },
    take: limit,
  });
  if (!deliveries.length) return 0;

  const chunks = buildDigestChunks(deliveries.map((delivery) => delivery.job));
  for (const chunk of chunks) {
    const chunkDeliveries = deliveries.filter((delivery) => chunk.jobIds.includes(delivery.jobId));
    const ids = chunkDeliveries.map(({ id }) => id);
    try {
      await sendTelegramMessage(owner.telegramChatId, chunk.text);
      await db.notificationDelivery.updateMany({
        where: { id: { in: ids } },
        data: {
          status: DeliveryStatus.SENT,
          sentAt: new Date(),
          attempts: { increment: 1 },
          lastError: null,
        },
      });
      await db.botState.update({ where: { id: "owner" }, data: { lastError: null } });
    } catch (error) {
      const errorMessage = safeError(error).slice(0, 500);
      const permanent = [400, 403].includes(telegramErrorStatus(error) ?? 0);
      if (permanent) {
        await db.botState.update({
          where: { id: "owner" },
          data: { paused: true, lastError: errorMessage },
        });
      }
      for (const delivery of chunkDeliveries) {
        const attempts = delivery.attempts + 1;
        await db.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: permanent || attempts >= 5 ? DeliveryStatus.FAILED : DeliveryStatus.PENDING,
            attempts,
            lastError: errorMessage,
            nextAttemptAt: new Date(Date.now() + Math.min(3_600_000, 30_000 * 2 ** attempts)),
          },
        });
      }
    }
  }
  return deliveries.length;
}
