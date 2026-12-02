import { openExternalUrl } from "@/lib/native-download";
import { apiBase, appendAccessToken } from "@/services/api";

export function downloadInvoiceExcel(info: { invoiceId: string | number }) {
  const url = appendAccessToken(`${apiBase()}/invoices/${info.invoiceId}/excel?t=${Date.now()}`);
  openExternalUrl(url);
}

export function downloadInvoicePdf(info: { invoiceId: string | number }) {
  const url = appendAccessToken(`${apiBase()}/invoices/${info.invoiceId}/pdf?t=${Date.now()}`);
  openExternalUrl(url);
}

