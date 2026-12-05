import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import { isItemUnit } from "@/global/units";
import { ApiError } from "@/helpers/apiErrors";

interface ItemFields {
  kind?: ArticleKind;
  unit?: string | null;
  price?: number | null;
}

/**
 * A billable item needs a unit from the fixed list; a heading has neither unit nor price.
 */
export function validateItemUnit(item: ItemFields, label: string) {
  if (item.kind === ArticleKind.heading) {
    if (item.unit != null || item.price != null)
      throw new ApiError(ErrorCode.INVALID_ITEM, 400, `${label}: a heading has no unit or price.`);
    return;
  }
  if (item.unit == null || !isItemUnit(item.unit))
    throw new ApiError(ErrorCode.INVALID_ITEM, 400, `${label}: the unit is missing or unknown.`);
}

export function validateItemUnits(items: ItemFields[] | undefined) {
  items?.forEach((item, index) => validateItemUnit(item, `Item ${index + 1}`));
}
