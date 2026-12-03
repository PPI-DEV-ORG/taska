import * as React from "react";
import { View, ScrollView, Image, Pressable, Platform } from "react-native";
import { Building2, FileText, Trash2, RotateCcw, CheckCircle2 } from "lucide-react-native";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/text";
import { FormField } from "@/components/akuntra/basics";
import { FileUploader } from "@/components/akuntra/file-uploader";
import { useApp } from "@/store/app-store";
import { apiBase, uploadFile, authFileUrl, downloadDocumentTemplateExcel, getTemplateNotes, updateTemplateNotes, type GeneratedDocType } from "@/services/api";
import { colors } from "@/tokens";
import { cn } from "@/lib/utils";
import type { CompanyProfile } from "@/constants/modules";

const THEME_COLOR_PRESETS = [
  { label: "Biru Tua", hex: "#1f2a6b" },
  { label: "Hijau Emerald", hex: "#0f5132" },
  { label: "Merah Marun", hex: "#7f1d1d" },
  { label: "Teal", hex: "#0f766e" },
  { label: "Abu Slate", hex: "#334155" },
  { label: "Ungu", hex: "#4c1d95" },
  { label: "Cokelat", hex: "#78350f" },
  { label: "Hitam", hex: "#111827" },
] as const;

const DOC_FORMAT_ITEMS: { key: string; label: string; defaultFormat: string; desc: string }[] = [
  {
    key: "penawaran",
    label: "Penawaran Harga (Quotation)",
    defaultFormat: "QUO/{YYYY}/{MM}/{NNN}",
    desc: "Digunakan saat membuat penawaran baru dari Leads atau menu Penawaran",
  },
  {
    key: "salesOrder",
    label: "Sales Order (SO / PO Masuk)",
    defaultFormat: "SO/{YYYY}/{MM}/{NNN}",
    desc: "Digunakan saat menerbitkan dokumen Sales Order (SO) untuk pelanggan",
  },
  {
    key: "poSupplier",
    label: "Purchase Order (PO Supplier / PO Keluar)",
    defaultFormat: "PO/{YYYY}/{MM}/{NNN}",
    desc: "Digunakan saat menerbitkan PO pembelian barang ke supplier/vendor",
  },
  {
    key: "invoice",
    label: "Invoice / Faktur Penagihan",
    defaultFormat: "INV/{YYYY}/{MM}/{NNN}",
    desc: "Digunakan saat menerbitkan tagihan DP, Termin, atau Pelunasan customer",
  },
  {
    key: "suratJalan",
    label: "Surat Jalan / Delivery Order (DO)",
    defaultFormat: "SJN/{YYYY}/{MM}/{NNN}",
    desc: "Digunakan saat menerbitkan dokumen pengiriman barang & penugasan luar",
  },
  {
    key: "request",
    label: "Purchase Request (PR / Request Barang)",
    defaultFormat: "PR/{YYYY}/{MM}/{NNN}",
    desc: "Digunakan saat pengajuan kebutuhan pengadaan barang proyek/gudang",
  },
  {
    key: "penerimaan",
    label: "Penerimaan Barang (GRN / Receiving)",
    defaultFormat: "RCV/{YYYY}/{MM}/{NNN}",
    desc: "Digunakan saat mencatat barang masuk dari PO supplier di gudang",
  },
  {
    key: "kerusakan",
    label: "Laporan Kerusakan & Retur",
    defaultFormat: "DMG/{YYYY}/{MM}/{NNN}",
    desc: "Digunakan saat mencatat retur barang atau klaim unit rusak",
  },
];

const ROMAN_MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

function renderFormatPreview(fmt: string, seq = 1): string {
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const yy = yyyy.slice(-2);
  const mIdx = now.getMonth();
  const mm = String(mIdx + 1).padStart(2, "0");
  const romanMm = ROMAN_MONTHS[mIdx] ?? "I";
  return (fmt || "")
    .replace(/\{TAHUN\}|\{YYYY\}/g, yyyy)
    .replace(/\{YY\}/g, yy)
    .replace(/\{BULAN\}|\{MM\}/g, mm)
    .replace(/\{ROMAN_MM\}|\{BULAN_ROMAWI\}/g, romanMm)
    .replace(/\{SEQ4\}|\{NNNN\}/g, String(seq).padStart(4, "0"))
    .replace(/\{SEQ3\}|\{NNN\}/g, String(seq).padStart(3, "0"))
    .replace(/\{SEQ\}/g, String(seq));
}

export function CompanyProfileDialog({
  open,
  onOpenChange,
  initialTab = "company",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initialTab?: "company" | "formats" | "notes";
}) {
  const { companyProfile, updateCompanyProfile, docFormats, updateDocFormats, toast } = useApp();
  const [tab, setTab] = React.useState<"company" | "formats" | "notes">(initialTab);
  const [form, setForm] = React.useState<CompanyProfile>(companyProfile);
  const [formats, setFormats] = React.useState<Record<string, string>>({});
  const [templateNotes, setTemplateNotes] = React.useState<Record<string, string>>({});
  const [downloadingTpl, setDownloadingTpl] = React.useState<string | null>(null);
  const [previousInputs, setPreviousInputs] = React.useState({ open, initialTab, companyProfile, docFormats });
  const [saving, setSaving] = React.useState(false);
  const [uploadingLogo, setUploadingLogo] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    getTemplateNotes()
      .then((res) => setTemplateNotes(res || {}))
      .catch(() => {});
  }, [open]);

  if (
    open !== previousInputs.open ||
    initialTab !== previousInputs.initialTab ||
    companyProfile !== previousInputs.companyProfile ||
    docFormats !== previousInputs.docFormats
  ) {
    setPreviousInputs({ open, initialTab, companyProfile, docFormats });
    if (open) {
      setTab(initialTab);
      setForm(companyProfile);
      const nextFmt: Record<string, string> = {};
      for (const item of DOC_FORMAT_ITEMS) {
        nextFmt[item.key] = docFormats[item.key] || item.defaultFormat;
      }
      setFormats(nextFmt);
    }
  }

  const setField = (k: keyof CompanyProfile, v: string) => {
    setForm((prev) => ({ ...prev, [k]: v }));
  };

  async function handleLogoPicked(file: { name: string; blob?: Blob; uri?: string }, field: "logoFileId" | "letterheadFileId" = "logoFileId") {
    setUploadingLogo(true);
    try {
      const payload =
        file.blob ?? (file.uri ? { uri: file.uri, name: file.name, type: "image/png" } : file);
      const uploadedId = await uploadFile(payload, "foto", "lainnya");
      if (uploadedId) {
        setForm((prev) => ({ ...prev, [field]: String(uploadedId) }));
        toast(field === "letterheadFileId" ? "Gambar kop surat berhasil diunggah" : "Logo perusahaan berhasil diunggah");
      } else {
        toast("Gagal mengunggah gambar", "danger");
      }
    } catch (e: any) {
      toast(e?.message ?? "Gagal mengunggah logo", "danger");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      if (tab === "company") {
        if (!form.name.trim()) {
          toast("Nama perusahaan wajib diisi", "danger");
          return;
        }
        await updateCompanyProfile(form);
      } else if (tab === "formats") {
        await updateDocFormats(formats);
      } else {
        await updateTemplateNotes(templateNotes);
        toast("Catatan template dokumen berhasil disimpan");
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  const logoPreviewUrl = form.logoFileId ? authFileUrl(form.logoFileId) : "";
  const letterheadPreviewUrl = form.letterheadFileId ? authFileUrl(form.letterheadFileId) : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-[95vw] sm:max-w-4xl max-h-[92vh] p-4 sm:p-6">
        <DialogHeader>
          <View className="flex-row items-center justify-between gap-2 pr-8">
            <View className="flex-1 min-w-0 flex-row items-center gap-2.5">
              <View className="size-9 rounded-xl bg-primary/15 items-center justify-center shrink-0">
                <Building2 size={18} color={colors.primary} />
              </View>
              <View className="flex-1 min-w-0">
                <DialogTitle className="text-base sm:text-lg font-bold" numberOfLines={1}>
                  Profil Perusahaan & Format Dokumen
                </DialogTitle>
                <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                  Pengaturan identitas perusahaan & format penomoran otomatis
                </Text>
              </View>
            </View>
          </View>

          {/* Tab Switcher */}
          <View className="flex-row flex-wrap items-center gap-2 pt-3">
            <Pressable
              onPress={() => setTab("company")}
              className={cn(
                "px-3.5 py-2 rounded-xl border flex-row items-center gap-2",
                tab === "company"
                  ? "bg-primary/15 border-primary"
                  : "bg-panel/60 border-border hover:bg-panel",
              )}
            >
              <Building2 size={15} color={tab === "company" ? colors.primary : colors.textSecondary} />
              <Text className={cn("text-xs font-bold", tab === "company" ? "text-primary" : "text-foreground")}>
                Profil, Logo & Kop Dokumen
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setTab("formats")}
              className={cn(
                "px-3.5 py-2 rounded-xl border flex-row items-center gap-2",
                tab === "formats"
                  ? "bg-primary/15 border-primary"
                  : "bg-panel/60 border-border hover:bg-panel",
              )}
            >
              <FileText size={15} color={tab === "formats" ? colors.primary : colors.textSecondary} />
              <Text className={cn("text-xs font-bold", tab === "formats" ? "text-primary" : "text-foreground")}>
                Format Nomor Dokumen Kustom
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setTab("notes")}
              className={cn(
                "px-3.5 py-2 rounded-xl border flex-row items-center gap-2",
                tab === "notes"
                  ? "bg-primary/15 border-primary"
                  : "bg-panel/60 border-border hover:bg-panel",
              )}
            >
              <FileText size={15} color={tab === "notes" ? colors.primary : colors.textSecondary} />
              <Text className={cn("text-xs font-bold", tab === "notes" ? "text-primary" : "text-foreground")}>
                Catatan & Template Excel
              </Text>
            </Pressable>
          </View>
        </DialogHeader>

        <ScrollView style={{ maxHeight: 540 }} showsVerticalScrollIndicator={false}>
          {tab === "company" ? (
            <View className="gap-4 py-2">
              <View className="bg-primary/10 border border-primary/30 rounded-xl p-3 flex-row items-start gap-2.5">
                <CheckCircle2 size={16} color={colors.primary} />
                <Text className="text-xs text-foreground flex-1 leading-relaxed">
                  Data & Logo yang diisi di sini otomatis menjadi nilai default pada pembuatan{" "}
                  <Text className="text-xs font-bold">
                    Penawaran (Quotation), Invoice, BAST, Surat Jalan (DO), PO, SO, Laporan Survey, Laporan POC, dan Laporan Kunjungan
                  </Text>
                  . Saat membuat dokumen individual, pengguna tetap dapat mengubah atau mengunggah logo khusus bila diperlukan.
                </Text>
              </View>

              {/* Logo Perusahaan */}
              <View className="bg-panel/50 border border-border rounded-xl p-4 gap-3">
                <View className="flex-row flex-wrap items-center justify-between gap-3">
                  <View className="flex-1 min-w-[220px]">
                    <Text className="text-sm font-bold text-foreground">Logo Resmi Perusahaan (Default Kop Surat)</Text>
                    <Text className="text-xs text-muted-foreground mt-0.5">
                      Format PNG/JPG transparan disarankan agar rapi pada cetakan PDF & Excel
                    </Text>
                  </View>
                  {logoPreviewUrl ? (
                    <View className="flex-row items-center gap-2 bg-white border border-border rounded-xl px-3 py-2">
                      <Image
                        source={{ uri: logoPreviewUrl }}
                        style={{ width: 110, height: 42, resizeMode: "contain" }}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => setField("logoFileId", "")}
                        className="h-8 px-2"
                      >
                        <Trash2 size={14} color={colors.danger} />
                      </Button>
                    </View>
                  ) : null}
                </View>
                <FileUploader
                  label={
                    uploadingLogo
                      ? "Mengunggah logo..."
                      : form.logoFileId
                        ? "Ganti Logo Perusahaan (PNG / JPG)"
                        : "Unggah Logo Perusahaan (PNG / JPG)"
                  }
                  kind="foto"
                  onFilePicked={(f) => handleLogoPicked(f, "logoFileId")}
                />
              </View>

              {/* Kop surat & ketentuan PO */}
              <View className="bg-panel/50 border border-border rounded-xl p-4 gap-3">
                <View>
                  <Text className="text-sm font-bold text-foreground">Kop Surat Dokumen Cetak</Text>
                  <Text className="text-xs text-muted-foreground mt-0.5">
                    Opsional. Bila sudah punya desain kop sendiri, unggah sebagai gambar (lebar, mis. 2000×300 px). Kop ini dipakai
                    utuh di bagian atas PO & surat jalan. Bila kosong, kop disusun otomatis dari logo, nama, alamat & telepon di bawah.
                  </Text>
                </View>
                {letterheadPreviewUrl ? (
                  <View className="gap-2">
                    <View className="bg-white border border-border rounded-xl p-2">
                      <Image source={{ uri: letterheadPreviewUrl }} style={{ width: "100%", height: 80, resizeMode: "contain" }} />
                    </View>
                    <Button size="sm" variant="outline" className="self-start" onPress={() => setField("letterheadFileId", "")}>
                      <Trash2 size={14} color={colors.danger} />
                      <Text className="text-xs text-destructive">Hapus kop, pakai kop otomatis</Text>
                    </Button>
                  </View>
                ) : null}
                <FileUploader
                  label={form.letterheadFileId ? "Ganti gambar kop surat" : "Unggah gambar kop surat (PNG / JPG)"}
                  kind="foto"
                  onFilePicked={(f) => handleLogoPicked(f, "letterheadFileId")}
                />

                {/* Warna Tema Dokumen PDF / Excel */}
                {(() => {
                  const activeHex = /^#[0-9a-fA-F]{6}$/.test(form.accentColor || "")
                    ? String(form.accentColor)
                    : "#1f2a6b";
                  return (
                    <View className="gap-2.5 pt-2 border-t border-border/60">
                      <View>
                        <Text className="text-sm font-bold text-foreground">Warna Tema Dokumen (PDF & Excel)</Text>
                        <Text className="text-xs text-muted-foreground mt-0.5">
                          Mengubah warna kop surat, header tabel, garis pemisah, dan judul seksi pada seluruh dokumen cetak.
                        </Text>
                      </View>
                      <View className="flex-row flex-wrap items-center gap-2">
                        {THEME_COLOR_PRESETS.map((preset) => {
                          const selected = activeHex.toLowerCase() === preset.hex.toLowerCase();
                          return (
                            <Pressable
                              key={preset.hex}
                              onPress={() => setField("accentColor", preset.hex)}
                              className={cn(
                                "flex-row items-center gap-1.5 px-2.5 py-1.5 rounded-lg border",
                                selected ? "border-primary bg-primary/10" : "border-border bg-card",
                              )}
                            >
                              <View
                                className="size-4 rounded-full border border-black/15"
                                style={{ backgroundColor: preset.hex }}
                              />
                              <Text className="text-[11px] font-medium text-foreground">{preset.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      <View className="flex-row flex-wrap items-center gap-2.5">
                        {Platform.OS === "web" ? (
                          <View className="flex-row items-center gap-2 bg-card border border-border rounded-lg px-2.5 py-1.5">
                            <Text className="text-xs text-muted-foreground">Pilih bebas:</Text>
                            <input
                              type="color"
                              value={activeHex}
                              onChange={(e) => setField("accentColor", e.target.value)}
                              style={{
                                width: 32,
                                height: 24,
                                border: "none",
                                background: "transparent",
                                cursor: "pointer",
                                padding: 0,
                              }}
                            />
                          </View>
                        ) : null}
                        <View className="flex-row items-center gap-2 flex-1 min-w-[140px]">
                          <View
                            className="size-7 rounded-lg border border-border shrink-0"
                            style={{ backgroundColor: activeHex }}
                          />
                          <Input
                            value={form.accentColor || "#1f2a6b"}
                            onChangeText={(v) => setField("accentColor", v)}
                            placeholder="#1f2a6b"
                            autoCapitalize="none"
                            className="h-8 text-xs font-mono flex-1"
                          />
                        </View>
                      </View>
                      {/* Mini Preview Kop Dokumen */}
                      <View className="bg-white rounded-xl border border-border p-3 gap-2">
                        <View
                          className="flex-row items-center gap-2.5 pb-2"
                          style={{ borderBottomWidth: 2.5, borderBottomColor: activeHex }}
                        >
                          <View
                            className="size-8 rounded-md items-center justify-center"
                            style={{ backgroundColor: activeHex }}
                          >
                            <Text className="text-xs font-extrabold text-white">
                              {(form.name || "GM")
                                .replace(/^(PT|CV|UD|PD|FA)\.?\s+/i, "")
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((w) => w[0] || "")
                                .join("")
                                .toUpperCase() || "GM"}
                            </Text>
                          </View>
                          <View className="flex-1 min-w-0">
                            <Text className="text-xs font-extrabold" style={{ color: activeHex }} numberOfLines={1}>
                              {(form.name || "CV. GHINA MULTI PRIMA").toUpperCase()}
                            </Text>
                            <Text className="text-[10px] text-zinc-500" numberOfLines={1}>
                              {form.tagline || "Perdagangan Umum & Jasa"}
                            </Text>
                          </View>
                        </View>
                        <View
                          className="rounded px-2 py-1 flex-row justify-between"
                          style={{ backgroundColor: activeHex }}
                        >
                          <Text className="text-[10px] font-bold text-white">No. · Deskripsi Barang</Text>
                          <Text className="text-[10px] font-bold text-white">Qty · Jumlah</Text>
                        </View>
                      </View>
                    </View>
                  );
                })()}

                <FormField
                  label="Syarat & ketentuan di PO"
                  hint="Tercetak di bagian bawah setiap PO ke supplier. Satu poin per baris."
                >
                  <Textarea
                    value={form.poTerms}
                    onChangeText={(v) => setField("poTerms", v)}
                    placeholder={"Contoh:\nBarang dikirim sesuai spesifikasi & jumlah di PO\nSertakan surat jalan & nomor PO saat pengiriman\nTagihan dikirim ke bagian Finance"}
                    numberOfLines={4}
                  />
                </FormField>
              </View>

              {/* Identitas Utama */}
              <View className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField label="Nama Resmi Perusahaan" required>
                  <Input
                    value={form.name}
                    onChangeText={(v) => setField("name", v)}
                    placeholder="Contoh: PT Samtek Mandiri Solusi"
                  />
                </FormField>
                <FormField label="Bidang Usaha / Tagline Kop">
                  <Input
                    value={form.tagline}
                    onChangeText={(v) => setField("tagline", v)}
                    placeholder="Contoh: General Contractor, IT & Security System Integrator"
                  />
                </FormField>
              </View>

              <View className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FormField label="Kota Kedudukan (Tempat Terbit Dokumen)">
                  <Input
                    value={form.city}
                    onChangeText={(v) => setField("city", v)}
                    placeholder="Contoh: Bekasi / Jakarta"
                  />
                </FormField>
                <FormField label="Nomor Telepon Kantor">
                  <Input
                    value={form.phone}
                    onChangeText={(v) => setField("phone", v)}
                    placeholder="Contoh: 021-88991122"
                  />
                </FormField>
                <FormField label="Email Resmi">
                  <Input
                    value={form.email}
                    onChangeText={(v) => setField("email", v)}
                    placeholder="Contoh: info@perusahaan.co.id"
                  />
                </FormField>
              </View>

              <FormField label="Alamat Lengkap Kantor (Tampil di Kop Dokumen)">
                <Textarea
                  value={form.address}
                  onChangeText={(v) => setField("address", v)}
                  placeholder="Jl. Raya Bisnis No. 10, Bekasi Barat..."
                  numberOfLines={2}
                />
              </FormField>

              <View className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField label="NPWP Perusahaan">
                  <Input
                    value={form.npwp}
                    onChangeText={(v) => setField("npwp", v)}
                    placeholder="00.000.000.0-000.000"
                  />
                </FormField>
                <FormField label="Website">
                  <Input
                    value={form.website}
                    onChangeText={(v) => setField("website", v)}
                    placeholder="https://www.perusahaan.co.id"
                  />
                </FormField>
              </View>

              {/* Rekening Bank & Penandatangan */}
              <View className="border-t border-border/60 pt-3 gap-3">
                <Text className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  Rekening Bank Default (Untuk Catatan Pembayaran Invoice) & Penandatangan
                </Text>
                <View className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField label="Nama Bank">
                    <Input
                      value={form.bankName}
                      onChangeText={(v) => setField("bankName", v)}
                      placeholder="Contoh: Bank Mandiri / BCA"
                    />
                  </FormField>
                  <FormField label="Nomor Rekening">
                    <Input
                      value={form.bankAccount}
                      onChangeText={(v) => setField("bankAccount", v)}
                      placeholder="Contoh: 1670011359410"
                    />
                  </FormField>
                  <FormField label="Atas Nama Rekening">
                    <Input
                      value={form.bankHolder}
                      onChangeText={(v) => setField("bankHolder", v)}
                      placeholder="Contoh: PT Samtek Mandiri"
                    />
                  </FormField>
                </View>

                <View className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField label="Nama Penandatangan Default">
                    <Input
                      value={form.signatoryName}
                      onChangeText={(v) => setField("signatoryName", v)}
                      placeholder="Nama Direktur / Pejabat Berwenang"
                    />
                  </FormField>
                  <FormField label="Jabatan Penandatangan Default">
                    <Input
                      value={form.signatoryTitle}
                      onChangeText={(v) => setField("signatoryTitle", v)}
                      placeholder="Contoh: Direktur Utama / Finance Manager"
                    />
                  </FormField>
                </View>
              </View>
            </View>
          ) : tab === "formats" ? (
            <View className="gap-4 py-2">
              <View className="bg-panel/60 border border-border rounded-xl p-3.5 gap-2">
                <Text className="text-xs font-bold text-foreground">
                  Panduan Variabel Format Nomor Dokumen (Non-Breaking):
                </Text>
                <Text className="text-xs text-muted-foreground leading-relaxed">
                  Perubahan format hanya berlaku untuk dokumen baru yang dibuat setelah disimpan dan tidak mengubah nomor dokumen historis yang sudah terbit. Gunakan variabel berikut:
                </Text>
                <View className="flex-row flex-wrap gap-2 pt-1">
                  {[
                    { token: "{YYYY}", desc: "Tahun 4 digit (2026)" },
                    { token: "{YY}", desc: "Tahun 2 digit (26)" },
                    { token: "{MM}", desc: "Bulan angka (01-12)" },
                    { token: "{ROMAN_MM}", desc: "Bulan Romawi (I-XII)" },
                    { token: "{NNN}", desc: "Urut 3 digit (001)" },
                    { token: "{NNNN}", desc: "Urut 4 digit (0001)" },
                  ].map((t) => (
                    <View
                      key={t.token}
                      className="bg-card border border-border rounded-lg px-2.5 py-1 flex-row items-center gap-1.5"
                    >
                      <Text className="text-xs font-mono font-bold text-primary">{t.token}</Text>
                      <Text className="text-[11px] text-muted-foreground">{t.desc}</Text>
                    </View>
                  ))}
                </View>
              </View>

              <View className="divide-y divide-border border border-border rounded-xl overflow-hidden bg-card">
                {DOC_FORMAT_ITEMS.map((item) => {
                  const val = formats[item.key] ?? item.defaultFormat;
                  const preview = renderFormatPreview(val, 1);
                  return (
                    <View
                      key={item.key}
                      className="p-3.5 flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <View className="flex-1 pr-2">
                        <Text className="text-xs sm:text-sm font-bold text-foreground">{item.label}</Text>
                        <Text className="text-[11px] text-muted-foreground mt-0.5">{item.desc}</Text>
                        <View className="flex-row items-center gap-1.5 mt-1.5">
                          <Text className="text-[11px] text-muted-foreground">Contoh Hasil:</Text>
                          <View className="bg-primary/15 px-2 py-0.5 rounded">
                            <Text className="text-xs font-mono font-bold text-primary">{preview}</Text>
                          </View>
                        </View>
                      </View>
                      <View className="flex-row items-center gap-2 min-w-[260px]">
                        <Input
                          value={val}
                          onChangeText={(v) =>
                            setFormats((prev) => ({
                              ...prev,
                              [item.key]: v,
                            }))
                          }
                          placeholder={item.defaultFormat}
                          className="flex-1 font-mono text-xs"
                        />
                        <Pressable
                          onPress={() =>
                            setFormats((prev) => ({
                              ...prev,
                              [item.key]: item.defaultFormat,
                            }))
                          }
                          className="p-2 rounded-lg border border-border bg-panel/60 hover:bg-panel"
                        >
                          <RotateCcw size={14} color={colors.muted} />
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : tab === "notes" ? (
            <View className="gap-4 pb-4">
              <View className="bg-primary/10 border border-primary/25 rounded-xl p-3">
                <Text className="text-xs text-foreground leading-relaxed">
                  Catatan / footer di bawah ini otomatis terisi pada template Excel & modal generate dokumen (1 baris = 1 poin bernomor). Anda juga bisa langsung mengunduh Template Excel (.xlsx) kosong siap isi manual di sini.
                </Text>
              </View>
              {(
                [
                  { key: "po", docType: "po" as GeneratedDocType, label: "Purchase Order (PO)" },
                  { key: "so", docType: "so" as GeneratedDocType, label: "Sales Order (SO)" },
                  { key: "invoice", docType: "invoice" as GeneratedDocType, label: "Invoice" },
                  { key: "quotation", docType: "penawaran" as GeneratedDocType, label: "Penawaran Harga (Quotation)" },
                  { key: "suratJalan", docType: "surat-jalan" as GeneratedDocType, label: "Surat Jalan" },
                  { key: "serahTerima", docType: "serah-terima" as GeneratedDocType, label: "Surat Serah Terima Barang" },
                  { key: "transfer", docType: "transfer" as GeneratedDocType, label: "Transfer Antar Gudang" },
                ] as const
              ).map((item) => (
                <View key={item.key} className="bg-card border border-border rounded-xl p-3 gap-2">
                  <View className="flex-row items-center justify-between flex-wrap gap-2">
                    <Text className="text-xs font-bold text-foreground">{item.label}</Text>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5"
                      disabled={downloadingTpl !== null}
                      onPress={async () => {
                        setDownloadingTpl(item.key);
                        try {
                          const fn = await downloadDocumentTemplateExcel(item.docType);
                          toast(`Template berhasil diunduh: ${fn}`);
                        } catch (e: unknown) {
                          toast(e instanceof Error ? e.message : "Gagal mengunduh template", "danger");
                        } finally {
                          setDownloadingTpl(null);
                        }
                      }}
                    >
                      <Text className="text-[11px]">
                        {downloadingTpl === item.key ? "Mengunduh..." : "Download Template Excel"}
                      </Text>
                    </Button>
                  </View>
                  <Textarea
                    value={templateNotes[item.key] || ""}
                    onChangeText={(v) => setTemplateNotes((prev) => ({ ...prev, [item.key]: v }))}
                    placeholder={`Catatan bawaan untuk ${item.label} (1 baris = 1 poin)`}
                  />
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>

        <DialogFooter className="pt-3 border-t border-border/60">
          <Button variant="outline" onPress={() => onOpenChange(false)}>
            <Text>Batal</Text>
          </Button>
          <Button onPress={handleSave} disabled={saving || uploadingLogo}>
            <Text>
              {saving
                ? "Menyimpan..."
                : tab === "company"
                  ? "Simpan Profil & Kop Perusahaan"
                  : tab === "formats"
                    ? "Simpan Format Nomor Dokumen"
                    : "Simpan Catatan Template"}
            </Text>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
