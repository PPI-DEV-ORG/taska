import * as React from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { CheckCircle2, Package, RefreshCw } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/akuntra/basics";
import { api } from "@/services/api";
import { useApp } from "@/store/app-store";
import { formatDecimalId, parseDecimalId, rupiah } from "@/lib/format";
import { colors } from "@/tokens";

type PendingMovement = {
  id: number;
  date: string;
  category: string;
  qty: number;
  reason?: string | null;
  product?: { id: number; name: string; sku?: string | null; unit?: string | null; purchasePrice?: number | null };
  toWarehouse?: { id: number; name: string } | null;
  creator?: { id: number; name: string } | null;
  receiving?: { id: number; number: string } | null;
};

type ContraMode = "EQUITY_INITIAL" | "GRNI" | "ADJUSTMENT";

const CATEGORY_LABEL: Record<string, string> = {
  SALDO_AWAL: "Saldo Awal",
  PENERIMAAN_SUPPLIER: "Penerimaan Barang",
  PENYESUAIAN_OPNAME: "Penyesuaian Opname",
  LAINNYA: "Stok Masuk Lainnya",
};

const CONTRA_OPTIONS: { id: ContraMode; label: string; desc: string }[] = [
  { id: "EQUITY_INITIAL", label: "Ekuitas Saldo Awal", desc: "Untuk stok fisik lama / saldo awal gudang" },
  { id: "GRNI", label: "GRNI / Hutang Penerimaan", desc: "Untuk penerimaan barang dari supplier" },
  { id: "ADJUSTMENT", label: "Penyesuaian Persediaan", desc: "Untuk selisih opname / temuan barang" },
];

export interface ValuationTabProps {
  onRefreshParent: () => void;
  onCountChange?: (count: number) => void;
}

export function ValuationTab({ onRefreshParent, onCountChange }: ValuationTabProps) {
  const { toast, can } = useApp();
  const canPost = can("accounting", "C");
  const [items, setItems] = React.useState<PendingMovement[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [selected, setSelected] = React.useState<PendingMovement | null>(null);
  const [unitCostText, setUnitCostText] = React.useState("");
  const [contraMode, setContraMode] = React.useState<ContraMode>("EQUITY_INITIAL");
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ items: PendingMovement[]; total: number }>(
        "GET",
        "/movements/pending-valuation",
      );
      const list = Array.isArray(res?.items) ? res.items : [];
      setItems(list);
      onCountChange?.(list.length);
    } catch (err: any) {
      toast(err?.message || "Gagal memuat daftar valuasi stok", "danger");
    } finally {
      setLoading(false);
    }
  }, [onCountChange, toast]);

  React.useEffect(() => {
    let active = true;
    api<{ items: PendingMovement[]; total: number }>("GET", "/movements/pending-valuation")
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.items) ? res.items : [];
        setItems(list);
        onCountChange?.(list.length);
      })
      .catch((err: any) => {
        if (active) toast(err?.message || "Gagal memuat daftar valuasi stok", "danger");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onCountChange, toast]);

  function openValuate(item: PendingMovement) {
    setSelected(item);
    const suggested = Number(item.product?.purchasePrice || 0);
    setUnitCostText(suggested > 0 ? formatDecimalId(suggested) : "");
    setContraMode(
      item.category === "PENERIMAAN_SUPPLIER"
        ? "GRNI"
        : item.category === "SALDO_AWAL"
          ? "EQUITY_INITIAL"
          : "ADJUSTMENT",
    );
    setNote(item.reason || "");
  }

  const parsedCost = parseDecimalId(unitCostText);
  const totalPreview = selected ? Math.round(selected.qty * parsedCost) : 0;

  async function handleSubmit() {
    if (!selected) return;
    if (parsedCost <= 0) {
      toast("Harga modal per unit harus lebih dari 0", "danger");
      return;
    }
    setSubmitting(true);
    try {
      await api("POST", `/movements/${selected.id}/valuate`, {
        unitCost: parsedCost,
        contraMode,
        note: note.trim() || undefined,
      });
      toast(`Valuasi ${selected.product?.name || "barang"} (${rupiah(totalPreview)}) berhasil diposting ke jurnal`);
      setSelected(null);
      await load();
      onRefreshParent();
    } catch (err: any) {
      toast(err?.message || "Gagal memposting valuasi stok", "danger");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View className="gap-4">
      <View className="bg-card border border-border rounded-2xl p-4 flex-row flex-wrap items-center justify-between gap-3">
        <View className="flex-1 min-w-[220px]">
          <Text className="text-sm font-bold text-foreground">
            Antrean Valuasi Stok Masuk ({items.length})
          </Text>
          <Text className="text-xs text-muted-foreground mt-0.5">
            Barang masuk / saldo awal yang dicatat Gudang tanpa harga. Lengkapi HPP di sini agar tercatat di jurnal Persediaan sebelum tutup buku.
          </Text>
        </View>
        <Button variant="outline" size="sm" onPress={() => void load()} disabled={loading}>
          <RefreshCw size={14} color={colors.text} />
          <Text className="text-xs">Muat Ulang</Text>
        </Button>
      </View>

      {loading ? (
        <View className="bg-card border border-border rounded-2xl p-10 items-center justify-center gap-2">
          <ActivityIndicator size="small" color={colors.primary} />
          <Text className="text-xs text-muted-foreground">Memuat antrean valuasi...</Text>
        </View>
      ) : items.length === 0 ? (
        <View className="bg-card border border-border rounded-2xl p-10 items-center justify-center gap-2">
          <CheckCircle2 size={32} color={colors.success} />
          <Text className="text-sm font-bold text-foreground">Semua Stok Masuk Sudah Divaluasi</Text>
          <Text className="text-xs text-muted-foreground text-center max-w-md">
            Tidak ada mutasi stok masuk tanpa harga yang menunggu posting jurnal.
          </Text>
        </View>
      ) : (
        <View className="gap-2.5">
          {items.map((item) => {
            const unit = item.product?.unit || "unit";
            const dateStr = item.date ? String(item.date).slice(0, 10) : "-";
            return (
              <View
                key={item.id}
                className="bg-card border border-border rounded-xl p-3.5 flex-row flex-wrap items-center justify-between gap-3"
              >
                <View className="flex-1 min-w-[220px] gap-1">
                  <View className="flex-row items-center gap-2 flex-wrap">
                    <Package size={15} color={colors.primary} />
                    <Text className="text-sm font-bold text-foreground">
                      {item.product?.name || "Produk"}
                    </Text>
                    <View className="px-2 py-0.5 rounded-full bg-warning/15 border border-warning/30">
                      <Text className="text-[10px] font-semibold text-warning">
                        {CATEGORY_LABEL[item.category] || item.category}
                      </Text>
                    </View>
                  </View>
                  <Text className="text-xs text-muted-foreground">
                    SKU: {item.product?.sku || "-"} · Qty: {item.qty} {unit} · Gudang: {item.toWarehouse?.name || "-"}
                  </Text>
                  <Text className="text-[11px] text-muted-foreground">
                    Tanggal: {dateStr} · Penginput: {item.creator?.name || "-"}
                    {item.receiving?.number ? ` · Ref: ${item.receiving.number}` : ""}
                    {item.reason ? ` · ${item.reason}` : ""}
                  </Text>
                </View>

                {canPost ? (
                  <Button size="sm" onPress={() => openValuate(item)}>
                    <Text className="text-xs font-semibold text-white">Isi Harga & Jurnal</Text>
                  </Button>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <Dialog open={!!selected} onOpenChange={(v) => !v && setSelected(null)}>
        <DialogContent className="w-[94vw] max-w-lg p-5">
          <DialogHeader>
            <DialogTitle>Valuasi Stok & Posting Jurnal</DialogTitle>
            <Text className="text-xs text-muted-foreground mt-0.5">
              {selected?.product?.name} · {selected?.qty} {selected?.product?.unit || "unit"} ({selected?.toWarehouse?.name || "Gudang"})
            </Text>
          </DialogHeader>

          <View className="gap-3.5 py-2">
            <FormField label="Harga Modal / HPP per Unit (Rp)" required>
              <Input
                value={unitCostText}
                onChangeText={(v) => setUnitCostText(formatDecimalId(v))}
                keyboardType="decimal-pad"
                placeholder="Contoh: 750.000"
              />
            </FormField>

            <View className="gap-1.5">
              <Text className="text-xs font-semibold text-foreground">Akun Lawan (Kredit)</Text>
              <View className="gap-1.5">
                {CONTRA_OPTIONS.map((opt) => {
                  const active = contraMode === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setContraMode(opt.id)}
                      className={`p-2.5 rounded-xl border ${
                        active ? "bg-primary/10 border-primary" : "bg-panel/60 border-border"
                      }`}
                    >
                      <Text className={`text-xs font-semibold ${active ? "text-primary" : "text-foreground"}`}>
                        {opt.label}
                      </Text>
                      <Text className="text-[11px] text-muted-foreground">{opt.desc}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <FormField label="Catatan Jurnal (opsional)">
              <Input
                value={note}
                onChangeText={setNote}
                placeholder="Mis. Valuasi stok awal / harga sesuai nota pembelian"
              />
            </FormField>

            <View className="bg-panel/70 border border-border rounded-xl p-3 gap-1">
              <View className="flex-row items-center justify-between">
                <Text className="text-xs text-muted-foreground">Total Nilai Persediaan (Dr)</Text>
                <Text className="text-sm font-bold text-primary">{rupiah(totalPreview)}</Text>
              </View>
              <Text className="text-[11px] text-muted-foreground">
                Otomatis mencatat Dr Persediaan dan Cr {CONTRA_OPTIONS.find((o) => o.id === contraMode)?.label}, serta memperbarui HPP produk.
              </Text>
            </View>
          </View>

          <DialogFooter className="pt-2">
            <Button variant="outline" onPress={() => setSelected(null)} disabled={submitting}>
              <Text>Batal</Text>
            </Button>
            <Button onPress={() => void handleSubmit()} disabled={submitting || parsedCost <= 0}>
              <Text className="text-white font-semibold">
                {submitting ? "Memposting..." : "Posting Valuasi"}
              </Text>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </View>
  );
}
