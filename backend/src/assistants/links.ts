import { DocumentKind } from "@/global/types/appTypes";

/** The pages of the web interface that assistants give to the user, with the paths of `frontend/src/helpers/routes.ts`. */
export function getLinks(publicUrl: string) {
  return {
    toOrder: (id: string) => `${publicUrl}/orders/${encodeURIComponent(id)}/edit`,
    toSubOrder: (orderId: string, kind: DocumentKind, id: number) =>
      `${publicUrl}/orders/${encodeURIComponent(orderId)}/edit?kind=${encodeURIComponent(kind)}&subOrderId=${id}`,
    toDocument: (kind: DocumentKind, id: string) =>
      `${publicUrl}/documents/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`,
  };
}
export type Links = ReturnType<typeof getLinks>;
