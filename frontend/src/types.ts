/** The reports of the reporting page, also used in its URL (e.g. `?report=preparedOrders`). */
export enum ReportType {
  overdueOrders = "overdueOrders",
  preparedOrders = "preparedOrders",
  openInvoices = "openInvoices",
}

/** The reports that list orders. */
export type OrderReportType = ReportType.overdueOrders | ReportType.preparedOrders;
