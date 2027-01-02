import { DROPBOX_PATH_PREFIX } from "@/config";
import { deleteFile, getFilesInFolder } from "@/services/dropbox";

export function getAttachmentsFolder(orderId: string) {
  return `${DROPBOX_PATH_PREFIX}/attachments/${orderId}`;
}

/**
 * Deletes the files of a deleted order.
 * The next new order gets the same ID if the deleted one was the latest, and must not show them.
 */
export async function deleteAttachments(orderId: string) {
  const files = await getFilesInFolder(getAttachmentsFolder(orderId));
  // there is no folder before the first upload
  if (files.length > 0) await deleteFile(getAttachmentsFolder(orderId));
}
