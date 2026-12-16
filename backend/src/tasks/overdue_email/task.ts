import { DB_PATH } from "@/config";
import { initializeAppDataSource } from "@/db";
import { logError, logInfo, logUncaughtExceptions } from "@/helpers/logging";
import {
  getBlockedOrders,
  getOverdueInvoices,
  getOverdueOffers,
  getOverdueOverdueNotices,
} from "@/tasks/overdue_email/data";
import { sendNotificationEmail } from "@/tasks/overdue_email/email";

logUncaughtExceptions();

/**
 * Get a reminder about about:
 * - blocked orders
 * - overdue offers
 * - overdue invoices
 * - overdue "overdue notices"
 */
async function overdueEmailTask() {
  logInfo("Starting overdue email task");

  const dataSource = await initializeAppDataSource(DB_PATH);

  const data = await Promise.all([
    getBlockedOrders(dataSource),
    getOverdueOffers(dataSource),
    getOverdueInvoices(dataSource),
    getOverdueOverdueNotices(dataSource),
  ]);

  if (data.every((items) => items.length === 0)) {
    logInfo("Nothing to remind of, no e-mail sent");
    return;
  }

  await sendNotificationEmail({
    blockedOrders: data[0],
    overdueOffers: data[1],
    overdueInvoices: data[2],
    overdueOverdueNotices: data[3],
  });
}

overdueEmailTask()
  .then(() => {
    logInfo("overdue email task finished");
  })
  .catch((err) => {
    logError("Error in overdue email task", err);
    process.exitCode = 1;
  });
