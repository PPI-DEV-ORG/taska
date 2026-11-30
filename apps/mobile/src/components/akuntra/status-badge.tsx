import { View } from "react-native";
import {
  AlertTriangle, ArrowLeftRight, CheckCircle2, Circle, Clock, Info, Play, Send, Truck, XCircle,
  type LucideIcon,
} from "lucide-react-native";
import { Text } from "@/components/ui/text";
import { toneColor, type Tone } from "@/tokens";
import { statusText } from "@/lib/labels";

const S: Record<string, [Tone, LucideIcon]> = {};
const add = (tone: Tone, icon: LucideIcon, names: string[]) => names.forEach((n) => (S[n] = [tone, icon]));

add("success", CheckCircle2, [
  "Lunas", "Disetujui", "Diterima", "Selesai", "Dibayar", "Aktif", "Won", "Sampai",
  "DONE", "Done", "Don", "Masuk", "PAID", "paid",
  "Completed", "completed", "COMPLETED", "Success", "success", "SUCCESS",
  "APPROVED", "VERIFIED", "CLOSED",
]);
add("warning", Clock, [
  "Menunggu persetujuan", "Menunggu", "Menunggu penerimaan", "Dilaporkan", "Diajukan", "Cek stok", "Draft", "DRAFT",
  "Dibayar sebagian", "Lunas sebagian", "Diterima sebagian", "Pending", "PENDING", "Diminta", "Belum dikirim", "Belum lunas", "Dijadwalkan",
  "Scheduled", "SCHEDULED", "PENDING_APPROVAL", "WAITING_FOR_PARTS", "WAITING_FOR_VENDOR",
  "Di Supplier", "TODO", "Diproses", "Revisi", "Prospecting", "Ditunda", "Reserved", "Menunggu Bos", "Planned",
  "UNPAID", "unpaid", "PARTIAL", "partial",
  "Diterima (Belum Lunas)", "Sampai (Belum Lunas)", "Belum Dibayar", "Belum dibayar", "Menunggu pengiriman", "Menunggu Pembayaran",
  "Pending Evaluation", "On Hold", "Partial Success",
]);
add("danger", AlertTriangle, ["Terlambat", "Kedaluwarsa", "Rusak", "Kurang", "Salah barang", "BLOCKED", "OVERDUE", "overdue"]);
add("danger", XCircle, [
  "Ditolak", "Dibatalkan", "Lost", "Nonaktif", "BATAL", "batal", "REJECTED", "Rejected", "rejected",
  "Failed", "failed", "FAILED", "Cancelled", "cancelled", "CANCELLED",
]);
add("info", Send, ["Terkirim", "Dikirim", "Keluar"]);
add("info", Play, ["Berjalan", "IN PROGRESS", "In Progress", "In_Progress", "IN_PROGRESS", "Inprogress", "ASSIGNED", "TESTED", "Tested", "tested", "In Review", "Qualification", "Proposal", "Negotiation", "PO dibuat", "Preparation", "Ready"]);
add("info", Truck, ["Di gudang", "Terpasang"]);
add("info", ArrowLeftRight, ["Transfer"]);
add("neutral", Info, ["Kebutuhan", "Proforma", "Proforma (draft)"]);
add("success", CheckCircle2, ["Proforma (sudah jadi invoice)"]);
add("warning", Clock, ["Diajukan", "Menunggu pencairan"]);

export function statusTone(status: string): Tone {
  return (S[status] ?? ["neutral"])[0];
}

export function StatusBadge({ status }: { status: string }) {
  const [tone, Icon] = S[status] ?? (["neutral", Circle] as [Tone, LucideIcon]);
  const color = toneColor[tone];
  return (
    <View
      className="flex-row items-center gap-1.5 self-start rounded-full px-2.5 py-0.5 border"
      style={{ backgroundColor: `${color}1A`, borderColor: `${color}33` }}
    >
      <Icon size={11} color={color} />
      <Text className="text-[11px] font-semibold tracking-wide" style={{ color }}>
        {statusText(status)}
      </Text>
    </View>
  );
}

export const ALL_STATUSES = Object.keys(S);
