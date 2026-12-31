import { OverdueNoticeDocument } from "@/db/entities/documents";
import { OverdueNotice } from "@/db/entities/overdue_notice";
import {
  createOverdueNotice,
  createOverdueNoticeDocument,
  updateOverdueNotice,
} from "@/mutations/overdueNotices";
import { createSubOrderRouter } from "@/routes/orders/subOrderRouter";
import { overdueNoticeCreatePayload, overdueNoticeUpdatePayload } from "@/schemas/orders";

export const overdueNoticesRouter = createSubOrderRouter({
  entity: OverdueNotice,
  documentEntity: OverdueNoticeDocument,
  documentForeignKey: "overdue_notice_id",
  createSchema: overdueNoticeCreatePayload,
  updateSchema: overdueNoticeUpdatePayload,
  create: createOverdueNotice,
  update: updateOverdueNotice,
  createDocument: createOverdueNoticeDocument,
});
