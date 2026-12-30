import { getAppDataSource } from "@/db";
import { Client } from "@/db/entities/client";
import { Order } from "@/db/entities/order";

// Records that a new one may duplicate, for the tools of the AI assistants.
// Two people can share a name, so these are hints for the user and no rules for saving.
// SQLite cannot compare the texts like this, and the company only has about a thousand clients.

/** The words of names in upper case and a fixed order, so "Ada Miller" and "MILLER, Ada" are the same. */
export function getComparableName(...names: (string | null | undefined)[]): string {
  return names
    .flatMap((name) =>
      (name ?? "")
        .normalize("NFC")
        .toUpperCase()
        .split(/[\s,]+/),
    )
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean)
    .sort()
    .join(" ");
}

// a placeholder like "-/-" or "0" is no number
const MIN_PHONE_DIGITS = 6;

/** The digits of a phone number: "+49 (0)151 / 23-45" and "0151 2345" are the same. A placeholder becomes empty. */
export function getComparablePhone(phone: string | null | undefined): string {
  const digits = (phone ?? "")
    .replace(/[^\d+]/g, "")
    .replace(/^(\+|00)490?/, "0")
    .replace(/\D/g, "");
  return digits.length >= MIN_PHONE_DIGITS ? digits : "";
}

type ClientData = Pick<
  Client,
  "first_name" | "last_name" | "company_name" | "landline_phone" | "mobile_phone"
>;

/** The clients with the same full name or company, and then those with one of the phone numbers, the newest first. */
export async function findDuplicateClients(client: ClientData): Promise<Client[]> {
  const name = getComparableName(client.first_name, client.last_name);
  const company = getComparableName(client.company_name);
  const getPhones = ({ landline_phone, mobile_phone }: ClientData) =>
    [landline_phone, mobile_phone].map(getComparablePhone).filter(Boolean);
  const phones = getPhones(client);

  const clients = await getAppDataSource().manager.find(Client, { order: { created_at: "DESC" } });
  const hasSameName = (other: Client) =>
    (name !== "" && getComparableName(other.first_name, other.last_name) === name) ||
    (company !== "" && getComparableName(other.company_name) === company);
  const hasSamePhone = (other: Client) => getPhones(other).some((phone) => phones.includes(phone));
  return [
    ...clients.filter(hasSameName),
    // names are often misheard; families can share a number
    ...clients.filter((other) => !hasSameName(other) && hasSamePhone(other)),
  ];
}

/** The orders of the client with the same title, the newest first. */
export async function findDuplicateOrders({
  client_id,
  title,
}: Pick<Order, "client_id" | "title">): Promise<Order[]> {
  const orders = await getAppDataSource().manager.find(Order, {
    where: { client_id },
    order: { created_at: "DESC" },
  });
  return orders.filter((order) => getComparableName(order.title) === getComparableName(title));
}
