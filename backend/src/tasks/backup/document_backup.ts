import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DataSource, MoreThanOrEqual } from "typeorm";

import { DROPBOX_PATH_PREFIX } from "@/config";
import {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/db/entities/documents";
import { neverFunction } from "@/global/helpers";
import { DocumentKind } from "@/global/types/appTypes";
import { AnyDocument } from "@/global/types/backendTypes";
import { getBusinessDate } from "@/helpers/dates";
import { logInfo, logWarn } from "@/helpers/logging";
import { renderSinglePDF } from "@/pdf/documentPDF";
import { getFilesInFolder, renameFile, uploadFile } from "@/services/dropbox";

function getDocumentDate(document: AnyDocument): string {
  switch (document.kind) {
    case DocumentKind.invoice:
      return document.document.invoice_date;
    case DocumentKind.offer:
      return document.document.offer_date;
    case DocumentKind.overdueNotice:
      return document.document.notice_date;
    case DocumentKind.creditNote:
      return document.document.credit_date;
    default:
      return neverFunction(document);
  }
}

function formatDateForPath(dateString: string): { year: string; month: string } {
  const [year, month] = dateString.split("-");
  return { year, month };
}

export async function backupDocuments(dataSource: DataSource) {
  let documentBackupLastTime = "1970-01-01";

  const metaFiles = await getFilesInFolder(`${DROPBOX_PATH_PREFIX}/backup/documents/meta/`);
  if (metaFiles.length === 0) {
    logWarn("No previous document backup start date found");
  } else {
    documentBackupLastTime = metaFiles[0];
  }

  const sinceTimestamp = new Date(documentBackupLastTime).getTime() / 1000;

  const allDocuments = (
    (await Promise.all([
      dataSource.manager
        .find(InvoiceDocument, {
          where: { created_at: MoreThanOrEqual(sinceTimestamp) },
          relations: { items: true },
        })
        .then((result) =>
          result.map((item) => {
            return { kind: DocumentKind.invoice, document: item };
          }),
        ),
      dataSource.manager
        .find(OfferDocument, {
          where: { created_at: MoreThanOrEqual(sinceTimestamp) },
          relations: { items: true },
        })
        .then((result) =>
          result.map((item) => {
            return { kind: DocumentKind.offer, document: item };
          }),
        ),
      dataSource.manager
        .find(OverdueNoticeDocument, {
          where: { created_at: MoreThanOrEqual(sinceTimestamp) },
          relations: { invoice_documents: { items: true } },
        })
        .then((result) =>
          result.map((item) => {
            return { kind: DocumentKind.overdueNotice, document: item };
          }),
        ),
      dataSource.manager
        .find(CreditNoteDocument, {
          where: { created_at: MoreThanOrEqual(sinceTimestamp) },
          relations: { items: true },
        })
        .then((result) =>
          result.map((item) => {
            return { kind: DocumentKind.creditNote, document: item };
          }),
        ),
    ])) as AnyDocument[][]
  ).flatMap((item) => item);

  logInfo(`Found ${allDocuments.length} to back up since ${documentBackupLastTime}`);

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const newCheckpoint = getBusinessDate(yesterday);

  const temporaryFolder = await fs.mkdtemp(join(tmpdir(), "backup-"));
  try {
    const temporaryPdfPath = temporaryFolder + "/temp.pdf";
    for (const document of allDocuments) {
      const documentDate = getDocumentDate(document);
      const { year, month } = formatDateForPath(documentDate);

      const pdfBuffer = await renderSinglePDF(document);
      await fs.writeFile(temporaryPdfPath, pdfBuffer);
      await uploadFile(
        `${DROPBOX_PATH_PREFIX}/backup/documents/${year}/${month}/${document.document.id}.pdf`,
        temporaryPdfPath,
        { overwrite: true },
      );
      logInfo(`Uploaded ${document.document.id} (date: ${documentDate})`);
    }
    logInfo(`All documents are backed up`);

    if (metaFiles.length === 0) {
      const tempFilePath = temporaryFolder + "/empty";
      await fs.writeFile(tempFilePath, "");
      await uploadFile(
        `${DROPBOX_PATH_PREFIX}/backup/documents/meta/${newCheckpoint}`,
        tempFilePath,
      );
    } else if (documentBackupLastTime !== newCheckpoint) {
      await renameFile(
        `${DROPBOX_PATH_PREFIX}/backup/documents/meta/${documentBackupLastTime}`,
        `${DROPBOX_PATH_PREFIX}/backup/documents/meta/${newCheckpoint}`,
      );
    }

    logInfo(`Stored new meta information`);
  } finally {
    await fs.rm(temporaryFolder, { recursive: true, force: true });
  }

  logInfo("Finished document backup");
}
