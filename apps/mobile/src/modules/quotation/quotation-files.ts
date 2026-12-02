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
  openExternalUrl(url);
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
  openExternalUrl(url);
}
