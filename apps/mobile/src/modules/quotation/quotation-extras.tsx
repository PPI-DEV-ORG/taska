import * as React from "react";
import { View, Pressable, Linking, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Plus,
  Receipt,
  Check,
  ArrowRight,
  FileText,
  Trash2,
  ExternalLink,
  Edit2,
} from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Panel } from "@/components/akuntra/basics";
import { StatusBadge } from "@/components/akuntra/status-badge";
import { FileUploader } from "@/components/akuntra/file-uploader";
import { useApp } from "@/store/app-store";
import { openFilePreview } from "@/components/akuntra/file-preview-modal";
import { api, apiBase, uploadFile, authFileUrl } from "@/services/api";
import { colors } from "@/tokens";
import { rupiah } from "@/lib/format";
import { type Row } from "@/constants/modules";
import { downloadQuotationTemplate, downloadQuotationPdf } from "@/modules/quotation/quotation-files";
import { type QuotationItem } from "@/modules/quotation/types";
import {
  PPH_MODE_OPTIONS,
  pphModeToTipe,
  type PphMode,
  calcItemPph,
  calcQuotationFinancials,
  extraDiscountOf,
  getItemAvailableStock,
  itemDiscount,
  itemGross,
  recomputeHeaderDiscount,
  sumItemDiscounts,
  sumItemGross,
} from "@/modules/quotation/lib";
import { CreateInvoiceDialog } from "@/modules/invoice/create-invoice-dialog";
import { ConflictAndSwapBanner, SerialItemPickerModal } from "@/components/akuntra/serial-item-picker";
import { ItemEditorDialog } from "@/components/akuntra/item-editor-dialog";
import { Line } from "../shared/line";
import { DocumentGeneratorModal } from "../shared/document-generator-modal";

export function QuotationExtras({
  row,
  onRefresh,
}: {
  row: Row;
  onRefresh?: () => Promise<void> | void;
}) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const { user, companyProfile, patchRow, toast, reload, data, setStatus, isPackageEnabled } = useApp();
  const hasFinance = isPackageEnabled("finance");
  const hasSupplyChain = isPackageEnabled("supply_chain");
  const [docGenOpen, setDocGenOpen] = React.useState(false);
  const apiVersions = React.useMemo((): {
    id: string;
    v: number;
    status?: string;
    total: number;
    ppn: number;
    disc: number;
    totalAfterDisc: number;
    date: string;
    reason: string;
    file: string;
    fileId?: number | null;
  }[] => (Array.isArray(row._versions) ? row._versions : []), [row._versions]);

  // Nomor versi dari riwayat yang benar-benar ada (currentVersion bisa naik tanpa baris riwayat).
  const maxVer = apiVersions.reduce((max, v) => Math.max(max, v.v || 0), 0);
  const nextVersionNum = maxVer + 1;
  // Versi 1 yang masih kosong / hasil generate otomatis akan diisi oleh upload dokumen pertama.
  const firstVersionClaimable =
    apiVersions.length === 1 && (!apiVersions[0]?.fileId || /^Auto-generated/i.test(String(apiVersions[0]?.reason || "")));
  const [ppnMode, setPpnMode] = React.useState<"exclude" | "include" | "none">(
    row.tipePpn === "Include PPN (Sudah termasuk)" || row.ppnMode === "include"
      ? "include"
      : row.tipePpn === "No PPN (Tanpa PPN)" || row.ppnMode === "none" || (row.ppn === 0 && (row.disc > 0 || (row.total || 0) > 0))
      ? "none"
      : "exclude"
  );

  const [itemsOverride, setItemsOverride] = React.useState<{ rowItems: any; items: QuotationItem[] }>({
    rowItems: row.items,
    items: Array.isArray(row.items) ? row.items : [],
  });

  const items: QuotationItem[] =
    itemsOverride.rowItems === row.items
      ? itemsOverride.items
      : Array.isArray(row.items)
      ? row.items
      : [];

  const updateItems = React.useCallback((next: QuotationItem[]) => {
    setItemsOverride({ rowItems: row.items, items: next });
  }, [row.items]);

  // Satu sumber angka (rumus sama dengan Sales Order & invoice). PPh = dipotong customer saat bayar.
  const quoteFin = calcQuotationFinancials(Number(row.total || row.nilai || 0), Number(row.disc || 0), ppnMode, "none", items);
  const totalItemsPph = quoteFin.pph;
  const [showAllItems, setShowAllItems] = React.useState(false);
  const [selectedItemIndices, setSelectedItemIndices] = React.useState<number[]>([]);

  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [itemDialogOpen, setItemDialogOpen] = React.useState(false);
  const [editingIndex, setEditingIndex] = React.useState<number | null>(null);

  // Revisi state
  const [revisiOpen, setRevisiOpen] = React.useState(false);
  const [revisiReason, setRevisiReason] = React.useState("");
  const [revisiFileId, setRevisiFileId] = React.useState<number | null>(null);

  async function handleCreateRevision() {
    const finalTotal = totNum;
    const finalDisc = discNum;
    const finalPpn = quoteFin.ppn;
    const finalPph = quoteFin.pph;
    const finalGrandTotal = quoteFin.totalAfterDisc;

    try {
      await api("POST", `/quotations/${row.id}/versions`, {
        total: finalTotal,
        ppn: finalPpn,
        discount: finalDisc,
        pph: finalPph,
        grandTotal: finalGrandTotal,
        note: revisiReason.trim() || `Revisi v${nextVersionNum}`,
        fileId: revisiFileId || undefined,
      });
      await reload();
      await onRefresh?.();
      toast(`Versi ${nextVersionNum} penawaran berhasil dibuat`);
    } catch {
      await patchRow("quotations", row.id, {
        versi: nextVersionNum,
        total: finalTotal,
        nilai: finalTotal,
        disc: finalDisc,
        ppn: finalPpn,
        pph: finalPph,
        totalAfterDisc: finalGrandTotal,
        ppnMode: ppnMode,
        tipePpn: ppnMode === "exclude" ? "Exclude PPN (11%)" : ppnMode === "include" ? "Include PPN (Sudah termasuk)" : "No PPN (Tanpa PPN)",
        status: "Revisi",
        fileName: `Penawaran-${row.nomor.replace(/\//g, "-")}-v${nextVersionNum}.xlsx`,
        fileUploaded: true,
        latestFileId: revisiFileId || undefined,
      });
      await onRefresh?.();
      toast(`Versi ${nextVersionNum} penawaran berhasil dibuat & berstatus Revisi`);
    }
    setRevisiFileId(null);
    setRevisiReason("");
    setRevisiOpen(false);
  }

  // Related Project & Invoices
  const relatedProject = React.useMemo(() => {
    return (data.projects ?? []).find(
      (p: Row) =>
        (p.quotationId && String(p.quotationId) === String(row.id)) ||
        (row.nomor && row.nomor !== "-" && p.penawaran && String(p.penawaran).toLowerCase().includes(String(row.nomor).toLowerCase())) ||
        (row.leadId && p.leadId && String(p.leadId) === String(row.leadId))
    );
  }, [data.projects, row.id, row.nomor, row.leadId]);

  const quotationInvoices = React.useMemo(() => {
    const qNomor = String(row.nomor || "").trim().toLowerCase();
    const qId = String(row.id || "");
    const projId = relatedProject?.id ? String(relatedProject.id) : null;

    return (data.invoices ?? []).filter((inv: Row) => {
      if (inv.quotationId && String(inv.quotationId) === qId) return true;
      if (qNomor && qNomor !== "-" && inv.quotation && String(inv.quotation).trim().toLowerCase() === qNomor) return true;
      const cat = String(inv.catatan || inv.description || "").toLowerCase();
      if (qNomor && qNomor !== "-" && qNomor.length >= 3 && cat.includes(qNomor)) return true;
      if (projId && inv.projectId && String(inv.projectId) === projId) return true;
      return false;
    });
  }, [data.invoices, row.id, row.nomor, relatedProject]);


  const pdfFiles = React.useMemo(() => {
    const list: any[] = Array.isArray(row.files) ? [...row.files] : [];
    const seenIds = new Set(list.map((f: any) => Number(f.id)));

    for (const v of apiVersions) {
      if (v.fileId && !seenIds.has(Number(v.fileId))) {
        const fName = String(v.file || "").toLowerCase();
        if (fName.endsWith(".pdf") || !fName.includes(".")) {
          list.push({
            id: v.fileId,
            originalName: v.file || `Versi-${v.v}.pdf`,
            mimeType: "application/pdf",
            createdAt: v.date,
          });
          seenIds.add(Number(v.fileId));
        }
      }
    }

    return list.filter((f: any) => {
      const name = String(f.originalName || "").toLowerCase();
      const mime = String(f.mimeType || "").toLowerCase();
      return name.endsWith(".pdf") || mime === "application/pdf";
    });
  }, [row.files, apiVersions]);

  async function handleDeleteVersion(versionId: string, versionNum: number) {
    try {
      await api("DELETE", `/quotations/${row.id}/versions/${versionId}`);
      await onRefresh?.();
      await reload();
      toast(`Versi ${versionNum} penawaran berhasil dihapus`);
    } catch (e: any) {
      toast(e?.message || "Gagal menghapus versi", "danger");
    }
  }

  async function handleDeletePdf(fileId: number, fileName: string) {
    try {
      await api("DELETE", `/files/${fileId}`);
      await onRefresh?.();
      await reload();
      toast(`File "${fileName}" berhasil dihapus`);
    } catch {
      toast("Gagal menghapus file", "danger");
    }
  }

  const totNum = Number(row.total || row.nilai || 0);
  const discNum = Number(row.disc || 0);
  const netBeforeTax = Math.max(0, totNum - discNum);
  // Diskon header = diskon per item + diskon tambahan (dari form penawaran)
  const itemDiscTotal = sumItemDiscounts(items);
  const extraDisc = extraDiscountOf(discNum, items);

  /** Total kotor, diskon header baru, dan pajak setelah daftar item berubah (diskon tambahan tetap). */
  function totalsForItems(updated: QuotationItem[]) {
    const newTotal = sumItemGross(updated);
    const newDisc = recomputeHeaderDiscount(discNum, items, updated);
    const { dpp, ppn, pph, totalAfterDisc } = calcQuotationFinancials(newTotal, newDisc, ppnMode, "none", updated);
    return { newTotal, newDisc, dpp, ppn, pph, totalAfterDisc };
  }
  const calcPpn = quoteFin.ppn;
  const calcTotalAfterDisc = quoteFin.totalAfterDisc;

  const canCreateInvoice =
    hasFinance &&
    ["finance", "admin", "super_admin", "bos"].includes((user?.role || "").toLowerCase());

  async function handleAddItems(newItems: QuotationItem[]) {
    const existingSnSet = new Set<string>();
    items.forEach((it) => {
      if (Array.isArray(it.serialNumbers)) it.serialNumbers.forEach((s) => existingSnSet.add(String(s).trim().toUpperCase()));
      const snVal = String(it.item).match(/\(SN:\s*([^\)]+)\)/i)?.[1]?.trim();
      if (snVal) existingSnSet.add(snVal.toUpperCase());
    });
    const valid: QuotationItem[] = [];
    newItems.forEach((it) => {
      const snList: string[] = [];
      if (Array.isArray(it.serialNumbers)) it.serialNumbers.forEach((s) => snList.push(String(s).trim().toUpperCase()));
      const snVal = String(it.item).match(/\(SN:\s*([^\)]+)\)/i)?.[1]?.trim();
      if (snVal) snList.push(snVal.toUpperCase());
      const hasDup = snList.some((s) => existingSnSet.has(s));
      if (!hasDup) {
        snList.forEach((s) => existingSnSet.add(s));
        valid.push(it);
      }
    });

    const updated = [...items, ...valid];
    updateItems(updated);
    const { newTotal, newDisc, dpp, ppn, pph, totalAfterDisc } = totalsForItems(updated);

    await patchRow("quotations", row.id, {
      items: updated,
      total: newTotal,
      nilai: newTotal,
      disc: newDisc,
      dpp,
      ppn,
      pph,
      totalAfterDisc,
      status: row.status === "Not Yet" ? "Done" : row.status,
    });
    await reload();
    await onRefresh?.();
    toast(`Berhasil menambahkan ${valid.length} barang! Stok telah ter-reserve.`);
  }

  async function handleDeleteItem(idx: number) {
    const updated = items.filter((_, i) => i !== idx);
    updateItems(updated);
    const { newTotal, newDisc, dpp, ppn, pph, totalAfterDisc } = totalsForItems(updated);

    await patchRow("quotations", row.id, {
      items: updated,
      total: newTotal,
      nilai: newTotal,
      disc: newDisc,
      dpp,
      ppn,
      pph,
      totalAfterDisc,
    });
    await reload();
    await onRefresh?.();
    toast("Barang berhasil dihapus");
  }

  async function handleDeleteSelectedItems() {
    if (selectedItemIndices.length === 0) return;
    const count = selectedItemIndices.length;
    const updated = items.filter((_, i) => !selectedItemIndices.includes(i));
    updateItems(updated);
    const { newTotal, newDisc, dpp, ppn, pph, totalAfterDisc } = totalsForItems(updated);

    await patchRow("quotations", row.id, {
      items: updated,
      total: newTotal,
      nilai: newTotal,
      disc: newDisc,
      dpp,
      ppn,
      pph,
      totalAfterDisc,
    });
    setSelectedItemIndices([]);
    await reload();
    await onRefresh?.();
    toast(`${count} barang berhasil dihapus dari Penawaran`);
  }

  async function handleUpdateItemPph(idx: number, newPphMode: PphMode) {
    const updated = items.map((it, i) =>
      i === idx ? { ...it, pphMode: newPphMode, tipePph: pphModeToTipe(newPphMode) } : it
    );
    updateItems(updated);
    const { newTotal, newDisc, dpp, ppn, pph, totalAfterDisc } = totalsForItems(updated);

    await patchRow("quotations", row.id, {
      items: updated,
      total: newTotal,
      nilai: newTotal,
      disc: newDisc,
      dpp,
      ppn,
      pph,
      totalAfterDisc,
    });
    await reload();
    await onRefresh?.();
  }

  // Invoice creation modal state
  const [invModalOpen, setInvModalOpen] = React.useState(false);

  function openInvoiceModal() {
    setInvModalOpen(true);
  }

  return (
    <>
      <Panel
        title="Rincian Nilai & Kalkulasi Penawaran"
        subtitle="Nomor penawaran dibuat otomatis saat Prospek masuk Qualification dan ter-link langsung ke Prospek."
      >
        <View className="gap-3">
          <Line left="Nomor Penawaran (Auto-Generated)" right={<Text className="text-primary font-bold">{row.nomor}</Text>} />
          <Line
            left="Sumber Prospek"
            right={
              <Pressable
                onPress={() => {
                  const targetLeadId =
                    row.leadId ||
                    (data.leads ?? []).find(
                      (l: Row) => String(l.nama ?? "").trim().toLowerCase() === String(row.lead ?? "").trim().toLowerCase()
                    )?.id;
                  if (targetLeadId) router.push(`/leads/${targetLeadId}` as any);
                }}
                className="flex-row items-center gap-1 active:opacity-70"
              >
                <Text className="font-bold text-primary underline">{row.lead || "-"}</Text>
                <ArrowRight size={13} color={colors.primary} />
              </Pressable>
            }
          />
          <Line left="Pelanggan" right={<Text className="text-text-secondary">{row.customer}</Text>} />
          {ppnMode === "include" ? (
            <>
              <Line left="Nilai Sebelum Diskon (Inc. PPN)" right={<Text className="font-semibold">{rupiah(row.total || row.nilai || 0)}</Text>} />
              {Number(row.disc || 0) > 0 ? (
                <Line
                  left="DISC (Diskon)"
                  sub={itemDiscTotal > 0 ? `Per item ${rupiah(itemDiscTotal)}${extraDisc > 0 ? ` + tambahan ${rupiah(extraDisc)}` : ""}` : undefined}
                  right={<Text className="text-danger font-semibold">- {rupiah(row.disc || 0)}</Text>}
                />
              ) : null}
              <Line left="DPP (Harga Sebelum PPN)" right={<Text className="font-semibold">{rupiah(Math.round(netBeforeTax / 1.11))}</Text>} />
              <Line
                left="PPN 11% (Termasuk)"
                right={<Text className="text-primary font-semibold">{rupiah(row.ppn ?? Math.max(0, netBeforeTax - Math.round(netBeforeTax / 1.11)))}</Text>}
              />
              <Line
                left="TOTAL PENAWARAN (termasuk PPN)"
                right={<Text className="text-primary text-base font-bold">{rupiah(calcTotalAfterDisc)}</Text>}
              />
              {totalItemsPph > 0 ? (
                <>
                  <Line
                    left="PPh dipotong customer saat bayar"
                    sub="Bukti potong dari customer; tidak mengurangi nilai penawaran"
                    right={<Text className="text-muted-foreground font-semibold">{rupiah(totalItemsPph)}</Text>}
                  />
                  <Line
                    left="Estimasi transfer dari customer"
                    right={<Text className="font-semibold">{rupiah(quoteFin.netReceived)}</Text>}
                  />
                </>
              ) : null}
            </>
          ) : (
            <>
              <Line left="TOTAL (Sebelum PPN & Disc)" right={<Text className="font-semibold">{rupiah(row.total || row.nilai || 0)}</Text>} />
              <Line
                left="DISC (Diskon)"
                sub={itemDiscTotal > 0 ? `Per item ${rupiah(itemDiscTotal)}${extraDisc > 0 ? ` + tambahan ${rupiah(extraDisc)}` : ""}` : undefined}
                right={<Text className="text-danger font-semibold">- {rupiah(row.disc || 0)}</Text>}
              />
              <Line
                left={ppnMode === "none" ? "PPN (Tanpa PPN)" : "PPN (11%)"}
                right={
                  <Text className="font-semibold">
                    {ppnMode === "none"
                      ? "Rp 0"
                      : rupiah(row.ppn ?? Math.round(Math.max(0, (row.total || row.nilai || 0) - (row.disc || 0)) * 0.11))}
                  </Text>
                }
              />
              <Line
                left="TOTAL PENAWARAN"
                right={<Text className="text-primary text-base font-bold">{rupiah(calcTotalAfterDisc)}</Text>}
              />
              {totalItemsPph > 0 ? (
                <>
                  <Line
                    left="PPh dipotong customer saat bayar"
                    sub="Bukti potong dari customer; tidak mengurangi nilai penawaran"
                    right={<Text className="text-muted-foreground font-semibold">{rupiah(totalItemsPph)}</Text>}
                  />
                  <Line
                    left="Estimasi transfer dari customer"
                    right={<Text className="font-semibold">{rupiah(quoteFin.netReceived)}</Text>}
                  />
                </>
              ) : null}
            </>
          )}
          <Line left="Status Penawaran" right={<StatusBadge status={row.status || "Not Yet"} />} />

          <ConflictAndSwapBanner row={row} />

          {row.status === "Not Yet" && (
            <View className="bg-warning/10 border-warning/30 flex-row items-center gap-2 rounded-xl border p-3 mt-1">
              <AlertTriangle size={16} color={colors.warning} />
              <Text className="text-warning text-xs flex-1">
                Status masih <Text className="font-bold">Not Yet</Text>. Anda bisa <Text className="font-bold">Edit Item / Jasa di aplikasi</Text> atau <Text className="font-bold">Upload File Excel (.xlsx)</Text> hasil editan manual agar sistem otomatis membaca nilainya dan mengubah status menjadi <Text className="font-bold">Done</Text>.
              </Text>
            </View>
          )}
        </View>
      </Panel>

      {/* Panel Daftar & Alokasi Barang Penawaran */}
      <Panel
        title="Daftar & Alokasi Barang Penawaran"
        subtitle="Kelola barang, jasa & nomor seri (SN) untuk penawaran ini agar stok ter-reserve otomatis."
        right={
          <View className="flex-row items-center gap-1.5 flex-wrap">
            <Button
              size="sm"
              variant="outline"
              onPress={() => {
                setEditingIndex(null);
                setItemDialogOpen(true);
              }}
              className="h-7 px-2 flex-row items-center gap-1"
            >
              <Plus size={12} color={colors.text} />
              <Text className="text-[11px]">Ketik Manual</Text>
            </Button>
            {hasSupplyChain ? (
              <Button
                size="sm"
                onPress={() => setPickerOpen(true)}
                className="h-7 px-2.5 flex-row items-center gap-1"
              >
                <Plus size={12} color={colors.background} />
                <Text className="text-[11px]">Pilih dari Stok</Text>
              </Button>
            ) : null}
          </View>
        }
      >
        <ConflictAndSwapBanner row={row} />

        {items.length > 0 ? (
          <View className="gap-2 pt-1">
            {selectedItemIndices.length > 0 && (
              <View className="flex-row flex-wrap items-center justify-between gap-2 p-2.5 bg-danger/10 border border-danger/30 rounded-lg">
                <Text className="text-xs font-semibold text-danger">
                  {selectedItemIndices.length} barang dipilih
                </Text>
                <View className="flex-row items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2"
                    onPress={() => setSelectedItemIndices([])}
                  >
                    <Text className="text-xs text-muted-foreground">Batal</Text>
                  </Button>
                  <Button
                    size="sm"
                    className="h-7 px-2.5 bg-danger flex-row items-center gap-1"
                    onPress={handleDeleteSelectedItems}
                  >
                    <Trash2 size={12} color="#fff" />
                    <Text className="text-xs text-white font-semibold">Hapus Terpilih ({selectedItemIndices.length})</Text>
                  </Button>
                </View>
              </View>
            )}
            <View className="border border-border/80 rounded-xl overflow-hidden bg-card">
              {isMobile ? (
                <View className="flex-row items-center justify-between bg-muted/60 px-3 py-2.5 border-b border-border/70">
                  <Pressable
                    onPress={() => {
                      if (selectedItemIndices.length === items.length) {
                        setSelectedItemIndices([]);
                      } else {
                        setSelectedItemIndices(items.map((_, i) => i));
                      }
                    }}
                    hitSlop={6}
                    className="flex-row items-center gap-2"
                  >
                    <View
                      className={`w-4 h-4 rounded border items-center justify-center ${
                        selectedItemIndices.length === items.length && items.length > 0
                          ? "bg-primary border-primary"
                          : "border-border/80 bg-background"
                      }`}
                    >
                      {selectedItemIndices.length === items.length && items.length > 0 && (
                        <Check size={11} color="#ffffff" />
                      )}
                    </View>
                    <Text className="text-xs font-semibold text-foreground">Pilih Semua</Text>
                  </Pressable>
                  <Text className="text-[11px] font-medium text-muted-foreground">{items.length} item</Text>
                </View>
              ) : (
                <View className="flex-row items-center bg-muted/60 p-2.5 border-b border-border/70">
                  <Pressable
                    onPress={() => {
                      if (selectedItemIndices.length === items.length) {
                        setSelectedItemIndices([]);
                      } else {
                        setSelectedItemIndices(items.map((_, i) => i));
                      }
                    }}
                    hitSlop={6}
                    className="mr-2"
                  >
                    <View
                      className={`w-4 h-4 rounded border items-center justify-center ${
                        selectedItemIndices.length === items.length && items.length > 0
                          ? "bg-primary border-primary"
                          : "border-border/80 bg-background"
                      }`}
                    >
                      {selectedItemIndices.length === items.length && items.length > 0 && (
                        <Check size={11} color="#ffffff" />
                      )}
                    </View>
                  </Pressable>
                  <Text className="text-[11px] font-bold text-muted-foreground w-8">No</Text>
                  <Text className="text-[11px] font-bold text-muted-foreground flex-1 min-w-0">Nama Barang / SKU</Text>
                  <Text className="text-[11px] font-bold text-muted-foreground w-16 text-center">Qty</Text>
                  <Text className="text-[11px] font-bold text-muted-foreground w-28 text-right">Harga (Rp)</Text>
                  <Text className="text-[11px] font-bold text-muted-foreground w-28 text-right">Subtotal (Rp)</Text>
                  <Text className="text-[11px] font-bold text-muted-foreground w-16 text-center">Aksi</Text>
                </View>
              )}
              {(showAllItems ? items : items.slice(0, 10)).map((it, idx) => {
                const itemPrice = Number(it.harga ?? it.price ?? 0);
                const lineDisc = itemDiscount(it);
                const sub = itemGross(it) - lineDisc;
                const snText = Array.isArray(it.serialNumbers) && it.serialNumbers.length > 0
                  ? it.serialNumbers.join(", ")
                  : (String(it.item).match(/\(SN:\s*([^\)]+)\)/i)?.[1] || null);
                const isSelected = selectedItemIndices.includes(idx);

                const itemPph = calcItemPph(it);
                const stockInfo = getItemAvailableStock(it, data.products, data.serials, data.stockSummary);
                const isOutOfStock = stockInfo.isOutOfStock;
                const pphChips = (
                  <View className={`flex-row items-center gap-1.5 flex-wrap ${isMobile ? "" : "pl-8"}`}>
                    <Text className="text-[10px] text-muted-foreground">Tarif PPh:</Text>
                    {PPH_MODE_OPTIONS.map((opt) => {
                      const active = (it.pphMode || "none") === opt.id;
                      const shortLabel = opt.id === "none" ? "Non-PPh" : opt.label.replace(/\s*\(.*\)$/, "");
                      return (
                        <Pressable
                          key={opt.id}
                          onPress={() => handleUpdateItemPph(idx, opt.id)}
                          className={`px-2 py-0.5 rounded border ${
                            active ? "bg-primary/10 border-primary" : "bg-muted/40 border-border/60"
                          }`}
                        >
                          <Text className={`text-[10px] ${active ? "text-primary font-bold" : "text-muted-foreground"}`}>
                            {shortLabel}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                );

                if (isMobile) {
                  return (
                    <View
                      key={it.id || idx}
                      className={`p-3 border-b border-border/40 last:border-b-0 gap-2.5 ${isSelected ? "bg-primary/10" : ""}`}
                    >
                      <View className="flex-row items-start gap-2">
                        <Pressable
                          onPress={() => {
                            setSelectedItemIndices((prev) =>
                              prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                            );
                          }}
                          hitSlop={6}
                          className="pt-0.5"
                        >
                          <View
                            className={`w-4 h-4 rounded border items-center justify-center ${
                              isSelected ? "bg-primary border-primary" : "border-border/80 bg-background"
                            }`}
                          >
                            {isSelected && <Check size={11} color="#ffffff" />}
                          </View>
                        </Pressable>
                        <View className="flex-1 min-w-0">
                          <Text
                            className={`text-xs font-semibold leading-5 ${
                              isOutOfStock ? "text-danger underline decoration-danger" : "text-foreground"
                            }`}
                          >
                            {idx + 1}. {it.item}
                          </Text>
                          {isOutOfStock ? (
                            <View className="flex-row items-start gap-1 mt-1">
                              <AlertTriangle size={12} color={colors.danger} style={{ marginTop: 1 }} />
                              <Text className="text-[11px] font-semibold text-danger flex-1">
                                Stok gudang kosong (Sisa: {stockInfo.availableStock} unit)
                              </Text>
                            </View>
                          ) : null}
                          {snText ? (
                            <Text className="text-[11px] text-primary font-mono mt-0.5">SN: {snText}</Text>
                          ) : null}
                        </View>
                        <View className="flex-row items-center gap-0.5 shrink-0">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            onPress={() => {
                              setEditingIndex(idx);
                              setItemDialogOpen(true);
                            }}
                          >
                            <Edit2 size={14} color={colors.text} />
                          </Button>
                          <Button size="icon" variant="ghost" className="size-7" onPress={() => handleDeleteItem(idx)}>
                            <Trash2 size={14} color={colors.danger} />
                          </Button>
                        </View>
                      </View>

                      <View className="bg-muted/30 rounded-lg px-2.5 py-2 flex-row items-start justify-between gap-2">
                        <View className="flex-1 min-w-0">
                          <Text className="text-[11px] text-muted-foreground">
                            {it.qty} {it.satuan || it.unit || "unit"} × {rupiah(itemPrice)}
                          </Text>
                          {lineDisc > 0 ? (
                            <Text className="text-[11px] text-danger font-medium mt-0.5">
                              Diskon{Number(it.diskonPct) > 0 ? ` ${it.diskonPct}%` : ""}: -{rupiah(lineDisc)}
                            </Text>
                          ) : null}
                          {itemPph > 0 ? (
                            <Text className="text-[11px] text-muted-foreground mt-0.5">
                              PPh: {rupiah(itemPph)}
                            </Text>
                          ) : null}
                        </View>
                        <View className="items-end shrink-0">
                          {lineDisc > 0 ? (
                            <Text className="text-[10px] text-muted-foreground line-through">
                              {rupiah(itemGross(it))}
                            </Text>
                          ) : null}
                          <Text className="text-xs font-bold text-foreground">{rupiah(sub)}</Text>
                        </View>
                      </View>

                      {pphChips}
                    </View>
                  );
                }

                return (
                  <View key={it.id || idx} className={`p-2.5 border-b border-border/40 last:border-b-0 gap-1.5 ${isSelected ? "bg-primary/10" : ""}`}>
                    <View className="flex-row items-center">
                      <Pressable
                        onPress={() => {
                          setSelectedItemIndices((prev) =>
                            prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                          );
                        }}
                        hitSlop={6}
                        className="mr-2"
                      >
                        <View
                          className={`w-4 h-4 rounded border items-center justify-center ${
                            isSelected ? "bg-primary border-primary" : "border-border/80 bg-background"
                          }`}
                        >
                          {isSelected && <Check size={11} color="#ffffff" />}
                        </View>
                      </Pressable>
                      <Text className="text-xs text-muted-foreground w-8 font-mono">{idx + 1}</Text>
                      <View className="flex-1 min-w-0 mr-2">
                        <Text
                          className={`text-xs font-semibold ${
                            isOutOfStock ? "text-danger underline decoration-danger" : "text-foreground"
                          }`}
                        >
                          {it.item}
                        </Text>
                        {isOutOfStock ? (
                          <View className="flex-row items-center gap-1 mt-0.5">
                            <AlertTriangle size={11} color={colors.danger} />
                            <Text className="text-[10px] font-bold text-danger flex-1">
                              Stok barang di gudang kosong (Sisa: {stockInfo.availableStock} unit)
                            </Text>
                          </View>
                        ) : null}
                        {snText ? (
                          <Text className="text-[10px] text-primary font-mono mt-0.5">SN: {snText}</Text>
                        ) : null}
                      </View>
                      <Text className="text-xs text-foreground w-16 text-center">{it.qty} {it.satuan || it.unit || "unit"}</Text>
                      <Text className="text-xs text-foreground w-28 text-right">{rupiah(itemPrice)}</Text>
                      <View className="w-28 items-end">
                        {lineDisc > 0 ? (
                          <Text className="text-[10px] text-muted-foreground line-through">{rupiah(itemGross(it))}</Text>
                        ) : null}
                        <Text className="text-xs font-semibold text-foreground">{rupiah(sub)}</Text>
                        {lineDisc > 0 ? (
                          <Text className="text-[10px] text-danger font-medium text-right">
                            Diskon{Number(it.diskonPct) > 0 ? ` ${it.diskonPct}%` : ""}: -{rupiah(lineDisc)}
                          </Text>
                        ) : null}
                        {itemPph > 0 ? (
                          <Text className="text-[10px] text-muted-foreground">PPh: {rupiah(itemPph)}</Text>
                        ) : null}
                      </View>
                      <View className="flex-row items-center justify-center gap-1 w-16">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-7"
                          onPress={() => {
                            setEditingIndex(idx);
                            setItemDialogOpen(true);
                          }}
                        >
                          <Edit2 size={13} color={colors.text} />
                        </Button>
                        <Button size="icon" variant="ghost" className="size-7" onPress={() => handleDeleteItem(idx)}>
                          <Trash2 size={13} color={colors.danger} />
                        </Button>
                      </View>
                    </View>

                    {/* Selector PPh Per-Item */}
                    {pphChips}
                  </View>
                );
              })}
              {items.length > 10 && (
                <View className="p-2 border-t border-border/60 bg-muted/20 items-center">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-3 flex-row items-center gap-1.5"
                    onPress={() => setShowAllItems((v) => !v)}
                  >
                    <Text className="text-xs font-semibold text-primary">
                      {showAllItems ? "Sembunyikan" : `Lihat Semua (${items.length} item)`}
                    </Text>
                  </Button>
                </View>
              )}
            </View>

            {/* Ringkasan Kalkulasi Akumulasi Pajak & Total */}
            <View className="bg-panel/70 border border-border/80 rounded-xl p-3.5 gap-2 mt-1">
              <View className="flex-row items-start justify-between gap-3">
                <Text className="text-xs text-muted-foreground flex-1">Total Nilai Barang & Jasa (Sebelum Pajak):</Text>
                <Text className="text-xs font-semibold shrink-0 text-right">{rupiah(totNum)}</Text>
              </View>
              {itemDiscTotal > 0 ? (
                <View className="flex-row items-start justify-between gap-3">
                  <Text className="text-xs text-muted-foreground flex-1">Diskon per item:</Text>
                  <Text className="text-xs font-semibold text-danger shrink-0 text-right">- {rupiah(itemDiscTotal)}</Text>
                </View>
              ) : null}
              {extraDisc > 0 ? (
                <View className="flex-row items-start justify-between gap-3">
                  <Text className="text-xs text-muted-foreground flex-1">{itemDiscTotal > 0 ? "Diskon tambahan:" : "Diskon Penawaran:"}</Text>
                  <Text className="text-xs font-semibold text-danger shrink-0 text-right">- {rupiah(extraDisc)}</Text>
                </View>
              ) : null}
              {ppnMode !== "none" ? (
                <View className="flex-row items-start justify-between gap-3">
                  <Text className="text-xs text-muted-foreground flex-1">{ppnMode === "include" ? "PPN 11% (Termasuk):" : "PPN 11% (Exclude):"}</Text>
                  <Text className="text-xs font-semibold text-primary shrink-0 text-right">{rupiah(calcPpn)}</Text>
                </View>
              ) : (
                <View className="flex-row items-start justify-between gap-3">
                  <Text className="text-xs text-muted-foreground flex-1">PPN:</Text>
                  <Text className="text-xs font-semibold text-muted-foreground shrink-0 text-right">Tanpa PPN (Rp 0)</Text>
                </View>
              )}
              {totalItemsPph > 0 ? (
                <View className="flex-row items-start justify-between gap-3">
                  <Text className="text-xs text-muted-foreground font-medium flex-1">
                    PPh dipotong customer saat bayar:
                  </Text>
                  <Text className="text-xs font-semibold text-muted-foreground shrink-0 text-right">{rupiah(totalItemsPph)}</Text>
                </View>
              ) : (
                <View className="flex-row items-start justify-between gap-3">
                  <Text className="text-xs text-muted-foreground flex-1">PPh dipotong customer:</Text>
                  <Text className="text-xs text-muted-foreground shrink-0 text-right">Rp 0 (Semua Non-PPh)</Text>
                </View>
              )}
              <View className="border-t border-border/60 pt-2 flex-row items-start justify-between gap-3">
                <Text className="text-xs font-bold text-foreground flex-1">Total Penawaran:</Text>
                <Text className="text-sm font-bold text-primary shrink-0 text-right">{rupiah(calcTotalAfterDisc)}</Text>
              </View>
              {totalItemsPph > 0 ? (
                <View className="flex-row items-start justify-between gap-3">
                  <Text className="text-[11px] text-muted-foreground flex-1">Estimasi transfer dari customer (setelah PPh dipotong):</Text>
                  <Text className="text-[11px] font-semibold text-foreground shrink-0 text-right">{rupiah(quoteFin.netReceived)}</Text>
                </View>
              ) : null}
            </View>
          </View>
        ) : (
          <View className="p-4 rounded-xl border border-dashed border-border/80 items-center justify-center gap-2">
            <Text className="text-xs text-muted-foreground">Belum ada barang yang ditambahkan ke penawaran ini.</Text>
            {hasSupplyChain ? (
              <Button size="sm" variant="outline" onPress={() => setPickerOpen(true)} className="flex-row items-center gap-1.5">
                <Plus size={14} color={colors.text} />
                <Text className="text-xs">Pilih dari Stok Gudang</Text>
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  setEditingIndex(null);
                  setItemDialogOpen(true);
                }}
                className="flex-row items-center gap-1.5"
              >
                <Plus size={14} color={colors.text} />
                <Text className="text-xs">Tambah Barang Manual</Text>
              </Button>
            )}
          </View>
        )}
      </Panel>

      <SerialItemPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        currentQuotationId={row.id}
        existingItems={items}
        onAddItems={handleAddItems}
      />

      <ItemEditorDialog
        open={itemDialogOpen}
        onOpenChange={setItemDialogOpen}
        item={editingIndex !== null ? items[editingIndex] : null}
        itemIndex={editingIndex}
        existingItems={items}
        isBuyPrice={false}
        allowDiscount
        onSave={async (savedItem, idx) => {
          const formattedItem: QuotationItem = {
            id: String(savedItem.id || `quo-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
            item: String(savedItem.item || savedItem.name || "Barang"),
            qty: Number(savedItem.qty) || 1,
            satuan: String(savedItem.satuan || savedItem.unit || "Unit"),
            unit: String(savedItem.unit || savedItem.satuan || "Unit"),
            harga: Number(savedItem.harga ?? savedItem.price ?? 0),
            price: Number(savedItem.price ?? savedItem.harga ?? 0),
            productId: savedItem.productId ? Number(savedItem.productId) : undefined,
            sku: typeof savedItem.sku === "string" ? savedItem.sku : undefined,
            kind: savedItem.kind === "SERVICE" ? "SERVICE" : "GOODS",
            hasSerial: Boolean(savedItem.hasSerial || savedItem.sn || (Array.isArray(savedItem.serialNumbers) && savedItem.serialNumbers.length > 0)),
            serialNumbers: Array.isArray(savedItem.serialNumbers) ? (savedItem.serialNumbers as string[]) : undefined,
            pphMode: savedItem.pphMode as PphMode | undefined,
            tipePph: typeof savedItem.tipePph === "string" ? savedItem.tipePph : undefined,
            diskon: Number(savedItem.diskon) > 0 ? Number(savedItem.diskon) : undefined,
            diskonPct: Number(savedItem.diskonPct) > 0 ? Number(savedItem.diskonPct) : undefined,
          };
          const updated = [...items];
          if (idx !== undefined && idx !== null && idx >= 0 && idx < updated.length) {
            updated[idx] = formattedItem;
          } else {
            updated.push(formattedItem);
          }
          updateItems(updated);
          const { newTotal, newDisc, dpp, ppn, pph, totalAfterDisc } = totalsForItems(updated);

          await patchRow("quotations", row.id, {
            items: updated,
            total: newTotal,
            nilai: newTotal,
            disc: newDisc,
            dpp,
            ppn,
            pph,
            totalAfterDisc,
          });
          await reload();
          await onRefresh?.();
          toast("Rincian barang penawaran berhasil disimpan");
        }}
      />

      {/* Generate Dokumen Penawaran (PDF / Excel) — di bawah rincian harga/barang, di atas upload file */}
      <Panel
        title="Generate Dokumen Penawaran (PDF / Excel)"
        subtitle="Isi atau ubah teks, rincian barang, dan catatan penawaran secara manual lalu unduh dalam format PDF atau Excel resmi."
        right={
          <Button size="sm" onPress={() => setDocGenOpen(true)}>
            <FileDown size={14} color="#fff" />
            <Text className="text-xs font-semibold text-white">Generate Dokumen</Text>
          </Button>
        }
      >
        <Text className="text-xs text-muted-foreground">
          Kop surat otomatis mengikuti Profil Perusahaan ({companyProfile?.name || "CV. GHINA MULTI PRIMA"}). Perubahan teks di modal tersimpan otomatis di perangkat ini.
        </Text>
      </Panel>
      <DocumentGeneratorModal
        open={docGenOpen}
        onOpenChange={setDocGenOpen}
        persistDraftKey={`akuntra.doc-draft.penawaran.${row.id}`}
        initialPayload={{
          docType: "penawaran",
          docNumber: String(row.nomor || `QT/${row.id}`),
          dateText: row.tanggal || undefined,
          city: row.city || companyProfile?.city || "Bekasi",
          subject: row.subject || `Penawaran Harga ${row.lead && row.lead !== "-" ? row.lead : ""}`.trim(),
          intro: row.intro || undefined,
          partyLeft: {
            company: row.customer && row.customer !== "-" ? String(row.customer) : "",
            address: row.customerAddress || "",
          },
          items: items.map((it) => ({
            sku: it.sku || "",
            description: it.item || "",
            serialNumber: Array.isArray(it.serialNumbers) ? it.serialNumbers.join(", ") : "",
            qty: Number(it.qty) || 1,
            unit: it.satuan || "Unit",
            unitPrice: Number(it.harga) || 0,
            discount: Number(it.diskon) || 0,
          })),
          discount: Math.max(0, Number(row.diskon ?? row.discount ?? 0) || 0),
          ppnRate: row.ppnMode === "none" ? 0 : 11,
          ppnIncluded: row.ppnMode === "include",
          pphAmount: Number(row.pph ?? 0) || 0,
          signatures: [
            {
              heading: "Hormat kami",
              name: row.signerName || row.pemilik || companyProfile?.signatoryName || "",
              title: row.signerTitle || companyProfile?.signatoryTitle || "",
              company: companyProfile?.name || "CV. GHINA MULTI PRIMA",
            },
          ],
        }}
      />

      {/* Dokumen Penawaran Manual */}
      {(() => {
        const latestVersionWithFile = [...apiVersions].reverse().find((v) => v.fileId);
        const activeManualFileId = row.latestFileId || row.fileId || latestVersionWithFile?.fileId || null;
        const activeManualFileName = row.latestFileName || latestVersionWithFile?.file || (activeManualFileId ? row.fileName : null);
        const activeManualVersionNum = latestVersionWithFile?.v || (row.versi && Number(row.versi) > 0 ? Number(row.versi) : 1);

        return (
          <Panel
            title="Dokumen Penawaran Manual"
            subtitle="Upload dokumen file penawaran manual (.pdf / .xlsx / dokumen) untuk dilampirkan ke penawaran ini."
          >
            {activeManualFileId ? (
              <View className="mb-3 p-3 bg-panel border border-border/80 rounded-xl flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                  <View className="p-2 bg-primary/10 rounded-lg shrink-0">
                    <FileText size={20} color={colors.primary} />
                  </View>
                  <View className="flex-1 min-w-0">
                    <Text className="text-xs font-bold text-foreground" numberOfLines={2}>
                      {activeManualFileName || `Dokumen-Penawaran-${row.nomor}`}
                    </Text>
                    <Text className="text-[11px] text-muted-foreground mt-0.5">
                      Tersimpan sebagai Revisi Versi {activeManualVersionNum}
                    </Text>
                  </View>
                </View>
                <View className="flex-row flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={() => openFilePreview({ url: authFileUrl(activeManualFileId), title: `Penawaran v${activeManualVersionNum}` })}
                    className="h-8 px-2.5 flex-row items-center gap-1"
                  >
                    <FileText size={12} color={colors.primary} />
                    <Text className="text-xs font-medium">Buka File</Text>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={async () => {
                      try {
                        if (activeManualFileId) {
                          await api("DELETE", `/files/${activeManualFileId}`).catch(() => {});
                        }
                        await api("PATCH", `/quotations/${row.id}`, { fileId: null }).catch(() => {});
                        await patchRow("quotations", row.id, {
                          latestFileId: null,
                          latestFileName: null,
                          fileName: "",
                          fileUploaded: false,
                          fileStatus: "Belum diupload",
                        });
                        await reload();
                        await onRefresh?.();
                        toast("Dokumen penawaran berhasil dihapus");
                      } catch {
                        toast("Gagal menghapus dokumen", "danger");
                      }
                    }}
                    className="h-8 px-2.5 flex-row items-center gap-1 border-danger/40 hover:bg-danger/10"
                  >
                    <Trash2 size={12} color={colors.danger} />
                    <Text className="text-xs font-medium text-danger">Hapus File</Text>
                  </Button>
                </View>
              </View>
            ) : null}

            <FileUploader
              label={activeManualFileId ? "Ganti / Unggah File Revisi Baru (PDF / Excel)" : "Pilih atau Tarik File Dokumen Penawaran Manual (PDF / Excel)"}
              kind="dokumen"
              category="penawaran"
              onFilePicked={async (file) => {
                try {
                  const uploadedId = await uploadFile(file, "dokumen", "penawaran", { refType: "quotation", refId: row.id });
                  if (!uploadedId) throw new Error("Gagal mengunggah file ke server");

                  const targetVerNum = apiVersions.length === 0 || firstVersionClaimable ? 1 : nextVersionNum;
                  await api("POST", `/quotations/${row.id}/versions`, {
                    total: Number(row.total || row.nilai || 0),
                    ppn: Number(row.ppn || 0),
                    discount: Number(row.disc || 0),
                    pph: Number(row.pph || 0),
                    grandTotal: Number(row.totalAfterDisc || row.total || row.nilai || 0),
                    note: `Dokumen Penawaran Manual: ${file.name}`,
                    fileId: uploadedId,
                  });

                  await patchRow("quotations", row.id, {
                    fileUploaded: true,
                    fileName: file.name,
                    latestFileId: uploadedId,
                    latestFileName: file.name,
                    fileId: uploadedId,
                    status: "Draft",
                  });

                  await onRefresh?.();
                  await reload();
                  toast(`File "${file.name}" berhasil diunggah sebagai Versi ${targetVerNum}!`);
                } catch (e: any) {
                  toast(e?.message || "Gagal mengunggah file", "danger");
                }
              }}
            />
          </Panel>
        );
      })()}

      <Panel
        title="Riwayat Versi"
        subtitle="Revisi tidak menimpa versi lama. Setiap riwayat versi dapat diunduh dalam format Excel (.xlsx) drafting dan PDF resmi client."
        right={
          <Button size="sm" variant="outline" onPress={() => setRevisiOpen(true)} className="flex-row items-center gap-1">
            <Plus size={14} color={colors.text} />
            <Text className="text-xs">
              {apiVersions.length === 0 ? "Buat Versi 1" : `Buat Revisi (v${nextVersionNum})`}
            </Text>
          </Button>
        }
      >
        <View className="gap-2.5">
          {apiVersions.length === 0 ? (
            <View className="py-6 items-center justify-center">
              <Text className="text-sm text-muted-foreground text-center">
                Belum ada versi resmi penawaran. Klik &quot;Buat Versi 1&quot; atau simpan dari template untuk mendokumentasikan penawaran.
              </Text>
            </View>
          ) : (
            apiVersions.map((ver, i) => (
              <View
                key={ver.id || ver.v}
                className="bg-card border border-border/80 rounded-xl p-3 gap-2"
              >
                <View className="flex-row flex-wrap items-center justify-between gap-2">
                  <View className="flex-1 min-w-[140px]">
                    <View className="flex-row flex-wrap items-center gap-2">
                      <Text className="text-sm font-bold text-foreground">
                        Versi {ver.v}
                      </Text>
                      <StatusBadge status={ver.v === row.versi ? row.status : ((ver as any).status || "Ditolak")} />
                    </View>
                    <Text className="text-xs text-muted-foreground mt-0.5">
                      {ver.reason ? `${ver.reason} · ` : ""}{ver.date || "-"}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2 shrink-0">
                    <Text className="text-sm font-bold text-primary">
                      {rupiah(ver.totalAfterDisc || ver.total)}
                    </Text>
                    <Button
                      size="sm"
                      variant="ghost"
                      onPress={() => handleDeleteVersion(ver.id, ver.v)}
                      className="h-7 w-7 p-0 items-center justify-center text-danger hover:bg-danger/10"
                    >
                      <Trash2 size={13} color={colors.danger} />
                    </Button>
                  </View>
                </View>

              <View className="flex-row flex-wrap items-center gap-2 pt-1 border-t border-border/40">
                {ver.fileId ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onPress={() => {
                      openFilePreview({ url: authFileUrl(ver.fileId), fileName: ver.file || undefined, title: `Revisi v${ver.v}` });
                      toast(`Membuka dokumen v${ver.v}`);
                    }}
                    className="flex-row items-center gap-1.5 h-8 px-2.5 max-w-full bg-primary/10 border-primary"
                  >
                    <FileDown size={13} color={colors.primary} />
                    <Text className="text-xs font-semibold text-primary shrink" numberOfLines={1}>
                      Buka Dokumen Revisi {ver.file ? `(${ver.file})` : `(v${ver.v})`}
                    </Text>
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => {
                        downloadQuotationTemplate({
                          quotationId: row.id,
                          customer: row.customer,
                          lead: row.lead,
                          nomor: row.nomor,
                          signer: row.pemilik,
                        });
                        toast(`Mengunduh file Excel v${ver.v} (.xlsx)`);
                      }}
                      className="flex-row items-center gap-1 h-8 px-2.5"
                    >
                      <FileDown size={13} color={colors.text} />
                      <Text className="text-xs">Unduh Excel (.xlsx)</Text>
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => {
                        downloadQuotationPdf({
                          quotationId: row.id,
                          customer: row.customer,
                          lead: row.lead,
                          nomor: row.nomor,
                          signer: row.pemilik,
                        });
                        toast(`Mengunduh file PDF resmi v${ver.v}`);
                      }}
                      className="flex-row items-center gap-1 h-8 px-2.5"
                    >
                      <FileText size={13} color={colors.text} />
                      <Text className="text-xs">Unduh PDF (Client)</Text>
                    </Button>
                  </>
                )}
              </View>
            </View>
          )))}
        </View>
      </Panel>

      <Panel
        title="File & Bukti Pendukung (PDF Resmi untuk Client)"
        subtitle="Upload dokumen penawaran resmi berformat PDF untuk dikirimkan ke client (drafting internal menggunakan .xlsx di atas)."
        right={
          <Button
            size="sm"
            variant="outline"
            onPress={() => {
              downloadQuotationPdf({
                quotationId: row.id,
                customer: row.customer,
                lead: row.lead,
                nomor: row.nomor,
                signer: row.pemilik,
              });
              toast("Mengunduh PDF resmi penawaran dari sistem...");
            }}
            className="flex-row items-center gap-1"
          >
            <FileDown size={14} color={colors.text} />
            <Text className="text-xs">Export PDF Sistem</Text>
          </Button>
        }
      >
        <View className="gap-3">
          <FileUploader
            label="Upload File PDF Penawaran untuk Client"
            kind="dokumen"
            accept="application/pdf,.pdf"
            hint="Hanya file PDF (.pdf) untuk client, maksimal 15 MB"
            allowedExtensions={[".pdf"]}
            onFilePicked={async (file) => {
              try {
                const uploadedId = await uploadFile(file, "dokumen", "penawaran", { refType: "quotation", refId: row.id });
                if (!uploadedId) throw new Error("Gagal mengunggah file ke server");
                await onRefresh?.();
                await reload();
                toast(`File PDF "${file.name}" berhasil diunggah!`);
              } catch (e: any) {
                toast(e?.message || "Gagal mengunggah file PDF", "danger");
              }
            }}
          />

          {pdfFiles.length > 0 ? (
            <View className="gap-2 pt-2">
              <Text className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Daftar File PDF Terupload ({pdfFiles.length})
              </Text>
              {pdfFiles.map((f: any) => {
                const fileUrl = authFileUrl(f.id);
                return (
                  <View
                    key={f.id}
                    className="flex-row items-center justify-between p-3 rounded-xl border border-border/80 bg-card"
                  >
                    <View className="flex-1 mr-2">
                      <View className="flex-row items-center gap-1.5">
                        <FileText size={16} color={colors.primary} />
                        <Text className="text-xs font-medium text-foreground" numberOfLines={1}>
                          {f.originalName}
                        </Text>
                      </View>
                      <Text className="text-[11px] text-muted-foreground mt-0.5">
                        {f.size ? `${(f.size / 1024).toFixed(1)} KB` : "PDF"} · {f.createdAt ? String(f.createdAt).slice(0, 10) : ""}
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => openFilePreview({ url: fileUrl, fileName: f.originalName || f.name || undefined })}
                      >
                        <ExternalLink size={14} color={colors.primary} />
                        <Text className="text-xs text-primary font-medium">Buka</Text>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => handleDeletePdf(f.id, f.originalName)}
                      >
                        <Trash2 size={14} color={colors.danger} />
                      </Button>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : (
            <View className="p-3 rounded-xl border border-dashed border-border/80 items-center justify-center">
              <Text className="text-xs text-muted-foreground">
                Belum ada file PDF yang diunggah untuk penawaran ini.
              </Text>
            </View>
          )}
        </View>
      </Panel>

      {/* Panel Invoice & Penagihan (hanya tampil jika paket finance aktif) */}
      {hasFinance && user?.role !== "sales" ? (
      <Panel
        title="Faktur & Penagihan"
        subtitle="Kelola tagihan pembayaran untuk penawaran ini. Status pembayaran proyek akan otomatis sinkron."
        right={
          canCreateInvoice ? (
            <Button
              size="sm"
              onPress={openInvoiceModal}
              className="flex-row items-center gap-1"
            >
              <Plus size={14} color={colors.background} />
              <Text className="text-xs">Buat Faktur</Text>
            </Button>
          ) : undefined
        }
      >
        {quotationInvoices.length > 0 ? (
          <View className="gap-2.5">
            {quotationInvoices.map((inv: Row) => {
              const isPaid = inv.status === "Lunas";
              return (
                <View
                  key={inv.id}
                  className="bg-card border border-border/80 rounded-xl p-3 gap-2"
                >
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-2">
                      <Receipt size={16} color={colors.primary} />
                      <Text className="text-sm font-bold text-foreground">{inv.nomor}</Text>
                    </View>
                    <StatusBadge status={inv.status || "Belum dikirim"} />
                  </View>

                  <View className="flex-row items-center justify-between pt-1">
                    <View>
                      <Text className="text-[11px] text-muted-foreground">Total Tagihan</Text>
                      <Text className="text-xs font-semibold text-foreground">{rupiah(inv.total || inv.nilai || 0)}</Text>
                    </View>
                    <View>
                      <Text className="text-[11px] text-muted-foreground">Terbayar</Text>
                      <Text className={`text-xs font-semibold ${isPaid ? "text-success" : "text-foreground"}`}>
                        {rupiah(inv.terbayar || 0)}
                      </Text>
                    </View>
                    <View>
                      <Text className="text-[11px] text-muted-foreground">Proyek</Text>
                      <Text className="text-xs font-semibold text-primary" numberOfLines={1}>
                        {inv.project || relatedProject?.nama || "-"}
                      </Text>
                    </View>
                  </View>

                  <View className="flex-row items-center justify-end gap-2 pt-1 border-t border-border/40 mt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 px-2.5"
                      onPress={() => router.push(`/invoices/${inv.id}` as any)}
                    >
                      <Text className="text-xs">Buka Detail</Text>
                    </Button>
                    {!isPaid ? (
                      <Button
                        size="sm"
                        className="h-8 px-2.5 bg-success"
                        onPress={async () => {
                          const invItems = Array.isArray(inv.items) ? inv.items : [];
                          const outOfStockItems = invItems
                            .map((it: any) => ({
                              it,
                              stock: getItemAvailableStock(it, data.products, data.serials, data.stockSummary),
                            }))
                            .filter((res: any) => res.stock.isOutOfStock);

                          if (outOfStockItems.length > 0) {
                            const names = outOfStockItems.map((o: any) => o.it.item).join(", ");
                            const confirmProceed = typeof window !== "undefined"
                              ? window.confirm(`Peringatan: Stok barang di gudang kosong / tidak mencukupi untuk item berikut:\n- ${names}\n\nApakah Anda tetap ingin menandai invoice ini sebagai Lunas?`)
                              : true;
                            if (!confirmProceed) return;
                          }

                          try {
                            await setStatus("invoices", String(inv.id), "Lunas");
                            toast(`Invoice ${inv.nomor} berhasil dilunasi & status Project tersinkronkan!`);
                          } catch {
                            toast("Gagal mengubah status faktur", "danger");
                          }
                        }}
                      >
                        <Check size={13} color="#ffffff" />
                        <Text className="text-xs text-white font-medium ml-1">Jadikan Lunas</Text>
                      </Button>
                    ) : (
                      <View className="flex-row items-center gap-1 px-2 py-1 bg-success/15 rounded-md">
                        <CheckCircle2 size={13} color={colors.success} />
                        <Text className="text-xs text-success font-semibold">Lunas</Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <View className="gap-2 py-2">
            <Text className="text-xs text-muted-foreground leading-relaxed">
              Belum ada invoice yang dibuat untuk penawaran ini.
            </Text>
            {canCreateInvoice ? (
              <Button
                size="sm"
                variant="outline"
                onPress={openInvoiceModal}
                className="self-start flex-row items-center gap-1.5 mt-1"
              >
                <Receipt size={14} color={colors.text} />
                <Text className="text-xs">Buat Faktur untuk Penawaran Ini</Text>
              </Button>
            ) : null}
          </View>
        )}
      </Panel>
      ) : null}

      {/* Modal Buat Revisi Baru */}
      <Dialog open={revisiOpen} onOpenChange={setRevisiOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Buat Revisi Penawaran (Versi {nextVersionNum})</DialogTitle>
          </DialogHeader>
          <View className="gap-3 py-2">
            <Text className="text-xs text-muted-foreground">
              Membuat draf revisi baru untuk penawaran ini. Versi lama ({row.versi}) akan tetap tersimpan sebagai arsip.
            </Text>
            <View className="gap-1">
              <Text className="text-xs text-muted-foreground">Alasan / Catatan Revisi</Text>
              <Input
                value={revisiReason}
                onChangeText={setRevisiReason}
                placeholder="Contoh: Permintaan potongan harga / penambahan perangkat"
              />
            </View>

            <View className="bg-panel border-border/60 rounded-lg border p-3 gap-1.5">
              <View className="flex-row justify-between">
                <Text className="text-xs text-muted-foreground">Total Nilai Sebelum PPN:</Text>
                <Text className="text-xs font-semibold text-foreground">{rupiah(totNum)}</Text>
              </View>
              {discNum > 0 ? (
                <View className="flex-row justify-between">
                  <Text className="text-xs text-muted-foreground">Diskon:</Text>
                  <Text className="text-xs font-semibold text-danger">- {rupiah(discNum)}</Text>
                </View>
              ) : null}
              <View className="flex-row justify-between">
                <Text className="text-xs text-muted-foreground">Skema PPN:</Text>
                <Text className="text-xs font-medium text-foreground">
                  {ppnMode === "exclude"
                    ? `Exclude PPN (11%): +${rupiah(row.ppn ?? Math.round(netBeforeTax * 0.11))}`
                    : ppnMode === "include"
                    ? `Include PPN (Sudah Termasuk ${rupiah(row.ppn ?? Math.max(0, netBeforeTax - Math.round(netBeforeTax / 1.11)))})`
                    : "Tanpa PPN (Rp 0)"}
                </Text>
              </View>
              {totalItemsPph > 0 ? (
                <View className="flex-row justify-between">
                  <Text className="text-xs text-muted-foreground">PPh dipotong customer saat bayar:</Text>
                  <Text className="text-xs font-semibold text-muted-foreground">{rupiah(totalItemsPph)}</Text>
                </View>
              ) : null}
              <View className="flex-row justify-between border-t border-border/40 pt-1.5 mt-0.5">
                <Text className="text-xs font-bold text-foreground">Total Harga Penawaran:</Text>
                <Text className="text-sm font-bold text-primary">
                  {rupiah(calcTotalAfterDisc)}
                </Text>
              </View>
            </View>

            <FileUploader
              label="Upload File Revisi Baru (PDF / Excel)"
              kind="dokumen"
              category="penawaran"
              autoFlush
              onUploaded={(id) => setRevisiFileId(id)}
            />
          </View>
          <DialogFooter>
            <Button variant="outline" onPress={() => setRevisiOpen(false)}>
              <Text>Batal</Text>
            </Button>
            <Button onPress={handleCreateRevision}>
              <Text>Rilis Versi {nextVersionNum}</Text>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Buat Invoice dari Penawaran */}
      <CreateInvoiceDialog
        open={invModalOpen}
        onOpenChange={setInvModalOpen}
        initialQuotation={row}
        onSuccess={onRefresh}
      />
    </>
  );
}
