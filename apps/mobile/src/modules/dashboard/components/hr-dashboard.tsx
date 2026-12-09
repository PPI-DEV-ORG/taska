import * as React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Panel, KpiCard, KpiRow, StatusBadge } from "@/components/akuntra/basics";
import { ChartCard, HBarChart } from "@/components/akuntra/charts";
import { colors } from "@/tokens";
import {
  Users,
  UserCheck,
  Clock,
  CreditCard,
  Calendar,
  AlertCircle,
  CheckCircle2,
} from "lucide-react-native";
import { ROLE_LABEL, type Role } from "@/constants/modules";
import { api } from "@/services/api";
import { DashboardGreeting } from "./dashboard-greeting";
import { TodayAgendaCard } from "./today-agenda-card";

interface HrDashboardProps {
  user: any;
  data: any;
  isMobile: boolean;
}

function wibTodayIso(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

export function HrDashboard({ user, data, isMobile }: HrDashboardProps) {
  const router = useRouter();
  const role = user.role;

  const [todayLogs, setTodayLogs] = React.useState<any[]>([]);
  const [slips, setSlips] = React.useState<any[]>([]);
  const [employees, setEmployees] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);

  const todayIso = React.useMemo(() => wibTodayIso(), []);
  const monthIso = todayIso.slice(0, 7);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [attRes, slipRes, userRes] = await Promise.all([
          api<any[]>("GET", `/hr/attendance?date=${todayIso}`).catch(() => []),
          api<any[]>("GET", `/hr/payroll/slips?period=${monthIso}`).catch(() => []),
          api<any>("GET", "/users?limit=200").catch(() => null),
        ]);
        if (!alive) return;
        setTodayLogs(Array.isArray(attRes) ? attRes : []);
        setSlips(Array.isArray(slipRes) ? slipRes : []);
        const rawUsers = Array.isArray(userRes)
          ? userRes
          : Array.isArray(userRes?.items)
            ? userRes.items
            : Array.isArray(userRes?.data)
              ? userRes.data
              : Array.isArray(data?.users)
                ? data.users
                : [];
        setEmployees(rawUsers);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [todayIso, monthIso, data?.users]);

  const activeEmployees = employees.filter((u: any) => u.active !== false && u.isActive !== false);
  const totalEmployees = activeEmployees.length || employees.length;

  const hadirCount = todayLogs.filter((r: any) =>
    ["HADIR", "TERLAMBAT"].includes(String(r.status || "").toUpperCase()),
  ).length;
  const lateCount = todayLogs.filter(
    (r: any) => r.isLate || String(r.status || "").toUpperCase() === "TERLAMBAT",
  ).length;
  const leaveCount = todayLogs.filter((r: any) =>
    ["IZIN", "SAKIT", "CUTI"].includes(String(r.status || "").toUpperCase()),
  ).length;
  const notCheckedIn = Math.max(0, totalEmployees - todayLogs.length);

  const paidSlips = slips.filter((s: any) =>
    ["PAID", "DIBAYAR", "LUNAS"].includes(String(s.status || "").toUpperCase()),
  ).length;
  const draftSlips = slips.length - paidSlips;

  const attendanceBreakdown = [
    { label: "Hadir Tepat Waktu", value: Math.max(0, hadirCount - lateCount), color: colors.success },
    { label: "Terlambat", value: lateCount, color: colors.warning },
    { label: "Izin / Sakit / Cuti", value: leaveCount, color: "#4DA3FF" },
    { label: "Belum Presensi", value: notCheckedIn, color: colors.danger },
  ];

  const recentLogs = todayLogs.slice(0, 6);

  return (
    <View className="gap-6">
      <DashboardGreeting name={user.name} roleTitle={ROLE_LABEL[role as Role] ?? user.role} />

      <TodayAgendaCard />

      <KpiRow>
        <KpiCard
          label="Karyawan Aktif"
          value={loading ? "..." : String(totalEmployees)}
          hint="Terdaftar di master karyawan"
          icon={Users}
          onPress={() => router.push("/hr")}
        />
        <KpiCard
          label="Hadir Hari Ini"
          value={loading ? "..." : `${hadirCount} / ${totalEmployees}`}
          hint={lateCount > 0 ? `${lateCount} terlambat` : "Semua tepat waktu"}
          tone="success"
          icon={UserCheck}
          onPress={() => router.push("/hr")}
        />
        <KpiCard
          label="Izin / Cuti / Belum Absen"
          value={loading ? "..." : `${leaveCount} / ${notCheckedIn}`}
          hint="Izin-sakit-cuti · belum presensi"
          tone={notCheckedIn > 0 ? "warning" : undefined}
          icon={Clock}
          onPress={() => router.push("/hr")}
        />
        <KpiCard
          label={`Payroll ${monthIso}`}
          value={loading ? "..." : `${paidSlips} / ${slips.length}`}
          hint={draftSlips > 0 ? `${draftSlips} slip belum dibayar` : "Semua slip selesai"}
          tone={draftSlips > 0 ? "warning" : "success"}
          icon={CreditCard}
          onPress={() => router.push("/hr")}
        />
      </KpiRow>

      <View className={isMobile ? "gap-4" : "flex-row gap-6 items-start"}>
        <View className={isMobile ? "w-full" : "flex-1"}>
          <ChartCard
            title="Ringkasan Kehadiran Hari Ini"
            subtitle={`Distribusi presensi karyawan per ${todayIso} (WIB)`}
          >
            <HBarChart data={attendanceBreakdown} format={(n) => `${n} orang`} />
          </ChartCard>
        </View>

        <View className={isMobile ? "w-full" : "flex-1"}>
          <Panel
            title="Presensi Terbaru Hari Ini"
            subtitle={recentLogs.length > 0 ? `${todayLogs.length} catatan masuk` : "Belum ada presensi masuk"}
            icon={Calendar}
            right={
              <Button size="sm" variant="outline" onPress={() => router.push("/hr")}>
                <Text className="text-xs">Kelola HR</Text>
              </Button>
            }
          >
            {recentLogs.length === 0 ? (
              <View className="py-6 items-center justify-center gap-1.5">
                <AlertCircle size={24} color={colors.muted} />
                <Text className="text-xs font-semibold text-foreground">Belum ada catatan presensi hari ini</Text>
                <Text className="text-[11px] text-muted-foreground text-center">
                  Buka halaman HR untuk melihat rekap bulanan atau mencatat presensi manual.
                </Text>
              </View>
            ) : (
              <View className="gap-2.5">
                {recentLogs.map((log: any, idx: number) => {
                  const empName = log.user?.name || log.userName || `Karyawan #${log.userId ?? idx + 1}`;
                  const checkIn = log.checkInAt
                    ? new Date(log.checkInAt).toLocaleTimeString("id-ID", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "-";
                  const statusText = String(log.status || "HADIR");
                  return (
                    <View
                      key={log.id ?? idx}
                      className="flex-row items-center justify-between gap-2 rounded-xl border border-border/70 bg-card px-3 py-2.5"
                    >
                      <View className="flex-1 min-w-0">
                        <Text className="text-xs font-bold text-foreground" numberOfLines={1}>
                          {empName}
                        </Text>
                        <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                          Masuk: {checkIn}
                          {log.note ? ` · ${log.note}` : ""}
                        </Text>
                      </View>
                      <StatusBadge status={statusText} />
                    </View>
                  );
                })}
              </View>
            )}
          </Panel>
        </View>
      </View>

      <Panel
        title="Akses Cepat HR"
        subtitle="Navigasi langsung ke operasional kepegawaian"
        icon={CheckCircle2}
      >
        <View className="flex-row flex-wrap gap-2.5">
          <Button size="sm" onPress={() => router.push("/hr")}>
            <Text className="text-xs text-white">Presensi & Payroll</Text>
          </Button>
          <Button size="sm" variant="outline" onPress={() => router.push("/calendar")}>
            <Text className="text-xs">Kalender Kerja</Text>
          </Button>
          <Button size="sm" variant="outline" onPress={() => router.push("/general-files")}>
            <Text className="text-xs">Dokumen Umum</Text>
          </Button>
        </View>
      </Panel>
    </View>
  );
}
