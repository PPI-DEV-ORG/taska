import * as React from "react";
import { View } from "react-native";
import { ArrowLeftRight } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { DataTable } from "@/components/akuntra/data-table";
import { EmptyState } from "@/components/akuntra/basics";
import type { DocumentGeneratePayload } from "@/services/api";

interface StockTransferTabProps {
  movements: any[];
  searchQuery: string;
  companyCity?: string;
  canManageStock: boolean;
  onOpenNewTransfer: () => void;
  onGenerateDoc: (payload: DocumentGeneratePayload) => void;
}

type TransferBatchRow = {
  id: string;
  nomor: string;
  waktu: string;
  rute: string;
  gudangAsal: string;
  gudangTujuan: string;
  alamatAsal: string;
  alamatTujuan: string;
  ringkasanBarang: string;
  totalQtyDisplay: string;
  alasan: string;
  oleh: string;
  items: {
    sku: string;
    description: string;
    serialNumber: string;
    qty: number;
    unit: string;
    condition: string;
  }[];
};

function parseTransferReason(raw: string): { batchNo: string | null; reason: string; snText: string } {
  const s = (raw || "").trim();
  const batchMatch = s.match(/^\[(TG\/[^\]]+)\]\s*(.*)$/i);
  const batchNo = batchMatch?.[1] ?? null;
  let rest = batchMatch?.[2] ?? s;
  let snText = "";
  const snMatch = rest.match(/\|\s*SN:\s*(.+)$/i);
  if (snMatch) {
    snText = (snMatch[1] ?? "").trim();
    rest = rest.slice(0, snMatch.index ?? rest.length).trim();
  }
  return { batchNo, reason: rest === "-" ? "" : rest, snText };
}

export function StockTransferTab({
  movements,
  searchQuery,
  companyCity = "Bekasi",
  canManageStock,
  onOpenNewTransfer,
  onGenerateDoc,
}: StockTransferTabProps) {
  const rows = React.useMemo<TransferBatchRow[]>(() => {
    const transfers = movements.filter(
      (m) => m.rawType === "TRANSFER" || String(m.jenis || "").toLowerCase() === "transfer",
    );

    const grouped = new Map<string, TransferBatchRow>();
    for (const m of transfers) {
      const parsed = parseTransferReason(String(m.catatan || ""));
      const key = parsed.batchNo ?? `SINGLE-${m.id}`;
      const nomor = parsed.batchNo ?? `TG/${m.id}`;
      const snVal = parsed.snText || (m.sn && m.sn !== "-" ? String(m.sn) : "");
      const [fallbackFrom, fallbackTo] = String(m.gudang || "").split("→").map((x) => x.trim());
      const gudangAsal = m.gudangAsal || fallbackFrom || "-";
      const gudangTujuan = m.gudangTujuan || fallbackTo || "-";

      const itemObj = {
        sku: m.sku || "",
        description: m.produk || "Barang",
        serialNumber: snVal,
        qty: Math.abs(Number(m.qty) || 1),
        unit: m.satuan || "Unit",
        condition: "Baik",
      };

      const existing = grouped.get(key);
      if (existing) {
        existing.items.push(itemObj);
        const totalQty = existing.items.reduce((a, b) => a + b.qty, 0);
        existing.totalQtyDisplay = `${totalQty} unit (${existing.items.length} item)`;
        existing.ringkasanBarang = existing.items.map((x) => `${x.description} (${x.qty})`).join(", ");
      } else {
        grouped.set(key, {
          id: key,
          nomor,
          waktu: m.waktu || "-",
          rute: `${gudangAsal} → ${gudangTujuan}`,
          gudangAsal,
          gudangTujuan,
          alamatAsal: m.alamatAsal || "",
          alamatTujuan: m.alamatTujuan || "",
          ringkasanBarang: `${itemObj.description} (${itemObj.qty})`,
          totalQtyDisplay: `${itemObj.qty} unit`,
          alasan: parsed.reason || "-",
          oleh: m.oleh || "-",
          items: [itemObj],
        });
      }
    }

    const q = searchQuery.trim().toLowerCase();
    const list = Array.from(grouped.values());
    if (!q) return list;
    return list.filter(
      (r) =>
        r.nomor.toLowerCase().includes(q) ||
        r.rute.toLowerCase().includes(q) ||
        r.ringkasanBarang.toLowerCase().includes(q) ||
        r.alasan.toLowerCase().includes(q) ||
        r.oleh.toLowerCase().includes(q),
    );
  }, [movements, searchQuery]);

  function openGenerateForRow(r: TransferBatchRow) {
    onGenerateDoc({
      docType: "transfer",
      docNumber: r.nomor,
      dateText: r.waktu && r.waktu !== "-" ? String(r.waktu).slice(0, 10) : undefined,
      city: companyCity,
      showSerialColumn: true,
      transferReason: r.alasan !== "-" ? r.alasan : "Transfer antar gudang",
      partyLeft: { company: r.gudangAsal, address: r.alamatAsal, pic: r.oleh !== "-" ? r.oleh : "" },
      partyRight: { company: r.gudangTujuan, address: r.alamatTujuan },
      items: r.items,
      noteText: r.alasan !== "-" ? r.alasan : "",
    });
  }

  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="text-xs text-muted-foreground">
          Riwayat perpindahan barang antar gudang. Klik baris atau tombol Generate File untuk membuat PDF / Excel resmi.
        </Text>
        {canManageStock ? (
          <Button size="sm" onPress={onOpenNewTransfer}>
            <ArrowLeftRight size={14} color="#fff" />
            <Text className="text-xs text-white font-semibold">Buat Transfer Gudang</Text>
          </Button>
        ) : null}
      </View>

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada transfer antar gudang"
          text="Klik Buat Transfer Gudang untuk memindahkan barang antar gudang dan menghasilkan dokumen transfer."
        />
      ) : (
        <DataTable
          columns={[
            { key: "nomor", label: "No. Transfer", primary: true, flex: 1.2 },
            { key: "rute", label: "Gudang Asal → Tujuan", flex: 1.6 },
            { key: "ringkasanBarang", label: "Daftar Barang", flex: 1.8 },
            { key: "totalQtyDisplay", label: "Jumlah", flex: 0.9 },
            { key: "waktu", label: "Tanggal", flex: 1.0 },
            { key: "oleh", label: "Petugas", flex: 0.9 },
            { key: "alasan", label: "Alasan / Ket.", flex: 1.1 },
          ]}
          rows={rows}
          pageSize={10}
          onRowPress={(r) => openGenerateForRow(r as unknown as TransferBatchRow)}
        />
      )}
    </View>
  );
}
