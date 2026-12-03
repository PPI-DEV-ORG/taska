import * as React from "react";
import { DataTable } from "@/components/akuntra/data-table";
import type { DetailTarget } from "../types";

interface StockMovementTabProps {
  filteredMovements: any[];
  onSelectDetail: (target: DetailTarget) => void;
}

export function StockMovementTab({
  filteredMovements,
  onSelectDetail,
}: StockMovementTabProps) {
  return (
    <DataTable
      columns={[
        { key: "produk", label: "Nama Barang", primary: true, flex: 1.6 },
        { key: "sn", label: "Serial Number", flex: 1.2 },
        { key: "kategori", label: "Kategori Mutasi", flex: 1.2 },
        { key: "gudang", label: "Gudang", flex: 1.2 },
        { key: "project", label: "Proyek", flex: 1.1 },
        { key: "qtyDisplay", label: "Jumlah", flex: 0.8 },
        { key: "waktu", label: "Tanggal Mutasi", flex: 1.1 },
        { key: "jenis", label: "Jenis Mutasi", fmt: "status", flex: 0.9 },
      ]}
      rows={filteredMovements.map((m) => ({
        ...m,
        qtyDisplay: `${m.qty ?? 0} unit`,
      }))}
      pageSize={8}
      onRowPress={(m) => onSelectDetail({ type: "movement", data: m })}
    />
  );
}

