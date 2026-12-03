import * as React from "react";
import { View, ScrollView, Image, Pressable } from "react-native";
import { FileDown, Plus, Trash2, Edit3, Eye, Package } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Panel } from "@/components/akuntra/basics";
import { StatusBadge } from "@/components/akuntra/status-badge";
import { SearchableSelect } from "@/components/akuntra/dialogs";
import { SerialItemPickerModal } from "@/components/akuntra/serial-item-picker";
import { colors } from "@/tokens";
import { rupiah, formatDecimalId, parseDecimalId } from "@/lib/format";
import { type Row } from "@/constants/modules";
import { type QuotationItem } from "@/modules/quotation/types";
import { downloadQuotationTemplate, downloadQuotationPdf } from "@/modules/quotation/quotation-files";
import { QuotationPreviewModal } from "@/modules/quotation/quotation-preview-modal";
import { DocumentGeneratorModal } from "@/modules/shared/document-generator-modal";
import { FileUploader } from "@/components/akuntra/file-uploader";
import { apiBase, authFileUrl } from "@/services/api";
import { useApp } from "@/store/app-store";
import {
  type PphMode,
  PPH_MODE_OPTIONS,
  pphRateFor,
  pphModeToTipe,
  calcItemPph,
} from "./lib";

export function QuotationTemplateGenerator({
  row,
  totNum,
  calcPpn,
  calcTotalAfterDisc,
  discNum,
  onUpdateItems,
}: {
  row: Row;
  totNum: number;
  calcPpn: number;
  calcTotalAfterDisc: number;
  discNum: number;
  onUpdateItems: (
    items: QuotationItem[],
    newTotal: number,
    meta?: {
      subject?: string;
      intro?: string;
      notesList?: string[];
      city?: string;
      kopText?: string;
      kopLogoUrl?: string;
      customerAddress?: string;
      signerName?: string;
      signerTitle?: string;
    },
    shouldDownload?: boolean,
    asVersion?: boolean,
  ) => Promise<void> | void;
}) {
  const { data, toast, companyProfile, isPackageEnabled } = useApp();
  const hasSupplyChain = isPackageEnabled("supply_chain");
  const defaultKopFromProfile = React.useMemo(() => {
    return [
      companyProfile.name,
      companyProfile.tagline,
      companyProfile.address,
      companyProfile.phone ? `Telp: ${companyProfile.phone}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }, [companyProfile]);
  const defaultLogoFromProfile = React.useMemo(() => {
    return companyProfile.logoFileId ? authFileUrl(companyProfile.logoFileId) : "";
  }, [companyProfile.logoFileId]);

  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [docGenOpen, setDocGenOpen] = React.useState(false);
  const [editItemsOpen, setEditItemsOpen] = React.useState(false);
  const [pickerOpen, setPickerOpen] = React.useState(false);

  const [items, setItems] = React.useState<QuotationItem[]>(row.items && row.items.length ? row.items : []);
  const [priceDrafts, setPriceDrafts] = React.useState<Record<string, string>>({});
  const [kopText, setKopText] = React.useState<string>(row.kopText || defaultKopFromProfile);
  const [kopLogoUrl, setKopLogoUrl] = React.useState<string>((row as any).kopLogoUrl || defaultLogoFromProfile);
  const [city, setCity] = React.useState<string>(row.city || companyProfile.city || "Bekasi");
  const [customerAddress, setCustomerAddress] = React.useState<string>(row.customerAddress || "");
  const [subject, setSubject] = React.useState<string>(
    row.subject || `Penawaran Pengadaan Barang & Jasa Instalasi (${row.lead || "-"})`,
  );
  const [intro, setIntro] = React.useState<string>(
    row.intro || "Sesuai permintaan Bapak / Ibu sebelumnya, berikut penawaran dari kami terkait pengadaan Barang & Jasa Instalasi :",
  );
  const [signerName, setSignerName] = React.useState<string>(row.signerName || row.pemilik || companyProfile.signatoryName || "");
  const [signerTitle, setSignerTitle] = React.useState<string>(row.signerTitle || companyProfile.signatoryTitle || "Sales Engineer");
  const [notesText, setNotesText] = React.useState<string>(
    Array.isArray(row.notesList) && row.notesList.length > 0
      ? row.notesList.join("\n")
      : [
          "Penawaran ini berlaku 1 bulan",
          "Penambahan material/jasa dikenakan harga sesuai nilai jual material/jasa tersebut",
          "Garansi perangkat 1 Tahun Harddisk dan PSU 6 Bulan Instalasi 3 Bulan",
        ].join("\n"),
  );

  const products = (data.products ?? []) as any[];

  // New item inputs
  const [newItemName, setNewItemName] = React.useState("");
  const [newItemQty, setNewItemQty] = React.useState("1");
  const [newItemSatuan, setNewItemSatuan] = React.useState("Unit");
  const [newItemHarga, setNewItemHarga] = React.useState("");
  const [newItemPphMode, setNewItemPphMode] = React.useState<PphMode>("none");

  const handleSelectProduct = (val: string) => {
    const clean = (val.split(" (")[0] ?? val).trim();
    const found = products.find(
      (p) => `${p.nama} (${p.sku})` === val || p.nama === clean || p.sku === clean,
    );
    if (found) {
      setNewItemName(found.nama || clean);
      setNewItemSatuan(found.satuan || "Unit");
      const rawPrice = found.hargaBeli ?? found.purchasePrice ?? found.price ?? found.harga ?? 0;
      setNewItemHarga(Number(rawPrice) > 0 ? formatDecimalId(Number(rawPrice)) : "");
      if (found.type === "JASA") {
        setNewItemPphMode("pph23");
      }
    } else {
      setNewItemName(val);
    }
  };

  const itemsTotal = items.length > 0 ? items.reduce((acc, curr) => acc + curr.qty * curr.harga, 0) : totNum;
  const isIncludePpn = row.tipePpn === "Include PPN (Sudah termasuk)" || row.ppnMode === "include";
  const isNoPpn = row.tipePpn === "No PPN (Tanpa PPN)" || row.ppnMode === "none" || (row.ppn === 0 && (row.disc > 0 || (row.total || 0) > 0));
  const netBeforeTax = Math.max(0, itemsTotal - discNum);
  const activePpn = isNoPpn || isIncludePpn ? 0 : Math.round(netBeforeTax * 0.11);
  const itemsPph = items.reduce((acc, curr) => acc + calcItemPph(curr), 0);
  const activePph = items.length > 0 ? itemsPph : Number(row.pph || 0);
  const activeGrandTotal = Math.max(0, (isIncludePpn || isNoPpn ? netBeforeTax : netBeforeTax + activePpn) - activePph);
  const parsedNotes = notesText
    .split("\n")
    .map((s) => s.trim().replace(/^\d+\.\s*/, ""))
    .filter(Boolean);

  function addItem() {
    if (!newItemName.trim()) return;
    const m = newItemName.match(/\(SN:\s*([^\)]+)\)/i);
    const sn = m?.[1]?.trim() || null;
    if (sn) {
      const isDuplicate = items.some((it) => {
        if (Array.isArray(it.serialNumbers) && it.serialNumbers.some((s) => String(s).trim().toUpperCase() === sn.toUpperCase())) return true;
        const itM = String(it.item).match(/\(SN:\s*([^\)]+)\)/i);
        return itM?.[1]?.trim().toUpperCase() === sn.toUpperCase();
      });
      if (isDuplicate) {
        toast(`Barang/item dengan SN (${sn}) sudah ada di penawaran!`, "danger");
        return;
      }
    }
    const q = Number(newItemQty) || 1;
    const h = parseDecimalId(newItemHarga);
    const pphMode = newItemPphMode;
    const updated: QuotationItem[] = [
      ...items,
      {
        id: String(Date.now()),
        item: newItemName.trim(),
        qty: q,
        satuan: newItemSatuan.trim() || "Unit",
        harga: h,
        kind: newItemName.toLowerCase().includes("jasa") || newItemName.toLowerCase().includes("instalasi") ? "SERVICE" : "GOODS",
        pphMode,
        tipePph: pphModeToTipe(pphMode),
      },
    ];
    setItems(updated);
    setNewItemName("");
    setNewItemQty("1");
    setNewItemHarga("");
    setNewItemPphMode("none");
  }

  function updateItemField(id: string, patch: Partial<QuotationItem>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function removeItem(id: string) {
    setItems(items.filter((it) => it.id !== id));
  }

  async function handleSaveItems(shouldDownload = false, asVersion = false) {
    const total = items.reduce((acc, curr) => acc + curr.qty * curr.harga, 0);
    await onUpdateItems(
      items,
      total,
      {
        subject,
        intro,
        notesList: parsedNotes,
        city,
        kopText,
        kopLogoUrl,
        customerAddress,
        signerName,
        signerTitle,
        pph: activePph,
      } as any,
      shouldDownload,
      asVersion,
    );
    setEditItemsOpen(false);
  }
  return (
    <>
      <DocumentGeneratorModal
        open={docGenOpen}
        onOpenChange={setDocGenOpen}
        persistDraftKey={`akuntra.doc-draft.penawaran.${row.id}`}
        initialPayload={{
          docType: "penawaran",
          docNumber: row.nomor || `QT/${row.id}`,
          dateText: row.tanggal || undefined,
          city: city || companyProfile?.city || "Bekasi",
          subject: subject || `Penawaran Harga ${row.lead || ""}`.trim(),
          intro: intro || undefined,
          partyLeft: {
            company: row.customer || "",
            address: customerAddress || "",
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
          discount: Math.max(0, Number(discNum) || 0),
          ppnRate: row.ppnMode === "none" ? 0 : 11,
          ppnIncluded: row.ppnMode === "include",
          pphAmount: Number(activePph) || 0,
          notes: notesText.split("\n").map((s) => s.trim()).filter(Boolean),
          signatures: [
            {
              heading: "Hormat kami",
              name: signerName || row.pemilik || "",
              title: signerTitle || "",
              company: companyProfile?.name || "CV. GHINA MULTI PRIMA",
            },
          ],
        }}
      />
      <Panel
        title="Rincian Item & Generator Template Penawaran (.xlsx / .pdf)"
        subtitle="Sales dapat mengubah seluruh isi template penawaran (kop surat, tujuan, kota, notes, item, dan penandatangan). File Excel & PDF akan otomatis tersinkronisasi."
      >
        <View className="gap-3">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <View>
              <Text className="text-xs text-muted-foreground">Jumlah Item / Jasa Terdaftar</Text>
              <Text className="text-sm font-semibold">
                {items.length} Baris Item · Total Item: {rupiah(itemsTotal)}
              </Text>
            </View>
            <View className="flex-row flex-wrap gap-2">
              <Button size="sm" onPress={() => setDocGenOpen(true)}>
                <FileDown size={14} color="#fff" />
                <Text className="text-xs text-white font-semibold">Generate Dokumen</Text>
              </Button>
              <Button variant="outline" size="sm" onPress={() => setEditItemsOpen(true)}>
                <Edit3 size={14} color={colors.text} />
                <Text className="text-xs">Edit Template & Item</Text>
              </Button>
              <Button variant="outline" size="sm" onPress={() => setPreviewOpen(true)}>
                <Eye size={14} color={colors.text} />
                <Text className="text-xs">Preview Surat</Text>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onPress={() => {
                  downloadQuotationPdf({
                    quotationId: row.id,
                    customer: row.customer,
                    lead: row.lead,
                    nomor: row.nomor,
                    signer: signerName || row.pemilik,
                  });
                }}
              >
                <FileDown size={14} color={colors.text} />
                <Text className="text-xs">Download PDF</Text>
              </Button>
              <Button
                size="sm"
                onPress={() => {
                  downloadQuotationTemplate({
                    quotationId: row.id,
                    customer: row.customer,
                    lead: row.lead,
                    nomor: row.nomor,
                    signer: signerName || row.pemilik,
                  });
                }}
              >
                <FileDown size={14} color={colors.background} />
                <Text className="text-xs">Download Excel (.xlsx)</Text>
              </Button>
            </View>
          </View>

          {/* Tabel ringkas item yang ada sekarang */}
          {items.length > 0 ? (
            <View className="border-border/80 rounded-xl border overflow-hidden mt-1">
              <View className="bg-panel border-border/80 flex-row border-b py-2 px-3">
                <Text className="w-8 text-[11px] font-bold">No</Text>
                <Text className="flex-1 text-[11px] font-bold">Item / Jasa</Text>
                <Text className="w-16 text-[11px] font-bold text-center">QTY</Text>
                <Text className="w-24 text-[11px] font-bold text-right">Harga</Text>
                <Text className="w-28 text-[11px] font-bold text-right">Total</Text>
              </View>
              {items.map((it, idx) => (
                <View key={it.id || idx} className="border-border/50 flex-row items-center border-b py-2 px-3">
                  <Text className="w-8 text-xs text-muted-foreground">{idx + 1}</Text>
                  <View className="flex-1 pr-2">
                    <Text className="text-xs font-medium">{it.item}</Text>
                    <View className="flex-row flex-wrap items-center gap-1.5 mt-0.5">
                      {it.kind === "SERVICE" ? (
                        <Text className="text-[10px] text-muted-foreground">[Jasa / Non-Barang]</Text>
                      ) : it.sku ? (
                        <Text className="text-[10px] text-primary font-mono">[{it.sku}]</Text>
                      ) : null}
                      {Array.isArray(it.serialNumbers) && it.serialNumbers.length > 0 ? (
                        <Text className="text-[10px] font-mono font-semibold text-emerald-500">
                          SN: {it.serialNumbers.join(", ")}
                        </Text>
                      ) : null}
                      {it.outOfStockAutoSwap ? (
                        <Text className="text-[10px] font-bold text-rose-500">
                          [Konflik Stok SN - Menunggu PR Darurat]
                        </Text>
                      ) : null}
                      {calcItemPph(it) > 0 ? (
                        <Text className="text-[10px] text-danger font-medium">
                          [{pphModeToTipe(it.pphMode || "none")}: -{rupiah(calcItemPph(it))}]
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <Text className="w-16 text-xs text-center">
                    {it.qty} {it.satuan}
                  </Text>
                  <Text className="w-24 text-xs text-right">{rupiah(it.harga)}</Text>
                  <Text className="w-28 text-xs font-semibold text-primary text-right">{rupiah(it.qty * it.harga)}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View className="bg-panel/60 border-border/60 rounded-xl border p-3">
              <Text className="text-xs text-muted-foreground">
                Belum ada rincian item per baris. Klik <b>Edit Template & Item</b> untuk mengubah kop surat, tujuan, item, dan ketentuan penawaran di aplikasi.
              </Text>
            </View>
          )}
        </View>
      </Panel>

      {/* Modal Kelola Template & Item Penawaran */}
      <Dialog open={editItemsOpen} onOpenChange={setEditItemsOpen}>
        <DialogContent className="sm:max-w-xl md:max-w-3xl max-h-[92vh]">
          <DialogHeader>
            <DialogTitle>Ubah Seluruh Template & Isi Penawaran</DialogTitle>
          </DialogHeader>
          <ScrollView style={{ maxHeight: 540 }} contentContainerClassName="gap-4 pr-1">
            {/* 1. KOP SURAT & LOKASI */}
            <View className="bg-panel/70 border-border/70 rounded-xl border p-3.5 gap-3">
              <Text className="text-xs font-bold text-primary uppercase tracking-wide">1. Kop Surat & Lokasi</Text>
              <View className="gap-1.5">
                <Text className="text-xs font-semibold">Teks Kop Surat (Perusahaan / Alamat / Header)</Text>
                <Textarea
                  value={kopText}
                  onChangeText={setKopText}
                  placeholder="Contoh: PT GHINA MULTI PRIMA | CCTV & IT Solutions | Telp: 021-22843608 (Kosongkan jika memakai header default)"
                />
              </View>
              <View className="gap-1.5">
                <Text className="text-xs font-semibold">Gambar / Logo Kop Surat (PNG / JPG)</Text>
                <FileUploader
                  label="Pilih File Gambar Logo Kop Surat"
                  kind="foto"
                  category="kop-logo"
                  onUploaded={(fId) => {
                    setKopLogoUrl(authFileUrl(fId));
                  }}
                  autoFlush
                />
                {kopLogoUrl ? (
                  <View className="flex-row items-center gap-2 mt-1 p-2 bg-card rounded-lg border border-border">
                    <Image source={{ uri: kopLogoUrl }} style={{ width: 80, height: 35, resizeMode: "contain" }} />
                    <Text className="text-xs text-muted-foreground flex-1" numberOfLines={1}>Logo kop surat aktif</Text>
                    <Button size="sm" variant="outline" onPress={() => setKopLogoUrl("")} className="h-7 px-2">
                      <Text className="text-[11px] text-danger">Hapus</Text>
                    </Button>
                  </View>
                ) : null}
              </View>
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Text className="text-xs font-semibold">Kota Dokumen</Text>
                  <Input value={city} onChangeText={setCity} placeholder="Bekasi" />
                </View>
                <View className="flex-1">
                  <Text className="text-xs font-semibold">Tujuan / Alamat Pelanggan</Text>
                  <Input
                    value={customerAddress}
                    onChangeText={setCustomerAddress}
                    placeholder="Di Tempat (atau alamat pelanggan)"
                  />
                </View>
              </View>
            </View>

            {/* 2. SUBJECT & PEMBUKA */}
            <View className="bg-panel/70 border-border/70 rounded-xl border p-3.5 gap-3">
              <Text className="text-xs font-bold text-primary uppercase tracking-wide">2. Perihal & Kalimat Pembuka</Text>
              <View className="gap-1.5">
                <Text className="text-xs font-semibold">Subject / Perihal Surat</Text>
                <Input
                  value={subject}
                  onChangeText={setSubject}
                  placeholder="Penawaran Pengadaan Barang & Jasa Instalasi"
                />
              </View>
              <View className="gap-1.5">
                <Text className="text-xs font-semibold">Kalimat Pembuka (Intro)</Text>
                <Textarea
                  value={intro}
                  onChangeText={setIntro}
                  placeholder="Sesuai permintaan Bapak / Ibu sebelumnya, berikut penawaran dari kami terkait pengadaan Barang & Jasa Instalasi :"
                />
              </View>
            </View>

            {/* 3. ITEM & JASA */}
            <View className="bg-panel/70 border-border/70 rounded-xl border p-3.5 gap-3">
              <View className="flex-row items-center justify-between flex-wrap gap-2">
                <Text className="text-xs font-bold text-primary uppercase tracking-wide">3. Rincian Item / Jasa</Text>
                {hasSupplyChain ? (
                  <Button size="sm" onPress={() => setPickerOpen(true)}>
                    <Package size={14} color={colors.background} />
                    <Text className="text-xs">+ Pilih dari Stok & SN / Jasa</Text>
                  </Button>
                ) : null}
              </View>
              <View className="bg-card border-border/80 rounded-xl border p-3 gap-2">
                <Text className="text-xs font-semibold">Tambah Cepat Teks / Jasa (Non-Barang)</Text>
                {products.length > 0 && (
                  <View className="mb-1">
                    <SearchableSelect
                      value={newItemName ? (products.find((p) => p.nama === newItemName) ? `${newItemName} (${products.find((p) => p.nama === newItemName)?.sku})` : newItemName) : ""}
                      options={products.map((p) => `${p.nama} (${p.sku})`)}
                      onChange={handleSelectProduct}
                      placeholder={hasSupplyChain ? "Pilih cepat dari Master Stok / Jasa..." : "Pilih cepat dari Katalog Produk / Jasa..."}
                    />
                  </View>
                )}
                <View className="flex-row flex-wrap gap-2">
                  <View className="flex-1 min-w-[180px]">
                    <Input
                      value={newItemName}
                      onChangeText={setNewItemName}
                      placeholder="Nama item / jasa (misal: HDD 1TB Surveillance)"
                    />
                  </View>
                  <View className="w-16">
                    <Input value={newItemQty} onChangeText={setNewItemQty} keyboardType="numeric" placeholder="Qty" />
                  </View>
                  <View className="w-20">
                    <Input value={newItemSatuan} onChangeText={setNewItemSatuan} placeholder="Unit/Lot" />
                  </View>
                  <View className="flex-1 min-w-[140px]">
                    <Input
                      value={newItemHarga}
                      onChangeText={(v) => setNewItemHarga(formatDecimalId(v))}
                      keyboardType="numeric"
                      placeholder="Harga Satuan (Rp)"
                    />
                  </View>
                  <Button size="sm" onPress={addItem} className="self-end">
                    <Plus size={15} color={colors.background} />
                    <Text className="text-xs">Tambah</Text>
                  </Button>
                </View>

                {/* Selector PPh New Item */}
                <View className="flex-row items-center gap-1.5 flex-wrap pt-1">
                  <Text className="text-[10px] text-muted-foreground mr-1">Tarif PPh Item:</Text>
                  {PPH_MODE_OPTIONS.map((opt) => (
                    <Pressable
                      key={opt.id}
                      onPress={() => setNewItemPphMode(opt.id)}
                      className={`px-2 py-0.5 rounded border ${
                        newItemPphMode === opt.id ? "bg-primary/10 border-primary" : "bg-muted/40 border-border/60"
                      }`}
                    >
                      <Text className={`text-[10px] ${newItemPphMode === opt.id ? "text-primary font-bold" : "text-muted-foreground"}`}>
                        {opt.id === "none" ? "Non-PPh" : opt.label.split(" ")[0]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View className="gap-2">
                <Text className="text-xs font-semibold">Daftar Item ({items.length} Baris)</Text>
                {items.map((it, idx) => (
                  <View
                    key={it.id || idx}
                    className="bg-card border-border/60 flex-row flex-wrap items-center gap-2 rounded-lg border p-2.5"
                  >
                    <Text className="w-5 text-xs font-semibold">{idx + 1}.</Text>
                    <View className="flex-1 min-w-[150px] gap-1">
                      <Input
                        value={it.item}
                        onChangeText={(v) => updateItemField(it.id, { item: v })}
                        placeholder="Nama Item"
                      />
                      {Array.isArray(it.serialNumbers) && it.serialNumbers.length > 0 ? (
                        <View className="flex-row flex-wrap items-center gap-1">
                          <StatusBadge status={`SN: ${it.serialNumbers.join(", ")}`} />
                        </View>
                      ) : it.kind === "SERVICE" ? (
                        <Text className="text-[10px] text-muted-foreground">Jasa / Non-Barang</Text>
                      ) : null}
                    </View>
                    <View className="w-16">
                      <Input
                        value={String(it.qty)}
                        onChangeText={(v) => updateItemField(it.id, { qty: Number(v.replace(/\D/g, "")) || 0 })}
                        keyboardType="numeric"
                        placeholder="Qty"
                      />
                    </View>
                    <View className="w-20">
                      <Input
                        value={it.satuan}
                        onChangeText={(v) => updateItemField(it.id, { satuan: v })}
                        placeholder="Satuan"
                      />
                    </View>
                    <View className="w-28">
                      <Input
                        value={priceDrafts[it.id] !== undefined ? priceDrafts[it.id] : (it.harga ? formatDecimalId(it.harga) : "")}
                        onChangeText={(v) => {
                          const formatted = formatDecimalId(v);
                          setPriceDrafts((prev) => ({ ...prev, [it.id]: formatted }));
                          updateItemField(it.id, { harga: parseDecimalId(formatted) });
                        }}
                        keyboardType="decimal-pad"
                        placeholder="Harga"
                      />
                    </View>
                    <Text className="w-24 text-xs font-semibold text-primary text-right">
                      {rupiah(it.qty * it.harga)}
                    </Text>
                    <Button variant="ghost" size="sm" onPress={() => removeItem(it.id)}>
                      <Trash2 size={14} color={colors.danger} />
                    </Button>

                    {/* Selector PPh Per-Item */}
                    <View className="w-full flex-row items-center gap-1 flex-wrap pl-6 mt-1 pt-1 border-t border-border/30">
                      <Text className="text-[10px] text-muted-foreground mr-1">PPh Item:</Text>
                      {PPH_MODE_OPTIONS.map((opt) => {
                        const active = (it.pphMode || "none") === opt.id;
                        return (
                          <Pressable
                            key={opt.id}
                            onPress={() => updateItemField(it.id, { pphMode: opt.id, tipePph: opt.label })}
                            className={`px-2 py-0.5 rounded border ${
                              active ? "bg-primary/10 border-primary" : "bg-muted/40 border-border/60"
                            }`}
                          >
                            <Text className={`text-[10px] ${active ? "text-primary font-bold" : "text-muted-foreground"}`}>
                              {opt.id === "none" ? "Non-PPh" : opt.label.split(" ")[0]}
                            </Text>
                          </Pressable>
                        );
                      })}
                      {calcItemPph(it) > 0 ? (
                        <Text className="text-[10px] text-danger font-medium ml-1">
                          (Dipotong PPh: -{rupiah(calcItemPph(it))})
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            </View>

            {/* 4. NOTES & SYARAT KETENTUAN */}
            <View className="bg-panel/70 border-border/70 rounded-xl border p-3.5 gap-2">
              <Text className="text-xs font-bold text-primary uppercase tracking-wide">4. Notes / Syarat & Ketentuan</Text>
              <Text className="text-[11px] text-muted-foreground">Tuliskan tiap poin per baris baru (1 baris = 1 poin nomor otomatis di surat penawaran).</Text>
              <Textarea
                value={notesText}
                onChangeText={setNotesText}
                placeholder="Penawaran ini berlaku 1 bulan&#10;Penambahan material/jasa dikenakan harga sesuai nilai jual...&#10;Garansi perangkat 1 Tahun..."
              />
            </View>

            {/* 5. TTD & PENANDATANGAN */}
            <View className="bg-panel/70 border-border/70 rounded-xl border p-3.5 gap-2.5">
              <Text className="text-xs font-bold text-primary uppercase tracking-wide">5. Penandatangan (TTD)</Text>
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Text className="text-xs font-semibold">Nama Penandatangan (Sales / PIC)</Text>
                  <Input
                    value={signerName}
                    onChangeText={setSignerName}
                    placeholder="Nama Sales"
                  />
                </View>
                <View className="flex-1">
                  <Text className="text-xs font-semibold">Jabatan / Gelar</Text>
                  <Input
                    value={signerTitle}
                    onChangeText={setSignerTitle}
                    placeholder="Sales Engineer / Account Manager"
                  />
                </View>
              </View>
            </View>

            {/* KALKULASI */}
            <View className="bg-panel border-border/50 gap-1 rounded-lg border p-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-xs text-muted-foreground">SUBTOTAL ITEM:</Text>
                <Text className="text-xs font-semibold">{rupiah(itemsTotal)}</Text>
              </View>
              {discNum > 0 ? (
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs text-muted-foreground">DISC:</Text>
                  <Text className="text-xs font-semibold text-danger">- {rupiah(discNum)}</Text>
                </View>
              ) : null}
              <View className="flex-row items-center justify-between">
                <Text className="text-xs text-muted-foreground">
                  {isIncludePpn ? "PPN (Sudah Termasuk):" : isNoPpn ? "PPN (Tanpa PPN):" : "PPN (11%):"}
                </Text>
                <Text className="text-xs font-semibold">
                  {isIncludePpn ? "Included" : isNoPpn ? "Rp 0" : rupiah(activePpn)}
                </Text>
              </View>
              {activePph > 0 ? (
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs text-muted-foreground">
                    {`PPh (${row.tipePph || "Dipotong"}):`}
                  </Text>
                  <Text className="text-xs font-semibold text-danger">
                    - {rupiah(activePph)}
                  </Text>
                </View>
              ) : null}
              <View className="flex-row items-center justify-between pt-1 border-t border-border/50">
                <Text className="text-xs font-bold">GRAND TOTAL:</Text>
                <Text className="text-sm font-bold text-primary">
                  {rupiah(activeGrandTotal)}
                </Text>
              </View>
            </View>
          </ScrollView>
          <DialogFooter className="flex-row flex-wrap gap-2">
            <Button variant="outline" onPress={() => setEditItemsOpen(false)}>
              <Text>Batal</Text>
            </Button>
            <Button variant="outline" onPress={() => handleSaveItems(false, false)}>
              <Text>Simpan Template & Data</Text>
            </Button>
            <Button variant="outline" onPress={() => handleSaveItems(false, true)} className="flex-row items-center gap-1.5">
              <Plus size={14} color={colors.text} />
              <Text>Simpan & Jadikan Versi Baru</Text>
            </Button>
            <Button onPress={() => handleSaveItems(true, false)} className="flex-row items-center gap-1.5">
              <FileDown size={15} color={colors.background} />
              <Text>Simpan & Download Excel (.xlsx)</Text>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Preview Template Resmi */}
      <QuotationPreviewModal
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        row={row}
        items={items}
        calcPpn={activePpn}
        discNum={discNum}
        itemsTotal={itemsTotal}
        subject={subject}
        intro={intro}
        notesList={parsedNotes}
        city={city}
        kopText={kopText}
        kopLogoUrl={kopLogoUrl}
        customerAddress={customerAddress}
        signerName={signerName}
        signerTitle={signerTitle}
        onSave={async () => {
          await onUpdateItems(
            items,
            itemsTotal,
            {
              subject,
              intro,
              notesList: parsedNotes,
              city,
              kopText,
              kopLogoUrl,
              customerAddress,
              signerName,
              signerTitle,
            },
            true,
          );
          setPreviewOpen(false);
        }}
      />

      <SerialItemPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        currentQuotationId={row.id}
        existingItems={items}
        onAddItems={(newItems) => {
          const existingSnSet = new Set<string>();
          items.forEach((it) => {
            if (Array.isArray(it.serialNumbers)) it.serialNumbers.forEach((s) => existingSnSet.add(String(s).trim().toUpperCase()));
            const snVal = String(it.item).match(/\(SN:\s*([^\)]+)\)/i)?.[1]?.trim();
            if (snVal) existingSnSet.add(snVal.toUpperCase());
          });
          const valid: QuotationItem[] = [];
          const duplicates: string[] = [];
          newItems.forEach((it) => {
            const snList: string[] = [];
            if (Array.isArray(it.serialNumbers)) it.serialNumbers.forEach((s) => snList.push(String(s).trim().toUpperCase()));
            const snVal = String(it.item).match(/\(SN:\s*([^\)]+)\)/i)?.[1]?.trim();
            if (snVal) snList.push(snVal.toUpperCase());
            const hasDup = snList.some((s) => existingSnSet.has(s));
            if (hasDup) {
              duplicates.push(snList.join(", "));
            } else {
              snList.forEach((s) => existingSnSet.add(s));
              valid.push(it);
            }
          });
          if (duplicates.length > 0) {
            toast(`Barang/item dengan SN (${duplicates.join(", ")}) sudah ada di penawaran`, "danger");
          }
          if (valid.length > 0) {
            setItems((prev) => [...prev, ...valid]);
          }
        }}
      />
    </>
  );
}
