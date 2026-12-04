import * as React from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Panel, KpiCard, KpiRow } from "@/components/akuntra/basics";
import { StatusBadge } from "@/components/akuntra/status-badge";
import {
  AlertTriangle,
  Boxes,
  Calendar,
  ClipboardCheck,
  FileText,
  FolderKanban,
  ListChecks,
  Presentation,
  Receipt,
  ShoppingCart,
  Target,
  Wrench,
  type LucideIcon,
} from "lucide-react-native";
import { ROLE_LABEL, type Role, type Row } from "@/constants/modules";
import { useApp } from "@/store/app-store";
import { type Tone } from "@/tokens";
import { tanggal } from "@/lib/format";
import { DashboardGreeting } from "./dashboard-greeting";
import { ProjectOverviewCard } from "./project-overview-card";
import { QuickActionsCard } from "./quick-actions-card";
import { PendingValuationCard } from "./pending-valuation-banner";

interface CustomRoleDashboardProps {
  user: {
    id?: string | number;
    name: string;
    role: string;
    roleLabel?: string;
  };
  data: Record<string, Row[]>;
  approvals: { id: string; title?: string; subtitle?: string; status?: string; module?: string }[];
  isMobile: boolean;
}

type DynamicKpi = {
  key: string;
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  tone?: Tone;
  href: string;
};

function isUserInTeam(project: Row, userName: string): boolean {
  const target = userName.trim().toLowerCase();
  if (!target) return false;
  if (String(project.pm || "").trim().toLowerCase() === target) return true;
  const tim = String(project.tim || "").toLowerCase();
  return tim.split(",").some((member) => member.trim() === target);
}

/** Dashboard dinamis untuk semua custom role berdasarkan hak akses modul di Role Matrix. */
export function CustomRoleDashboard({ user, data, approvals, isMobile }: CustomRoleDashboardProps) {
  const router = useRouter();
  const { can } = useApp();

  const roleTitle = user.roleLabel || ROLE_LABEL[user.role as Role] || user.role;

  const hasAccess = (mod: string) => can(mod, "L") || can(mod, "M");
  const canProjects = hasAccess("projects");
  const canTasks = hasAccess("tasks");
  const canSurveys = hasAccess("surveys");
  const canApprovals = can("approvals", "V") || hasAccess("approvals");
  const canPr = hasAccess("purchase-requests");
  const canLeads = hasAccess("leads");
  const canQuotations = hasAccess("quotations");
  const canPoc = hasAccess("poc-reports");
  const canVisit = hasAccess("visit-reports");
  const canMaintenance = hasAccess("maintenance-reports");
  const canInvoices = hasAccess("invoices");
  const canAccounting = hasAccess("accounting");
  const canStock = hasAccess("stock");

  const allProjects = React.useMemo(() => data.projects ?? [], [data.projects]);
  const activeProjects = React.useMemo(
    () => allProjects.filter((p) => p.status !== "Selesai" && p.status !== "SELESAI"),
    [allProjects],
  );
  const myActiveProjects = React.useMemo(
    () => activeProjects.filter((p) => isUserInTeam(p, user.name)),
    [activeProjects, user.name],
  );
  const projectsToShow = myActiveProjects.length > 0 ? myActiveProjects : activeProjects;

  const allTasks = React.useMemo(() => data.tasks ?? [], [data.tasks]);
  const openTasks = React.useMemo(
    () => allTasks.filter((t) => t.status !== "DONE" && t.status !== "Selesai"),
    [allTasks],
  );
  const myOpenTasks = React.useMemo(() => {
    const me = user.name.trim().toLowerCase();
    return openTasks.filter((t) => String(t.pic || t.assignee || "").trim().toLowerCase() === me);
  }, [openTasks, user.name]);
  const tasksToShow = myOpenTasks.length > 0 ? myOpenTasks : openTasks;
  const blockedTasksCount = React.useMemo(
    () => openTasks.filter((t) => t.status === "BLOCKED").length,
    [openTasks],
  );

  const activeSurveys = React.useMemo(
    () =>
      (data.surveys ?? []).filter(
        (s) => s.status === "Berjalan" || s.status === "Dijadwalkan" || s.status === "Diminta",
      ),
    [data.surveys],
  );

  const pendingApprovals = React.useMemo(
    () => (approvals ?? []).filter((a) => !a.status || a.status === "PENDING" || a.status === "Menunggu"),
    [approvals],
  );

  const pendingPrs = React.useMemo(
    () =>
      (data["purchase-requests"] ?? []).filter(
        (r) => r.status === "Diajukan" || r.status === "Cek stok",
      ),
    [data],
  );

  const activeLeads = React.useMemo(
    () => (data.leads ?? []).filter((l) => l.status !== "Won" && l.status !== "Lost"),
    [data.leads],
  );

  const activeQuotations = React.useMemo(
    () =>
      (data.quotations ?? []).filter(
        (q) => q.status !== "Ditolak" && q.status !== "Kedaluwarsa",
      ),
    [data.quotations],
  );

  const activePocAndVisit = React.useMemo(() => {
    const poc = canPoc
      ? (data["poc-reports"] ?? []).filter((r) => r.status !== "Completed" && r.status !== "Cancelled")
      : [];
    const visit = canVisit
      ? (data["visit-reports"] ?? []).filter((r) => r.status !== "Completed" && r.status !== "Cancelled")
      : [];
    return [...poc, ...visit];
  }, [canPoc, canVisit, data]);

  const activeMaintenance = React.useMemo(
    () =>
      (data["maintenance-reports"] ?? []).filter(
        (m) => m.status === "Scheduled" || m.status === "In_Progress",
      ),
    [data],
  );

  const unpaidInvoices = React.useMemo(
    () =>
      (data.invoices ?? []).filter(
        (inv) => inv.status !== "Lunas" && inv.status !== "Dibatalkan" && inv.status !== "Batal",
      ),
    [data.invoices],
  );

  const lowStockCount = React.useMemo(
    () =>
      (data.products ?? []).filter(
        (p) => Number(p.minStok ?? p.minStock ?? 0) > 0 && Number(p.stok ?? p.stock ?? 0) <= Number(p.minStok ?? p.minStock ?? 0),
      ).length,
    [data.products],
  );

  const kpis = React.useMemo<DynamicKpi[]>(() => {
    const list: DynamicKpi[] = [];
    if (canProjects) {
      list.push({
        key: "projects",
        label: myActiveProjects.length > 0 ? "Proyek Saya" : "Proyek Berjalan",
        value: String(projectsToShow.length),
        hint: myActiveProjects.length > 0 ? "Anda sebagai PM / tim pelaksana" : "Total proyek aktif",
        icon: FolderKanban,
        href: "/projects",
      });
    }
    if (canTasks) {
      list.push({
        key: "tasks",
        label: myOpenTasks.length > 0 ? "Tugas Saya" : "Tugas Terbuka",
        value: String(tasksToShow.length),
        hint: blockedTasksCount > 0 ? `${blockedTasksCount} tugas terhambat` : "Menunggu diselesaikan",
        icon: blockedTasksCount > 0 ? AlertTriangle : ListChecks,
        tone: blockedTasksCount > 0 ? "danger" : "info",
        href: "/tasks",
      });
    }
    if (canSurveys) {
      list.push({
        key: "surveys",
        label: "Jadwal Survey",
        value: String(activeSurveys.length),
        hint: "Survey diminta / berjalan",
        icon: Calendar,
        href: "/surveys",
      });
    }
    if (canApprovals) {
      list.push({
        key: "approvals",
        label: "Persetujuan",
        value: String(pendingApprovals.length),
        hint: "Menunggu keputusan Anda",
        icon: ClipboardCheck,
        tone: pendingApprovals.length > 0 ? "warning" : undefined,
        href: "/approvals",
      });
    }
    if (canPoc || canVisit) {
      list.push({
        key: "poc-visit",
        label: canPoc && canVisit ? "POC & Kunjungan" : canPoc ? "Laporan POC" : "Laporan Kunjungan",
        value: String(activePocAndVisit.length),
        hint: "Kegiatan aktif / direncanakan",
        icon: Presentation,
        href: canPoc ? "/poc-reports" : "/visit-reports",
      });
    }
    if (canPr) {
      list.push({
        key: "pr",
        label: "Permintaan Barang",
        value: String(pendingPrs.length),
        hint: "Diajukan / cek stok",
        icon: ShoppingCart,
        tone: pendingPrs.length > 0 ? "warning" : undefined,
        href: "/purchase-requests",
      });
    }
    if (canLeads) {
      list.push({
        key: "leads",
        label: "Prospek Aktif",
        value: String(activeLeads.length),
        hint: "Dalam pipeline penjualan",
        icon: Target,
        href: "/leads",
      });
    }
    if (canQuotations) {
      list.push({
        key: "quotations",
        label: "Penawaran Aktif",
        value: String(activeQuotations.length),
        hint: "Draf, terkirim, atau negosiasi",
        icon: FileText,
        href: "/quotations",
      });
    }
    if (canMaintenance) {
      list.push({
        key: "maintenance",
        label: "Maintenance Aktif",
        value: String(activeMaintenance.length),
        hint: "Dijadwalkan / berjalan",
        icon: Wrench,
        href: "/maintenance-reports",
      });
    }
    if (canInvoices) {
      list.push({
        key: "invoices",
        label: "Faktur Belum Lunas",
        value: String(unpaidInvoices.length),
        hint: "Menunggu pelunasan",
        icon: Receipt,
        tone: unpaidInvoices.length > 0 ? "warning" : undefined,
        href: "/invoices",
      });
    }
    if (canStock) {
      list.push({
        key: "stock",
        label: "Stok Kritis",
        value: String(lowStockCount),
        hint: "Di bawah batas minimum",
        icon: Boxes,
        tone: lowStockCount > 0 ? "danger" : "success",
        href: "/stock",
      });
    }
    return list.slice(0, 6);
  }, [
    canProjects,
    myActiveProjects.length,
    projectsToShow.length,
    canTasks,
    myOpenTasks.length,
    tasksToShow.length,
    blockedTasksCount,
    canSurveys,
    activeSurveys.length,
    canApprovals,
    pendingApprovals.length,
    canPoc,
    canVisit,
    activePocAndVisit.length,
    canPr,
    pendingPrs.length,
    canLeads,
    activeLeads.length,
    canQuotations,
    activeQuotations.length,
    canMaintenance,
    activeMaintenance.length,
    canInvoices,
    unpaidInvoices.length,
    canStock,
    lowStockCount,
  ]);

  const showRightPanel = canTasks || canApprovals || canSurveys || canAccounting;

  return (
    <View className="gap-6">
      <DashboardGreeting name={user.name} roleTitle={roleTitle} />

      {kpis.length > 0 ? (
        <KpiRow>
          {kpis.map((item) => (
            <KpiCard
              key={item.key}
              label={item.label}
              value={item.value}
              hint={item.hint}
              tone={item.tone}
              icon={item.icon}
              onPress={() => router.push(item.href as any)}
            />
          ))}
        </KpiRow>
      ) : null}

      {canProjects || showRightPanel ? (
        <View className={isMobile ? "gap-6" : "flex-row gap-6 items-start"}>
          {canProjects ? (
            <View className={isMobile ? "w-full" : showRightPanel ? "flex-[1.4]" : "w-full"}>
              <ProjectOverviewCard
                projects={projectsToShow}
                onViewAll={() => router.push("/projects")}
              />
            </View>
          ) : null}

          {showRightPanel ? (
            <View className={isMobile ? "w-full gap-6" : "flex-1 gap-6"}>
              {canTasks ? (
                <Panel
                  title={myOpenTasks.length > 0 ? "Tugas Saya" : "Tugas Terbuka"}
                  subtitle="Pekerjaan yang perlu diselesaikan"
                  icon={ListChecks}
                  right={
                    <Button variant="ghost" size="sm" onPress={() => router.push("/tasks")}>
                      <Text className="text-primary text-xs font-semibold">Lihat Semua</Text>
                    </Button>
                  }
                >
                  {tasksToShow.length === 0 ? (
                    <Text className="text-muted-foreground py-6 text-center text-xs">
                      Semua tugas telah selesai.
                    </Text>
                  ) : (
                    <View className="gap-2.5">
                      {tasksToShow.slice(0, 5).map((t) => (
                        <Pressable
                          key={t.id}
                          onPress={() =>
                            router.push(
                              t.projectId ? (`/projects/${t.projectId}` as any) : ("/tasks" as any),
                            )
                          }
                          className="bg-card border-border/70 rounded-xl border p-3 gap-1.5 active:opacity-80"
                        >
                          <View className="flex-row items-start justify-between gap-2">
                            <Text className="text-xs font-bold text-foreground flex-1" numberOfLines={2}>
                              {t.nama || t.name || "Tugas"}
                            </Text>
                            <StatusBadge status={t.status || "TODO"} />
                          </View>
                          <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                            {t.pic || "Belum ditugaskan"}
                            {t.tenggat ? ` · Tenggat ${tanggal(t.tenggat)}` : ""}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </Panel>
              ) : null}

              {canApprovals && pendingApprovals.length > 0 ? (
                <Panel
                  title="Menunggu Persetujuan"
                  subtitle={`${pendingApprovals.length} item perlu ditinjau`}
                  icon={ClipboardCheck}
                  right={
                    <Button variant="ghost" size="sm" onPress={() => router.push("/approvals")}>
                      <Text className="text-primary text-xs font-semibold">Buka</Text>
                    </Button>
                  }
                >
                  <View className="gap-2.5">
                    {pendingApprovals.slice(0, 3).map((ap) => (
                      <Pressable
                        key={ap.id}
                        onPress={() => router.push("/approvals")}
                        className="bg-card border-border/70 rounded-xl border p-3 gap-1 active:opacity-80"
                      >
                        <Text className="text-xs font-bold text-foreground" numberOfLines={1}>
                          {ap.title || "Persetujuan"}
                        </Text>
                        {ap.subtitle ? (
                          <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                            {ap.subtitle}
                          </Text>
                        ) : null}
                      </Pressable>
                    ))}
                  </View>
                </Panel>
              ) : null}

              {canAccounting ? <PendingValuationCard /> : null}

              {!canTasks && canSurveys ? (
                <Panel
                  title="Jadwal Survey Aktif"
                  subtitle="Survey lapangan yang sedang berlangsung"
                  icon={Calendar}
                  right={
                    <Button variant="ghost" size="sm" onPress={() => router.push("/surveys")}>
                      <Text className="text-primary text-xs font-semibold">Lihat Semua</Text>
                    </Button>
                  }
                >
                  {activeSurveys.length === 0 ? (
                    <Text className="text-muted-foreground py-6 text-center text-xs">
                      Tidak ada jadwal survey aktif saat ini.
                    </Text>
                  ) : (
                    <View className="gap-2.5">
                      {activeSurveys.slice(0, 4).map((s) => (
                        <Pressable
                          key={s.id}
                          onPress={() => router.push(`/surveys/${s.id}` as any)}
                          className="bg-card border-border/70 rounded-xl border p-3 gap-1 active:opacity-80"
                        >
                          <View className="flex-row items-center justify-between gap-2">
                            <Text className="text-xs font-bold text-foreground flex-1" numberOfLines={1}>
                              {s.lokasi || s.judul || s.nomor || "Survey"}
                            </Text>
                            <StatusBadge status={s.status || "Dijadwalkan"} />
                          </View>
                          <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                            {s.tanggal ? tanggal(s.tanggal) : "-"}
                            {s.customer && s.customer !== "-" ? ` · ${s.customer}` : ""}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </Panel>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      <QuickActionsCard role={user.role} />

      {kpis.length === 0 && !canProjects && !showRightPanel ? (
        <Panel title="Beranda" subtitle={`Peran: ${roleTitle}`}>
          <Text className="text-muted-foreground text-xs py-4 text-center">
            Gunakan menu navigasi di samping untuk mengakses modul yang tersedia bagi peran Anda.
          </Text>
        </Panel>
      ) : null}
    </View>
  );
}
