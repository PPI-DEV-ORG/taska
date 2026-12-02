import { Platform } from "react-native";
import { openFilePreview } from "@/components/akuntra/file-preview-modal";
import { openExternalUrl } from "@/lib/native-download";
import { apiBase, appendAccessToken } from "@/services/api";

export function downloadInvoiceExcel(info: { invoiceId: string | number }) {
  const url = appendAccessToken(`${apiBase()}/invoices/${info.invoiceId}/excel?t=${Date.now()}`);
  if (Platform.OS === "web") {
    openExternalUrl(url);
  } else {
    openFilePreview({
      url,
      fileName: `invoice-${info.invoiceId}.xlsx`,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
}

export function downloadInvoicePdf(info: { invoiceId: string | number }) {
  const url = appendAccessToken(`${apiBase()}/invoices/${info.invoiceId}/pdf?t=${Date.now()}`);
  openFilePreview({
    url,
    fileName: `invoice-${info.invoiceId}.pdf`,
    mimeType: "application/pdf",
  });
}

