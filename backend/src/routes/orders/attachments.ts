import fs from "node:fs/promises";

import express from "express";
import formidable from "formidable";

import { checkPermissionMiddleware } from "@/authorization";
import { DROPBOX_PATH_PREFIX } from "@/config";
import { DropboxFile, ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import { ApiError } from "@/helpers/apiErrors";
import { parsePayload, validateParam } from "@/helpers/validateRequest";
import { pathSegment } from "@/schemas/documents";
import { deleteFile, getFileDownloadLink, getFilesInFolder, uploadFile } from "@/services/dropbox";

function getFolder(orderId: string) {
  return `${DROPBOX_PATH_PREFIX}/attachments/${orderId}`;
}

/**
 * Deletes the files of a deleted order.
 * The next new order gets the same ID if the deleted one was the latest, and must not show them.
 */
export async function deleteAttachments(orderId: string) {
  const files = await getFilesInFolder(getFolder(orderId));
  // there is no folder before the first upload
  if (files.length > 0) await deleteFile(getFolder(orderId));
}

export const attachmentsRouter = express.Router({ mergeParams: true });
// The order ID (checked in the orders router) and the file name end up in Dropbox paths.
attachmentsRouter.param("fileName", validateParam(pathSegment));

attachmentsRouter.get(
  "/",
  [checkPermissionMiddleware(UserPermissions.ATTACHMENTS_VIEW)],
  async (req: express.Request, res: express.Response) => {
    const folder = getFolder((req.params as Record<string, string>).orderId);
    const files = await getFilesInFolder(folder);

    const getLinkPromises = await Promise.all(
      files.map((fileName) => getFileDownloadLink(`${folder}/${fileName}`)),
    );

    res.send(
      getLinkPromises.map((link, index) => {
        return { name: files[index], link };
      }),
    );
  },
);

attachmentsRouter.post(
  "/",
  [checkPermissionMiddleware(UserPermissions.ATTACHMENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const form = formidable({ maxFiles: 1 });

    const [, files] = await form.parse(req);
    if (files.file == null) {
      throw new ApiError(
        ErrorCode.INTERNAL,
        400,
        `No file in the field 'file', only in: ${Object.keys(files).join(", ") || "-"}`,
      );
    }
    const file = files.file[0];

    const fileName = parsePayload(pathSegment, file.originalFilename, "file.name");
    if (fileName.error) {
      await fs.unlink(file.filepath);
      throw fileName.error;
    }

    const path = `${getFolder((req.params as Record<string, string>).orderId)}/${fileName.data}`;
    try {
      await uploadFile(path, file.filepath);
    } finally {
      await fs.unlink(file.filepath);
    }

    res.send({
      name: fileName.data,
      link: await getFileDownloadLink(path),
    } as DropboxFile);
  },
);

attachmentsRouter.delete(
  "/:fileName",
  [checkPermissionMiddleware(UserPermissions.ATTACHMENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    const { orderId, fileName } = req.params as Record<string, string>;
    await deleteFile(`${getFolder(orderId)}/${fileName}`);
    res.sendStatus(200);
  },
);
