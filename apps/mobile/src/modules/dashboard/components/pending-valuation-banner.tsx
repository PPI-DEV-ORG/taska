import * as React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { AlertTriangle, ArrowRight, Package } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Panel } from "@/components/akuntra/basics";
import { api } from "@/services/api";
import { useApp } from "@/store/app-store";
import { colors } from "@/tokens";

type PendingValuationItem = {
  id: number;
  date?: string;
  category?: string;
  qty: number;
  product?: { name?: string; sku?: string; unit?: string };
  toWarehouse?: { name?: string } | null;
  creator?: { name?: string } | null;
};

function usePendingValuation() {
  const { can, isPackageEnabled } = useApp();
  const eligible =
    isPackageEnabled("finance") &&
    isPackageEnabled("supply_chain") &&
    can("accounting", "L");
  const [items, setItems] = React.useState<PendingValuationItem[]>([]);

  React.useEffect(() => {
    if (!eligible) return;
    let active = true;
    api<{ total?: number; items?: PendingValuationItem[] }>("GET", "/movements/pending-valuation")
      .then((res) => {
        if (!active) return;
        setItems(Array.isArray(res?.items) ? res.items : []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [eligible]);

  return { eligible, items, count: items.length };
}

/**
 * Panel "Valuasi Stok Masuk" bergaya sama seperti "Antrean Verifikasi Keuangan".
 * Selalu tampil (meski kosong) untuk peran berizin Akuntansi saat paket supply_chain & finance aktif.
 */
export function PendingValuationCard() {
  const router = useRouter();
  const { eligible, items, count } = usePendingValuation();

  if (!eligible) return null;

  return (
    <Panel
      title="Valuasi Stok Masuk"
      subtitle="Barang masuk dari Gudang tanpa harga yang perlu dilengkapi HPP"
      icon={Package}
      right={
        <Button
          variant="ghost"
          size="sm"
          onPress={() => router.push("/accounting?tab=valuation" as any)}
        >
          <Text className="text-primary text-xs font-semibold">
            {count > 0 ? `Buka (${count})` : "Buka"}
          </Text>
        </Button>
      }
    >
      <View className="gap-3">
        {count > 0 ? (
          <View className="bg-amber-500/15 border border-amber-500/40 rounded-xl px-3 py-2 flex-row items-center gap-2">
            <AlertTriangle size={15} color={colors.warning} />
            <Text className="text-xs font-semibold text-amber-800 dark:text-amber-200 flex-1">
              {count} stok masuk tanpa harga perlu dilengkapi HPP sebelum tutup buku.
            </Text>
          </View>
        ) : null}
        {items.slice(0, 2).map((item) => (
          <View key={item.id} className="bg-card border-border/70 rounded-xl border p-3.5 gap-2">
            <Text className="text-sm font-bold text-foreground" numberOfLines={1}>
              {item.product?.name || "Produk"} ({item.qty} {item.product?.unit || "unit"})
            </Text>
            <Text className="text-muted-foreground text-xs" numberOfLines={1}>
              {item.toWarehouse?.name || "Gudang"} · Dicatat {item.creator?.name || "Gudang"}
            </Text>
            <Button
              size="sm"
              className="mt-1 h-8"
              onPress={() => router.push("/accounting?tab=valuation" as any)}
            >
              <Text className="text-xs">Isi Harga & Jurnal</Text>
            </Button>
          </View>
        ))}
        {items.length === 0 ? (
          <Text className="text-muted-foreground py-6 text-center text-xs">
            Tidak ada stok masuk yang menunggu valuasi.
          </Text>
        ) : null}
      </View>
    </Panel>
  );
}

/**
 * Banner ringkas di bagian atas Executive Dashboard saat ada antrean valuasi stok.
 */
export function PendingValuationBanner() {
  const router = useRouter();
  const { eligible, count } = usePendingValuation();

  if (!eligible || count <= 0) return null;

  return (
    <View className="px-4 pt-3">
      <View className="bg-warning/10 border border-warning/40 rounded-2xl p-3.5 flex-row flex-wrap items-center justify-between gap-3">
        <View className="flex-row items-center gap-2.5 flex-1 min-w-[220px]">
          <View className="size-9 rounded-xl bg-warning/20 items-center justify-center shrink-0">
            <AlertTriangle size={18} color={colors.warning} />
          </View>
          <View className="flex-1">
            <Text className="text-xs font-bold text-foreground">
              {count} Stok Masuk Menunggu Valuasi Harga
            </Text>
            <Text className="text-[11px] text-muted-foreground mt-0.5">
              Ada barang baru / penerimaan dari Gudang tanpa harga. Lengkapi HPP agar tercatat di jurnal Persediaan sebelum tutup buku.
            </Text>
          </View>
        </View>
        <Button
          size="sm"
          onPress={() => router.push("/accounting?tab=valuation" as any)}
          className="h-8 px-3"
        >
          <Text className="text-xs font-semibold text-white">Valuasi Sekarang</Text>
          <ArrowRight size={13} color="#FFFFFF" />
        </Button>
      </View>
    </View>
  );
}
