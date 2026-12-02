import { Platform } from "react-native";
import { openFilePreview } from "@/components/akuntra/file-preview-modal";
import { openExternalUrl } from "@/lib/native-download";
import { apiBase, appendAccessToken, queryString } from "@/services/api";

export function downloadQuotationTemplate(info?: {
  quotationId?: string | number;
  leadId?: string | number;
  customer?: string;
  lead?: string;
  nomor?: string;
  signer?: string;
}) {
  const rawUrl = info?.quotationId
    ? `${apiBase()}/quotations/${info.quotationId}/excel?t=${Date.now()}`
    : `${apiBase()}/quotations/template-excel${queryString({
        leadId: info?.leadId,
        customer: info?.customer,
        lead: info?.lead,
        nomor: info?.nomor,
        signer: info?.signer,
      })}`;
  const url = appendAccessToken(rawUrl);
  if (Platform.OS === "web") {
    openExternalUrl(url);
  } else {
    openFilePreview({
      url,
      fileName: `penawaran-${info?.nomor || info?.quotationId || "template"}.xlsx`,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
}

export function downloadQuotationPdf(info?: {
  quotationId?: string | number;
  leadId?: string | number;
  customer?: string;
  lead?: string;
  nomor?: string;
  signer?: string;
}) {
  const rawUrl = info?.quotationId
    ? `${apiBase()}/quotations/${info.quotationId}/pdf?t=${Date.now()}`
    : `${apiBase()}/quotations/template-pdf${queryString({
        leadId: info?.leadId,
        customer: info?.customer,
        lead: info?.lead,
        nomor: info?.nomor,
        signer: info?.signer,
      })}`;
  const url = appendAccessToken(rawUrl);
  openFilePreview({
    url,
    fileName: `penawaran-${info?.nomor || info?.quotationId || "template"}.pdf`,
    mimeType: "application/pdf",
  });
}
