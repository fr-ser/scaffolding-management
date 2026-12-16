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

export const attachmentsRouter = express.Router({ mergeParams: true });
// The order ID (checked in the orders router) and the file name end up in Dropbox paths.
attachmentsRouter.param("fileName", validateParam(pathSegment));

attachmentsRouter.get("/", async (req: express.Request, res: express.Response) => {
  const files = await getFilesInFolder(`${DROPBOX_PATH_PREFIX}/attachments/${req.params.orderId}/`);

  const getLinkPromises = await Promise.all(
    files.map((fileName) =>
      getFileDownloadLink(`${DROPBOX_PATH_PREFIX}/attachments/${req.params.orderId}/${fileName}`),
    ),
  );

  res.send(
    getLinkPromises.map((link, index) => {
      return { name: files[index], link };
    }),
  );
});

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

    try {
      await uploadFile(
        `${DROPBOX_PATH_PREFIX}/attachments/${req.params.orderId}/${fileName.data}`,
        file.filepath,
      );
    } finally {
      await fs.unlink(file.filepath);
    }

    res.send({
      name: fileName.data,
      link: await getFileDownloadLink(
        `${DROPBOX_PATH_PREFIX}/attachments/${req.params.orderId}/${fileName.data}`,
      ),
    } as DropboxFile);
  },
);

attachmentsRouter.delete(
  "/:fileName",
  [checkPermissionMiddleware(UserPermissions.ATTACHMENTS_EDIT)],
  async (req: express.Request, res: express.Response) => {
    await deleteFile(
      `${DROPBOX_PATH_PREFIX}/attachments/${req.params.orderId}/${req.params.fileName}`,
    );
    res.sendStatus(200);
  },
);
