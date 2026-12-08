import * as React from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleDot,
  Package,
  Plus,
  Trash2,
} from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Text } from "@/components/ui/text";
import { Chip } from "@/components/akuntra/basics";
import { StatusBadge } from "@/components/akuntra/status-badge";
import { type Row } from "@/constants/modules";
import { tanggal } from "@/lib/format";
import { cn } from "@/lib/utils";
import { colors } from "@/tokens";

export type TaskViewMode = "kanban" | "daftar";

export const TASK_STATUS_OPTIONS = [
  { value: "TODO", label: "To Do", progress: 0 },
  { value: "PENDING", label: "Pending", progress: 25 },
  { value: "IN PROGRESS", label: "In Progress", progress: 50 },
  { value: "TESTED", label: "Tested / Review", progress: 85 },
  { value: "DONE", label: "Selesai (Done)", progress: 100 },
  { value: "BLOCKED", label: "Blocked", progress: 25 },
  { value: "REJECTED", label: "Ditolak (Rejected)", progress: 0 },
] as const;

const PRIMARY_KANBAN_STATUSES = ["TODO", "PENDING", "IN PROGRESS", "TESTED", "DONE"] as const;
const EXTRA_KANBAN_STATUSES = ["BLOCKED", "REJECTED"] as const;

type ColumnMeta = {
  label: string;
  description: string;
  accent: string;
  isDone?: boolean;
};

const COLUMN_META: Record<string, ColumnMeta> = {
  TODO: {
    label: "To Do",
    description: "Tugas belum dimulai",
    accent: "#10b981",
  },
  "IN PROGRESS": {
    label: "In Progress",
    description: "Sedang dikerjakan aktif",
    accent: "#f59e0b",
  },
  TESTED: {
    label: "In Review",
    description: "Menunggu pengujian / review",
    accent: "#8b5cf6",
  },
  DONE: {
    label: "Done",
    description: "Pekerjaan telah selesai",
    accent: "#16a34a",
    isDone: true,
  },
  PENDING: {
    label: "Pending",
    description: "Menunggu tindak lanjut",
    accent: "#3b82f6",
  },
  BLOCKED: {
    label: "Blocked",
    description: "Ada kendala / hambatan",
    accent: "#ef4444",
  },
  REJECTED: {
    label: "Rejected",
    description: "Tugas ditolak / dibatalkan",
    accent: "#dc2626",
  },
};

function getInitials(name?: string | null): string {
  const clean = String(name || "").trim();
  if (!clean || clean === "-") return "?";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

function isOverdueDate(raw?: string | null): boolean {
  if (!raw) return false;
  const due = new Date(raw);
  if (Number.isNaN(due.getTime())) return false;
  // Bandingkan batas hari dalam WIB (UTC+7)
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  const nowWibDay = Math.floor((Date.now() + wibOffsetMs) / 86_400_000);
  const dueWibDay = Math.floor((due.getTime() + wibOffsetMs) / 86_400_000);
  return dueWibDay < nowWibDay;
}

export function normalizeTaskStatus(raw?: string | null): string {
  const s = String(raw || "TODO").trim().toUpperCase().replace(/_/g, " ");
  if (s === "SELESAI") return "DONE";
  if (s === "BERJALAN") return "IN PROGRESS";
  return s || "TODO";
}

export function taskProgressForStatus(status: string): number {
  const norm = normalizeTaskStatus(status);
  const found = TASK_STATUS_OPTIONS.find((o) => o.value === norm);
  return found ? found.progress : 0;
}

export function TaskViewToggle({
  view,
  onView,
}: {
  view: TaskViewMode;
  onView: (v: TaskViewMode) => void;
}) {
  return (
    <View className="flex-row items-center gap-1.5">
      <Chip label="Kanban" active={view === "kanban"} onPress={() => onView("kanban")} />
      <Chip label="Daftar" active={view === "daftar"} onPress={() => onView("daftar")} />
    </View>
  );
}

export function TaskStatusDropdown({
  task,
  onSelectStatus,
  compact = false,
}: {
  task: Row;
  onSelectStatus: (task: Row, nextStatus: string) => void | Promise<unknown>;
  compact?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const current = normalizeTaskStatus(task.status);
  const currentOption = TASK_STATUS_OPTIONS.find((o) => o.value === current);

  async function pick(nextStatus: string) {
    if (nextStatus === current) {
      setOpen(false);
      return;
    }
    setOpen(false);
    setBusy(true);
    try {
      await onSelectStatus(task, nextStatus);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        loading={busy}
        onPress={() => setOpen(true)}
        className={cn(
          "border-border/90 bg-background gap-1",
          compact ? "h-7 px-2 rounded-md" : "h-8 px-2.5",
        )}
      >
        <Text className={cn("font-medium text-foreground", compact ? "text-[11px]" : "text-xs")}>
          {currentOption?.label ?? current}
        </Text>
        <ChevronDown size={12} color={colors.muted} />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent mobileMode="modal" className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>Ubah Status Tugas</DialogTitle>
          </DialogHeader>
          <View className="gap-1.5 py-1">
            {TASK_STATUS_OPTIONS.map((opt) => {
              const active = opt.value === current;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => void pick(opt.value)}
                  className={cn(
                    "flex-row items-center justify-between rounded-lg border px-3 py-2.5 active:opacity-80",
                    active ? "border-primary bg-primary/10" : "border-border bg-card",
                  )}
                >
                  <View className="flex-row items-center gap-2">
                    <StatusBadge status={opt.value} />
                    <Text className={cn("text-xs", active ? "font-semibold text-primary" : "text-foreground")}>
                      {opt.label}
                    </Text>
                  </View>
                  {active ? <Check size={15} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function TaskBoardView({
  tasks,
  view,
  showProject = false,
  onSelectTask,
  onChangeStatus,
  onDeleteTask,
  onAddTask,
  emptyText = "Belum ada tugas.",
}: {
  tasks: Row[];
  view: TaskViewMode;
  showProject?: boolean;
  onSelectTask: (task: Row) => void;
  onChangeStatus: (task: Row, nextStatus: string) => void | Promise<unknown>;
  onDeleteTask?: (task: Row) => void | Promise<unknown>;
  onAddTask?: () => void;
  emptyText?: string;
}) {
  const kanbanColumns = React.useMemo(() => {
    const extrasWithData = EXTRA_KANBAN_STATUSES.filter((st) =>
      tasks.some((t) => normalizeTaskStatus(t.status) === st),
    );
    return [...PRIMARY_KANBAN_STATUSES, ...extrasWithData];
  }, [tasks]);

  if (view === "daftar" && tasks.length === 0) {
    return (
      <Text className="text-muted-foreground py-6 text-center text-sm">
        {emptyText}
      </Text>
    );
  }

  if (view === "daftar") {
    return (
      <View className="gap-2.5">
        {tasks.map((t) => {
          const isDone = normalizeTaskStatus(t.status) === "DONE";
          return (
            <View
              key={t.id}
              className={cn(
                "rounded-xl border border-border bg-card p-3.5",
                Platform.OS === "web" && "transition-colors hover:border-primary/50",
                t.parent ? "ml-5 border-l-4 border-l-primary/50" : "",
              )}
            >
              <View className="flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <Pressable
                  className="w-full sm:flex-1 sm:min-w-0 sm:pr-3 active:opacity-75"
                  onPress={() => onSelectTask(t)}
                  accessibilityRole="button"
                >
                  <Text className={cn("text-sm font-semibold text-foreground", isDone && "line-through text-muted-foreground")}>
                    {t.nama || t.name}
                  </Text>
                  {t.deskripsi ? (
                    <Text className="text-muted-foreground text-xs mt-0.5" numberOfLines={2}>
                      {t.deskripsi}
                    </Text>
                  ) : null}
                  <Text className="text-text-secondary text-xs mt-1.5">
                    {showProject && t.project ? `Project: ${t.project} · ` : ""}
                    {t.pic || "-"} · tenggat {tanggal(t.tenggat)}
                    {t.perluBarang ? " · perlu barang" : ""}
                  </Text>
                </Pressable>

                <View className="flex-row flex-wrap items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50 shrink-0">
                  <StatusBadge status={t.status} />
                  <View className="flex-row items-center gap-1.5">
                    <TaskStatusDropdown task={t} onSelectStatus={onChangeStatus} />
                    {onDeleteTask ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        onPress={() => onDeleteTask(t)}
                      >
                        <Trash2 size={14} color={colors.danger} />
                      </Button>
                    ) : null}
                  </View>
                </View>
              </View>
            </View>
          );
        })}
      </View>
    );
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator
      contentContainerStyle={{ minWidth: "100%" }}
      contentContainerClassName="gap-3 pb-3 items-stretch"
    >
      {kanbanColumns.map((colStatus, colIdx) => {
        const colTasks = tasks.filter((t) => normalizeTaskStatus(t.status) === colStatus);
        const meta = COLUMN_META[colStatus] ?? {
          label: colStatus,
          description: "",
          accent: colors.muted,
        };
        const canMoveLeft = colIdx > 0;
        const canMoveRight = colIdx < kanbanColumns.length - 1;

        return (
          <View
            key={colStatus}
            className="bg-panel border-border min-w-[290px] flex-1 rounded-xl border flex-col overflow-hidden"
            style={{ minHeight: Platform.OS === "web" ? 560 : 460, maxHeight: 680 }}
          >
            {/* GitHub Projects-style column header */}
            <View className="px-3.5 pt-3 pb-2.5 gap-1">
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-row items-center gap-2 min-w-0 flex-1">
                  {meta.isDone ? (
                    <CheckCircle2 size={15} color={meta.accent} strokeWidth={2.25} />
                  ) : (
                    <Circle size={14} color={meta.accent} strokeWidth={2.5} />
                  )}
                  <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
                    {meta.label}
                  </Text>
                  <View className="bg-background border-border rounded-full border px-2 py-0.5">
                    <Text className="text-[11px] font-semibold text-muted-foreground">
                      {colTasks.length}
                    </Text>
                  </View>
                </View>
                {onAddTask ? (
                  <Pressable
                    onPress={onAddTask}
                    accessibilityLabel="Tambah tugas"
                    className="size-6 items-center justify-center rounded-md active:opacity-70"
                  >
                    <Plus size={15} color={colors.muted} />
                  </Pressable>
                ) : null}
              </View>
              {meta.description ? (
                <Text className="text-[11px] text-muted-foreground" numberOfLines={1}>
                  {meta.description}
                </Text>
              ) : null}
            </View>

            {/* Vertically scrollable task cards */}
            <ScrollView
              nestedScrollEnabled
              showsVerticalScrollIndicator
              className="flex-1"
              contentContainerClassName="px-2.5 pb-2.5 gap-2"
            >
              {colTasks.length === 0 ? (
                <View className="py-10 px-3 items-center justify-center">
                  <Text className="text-muted-foreground/70 text-xs">Belum ada tugas</Text>
                </View>
              ) : (
                colTasks.map((t) => {
                  const isDone = normalizeTaskStatus(t.status) === "DONE";
                  const isOverdue = !isDone && isOverdueDate(t.tenggat ? String(t.tenggat) : null);
                  const initials = getInitials(t.pic);

                  return (
                    <View
                      key={t.id}
                      className={cn(
                        "rounded-lg border border-border bg-card p-3 gap-2",
                        Platform.OS === "web" && "transition-colors hover:border-primary/60",
                      )}
                    >
                      <Pressable
                        onPress={() => onSelectTask(t)}
                        accessibilityRole="button"
                        className="gap-1.5 active:opacity-75"
                      >
                        {/* Top metadata row: icon + project/#id + assignee avatar */}
                        <View className="flex-row items-center justify-between gap-2">
                          <View className="flex-row items-center gap-1.5 min-w-0 flex-1">
                            {isDone ? (
                              <CheckCircle2 size={13} color={meta.accent} />
                            ) : (
                              <CircleDot size={13} color={meta.accent} />
                            )}
                            <Text className="text-[11px] text-muted-foreground font-medium" numberOfLines={1}>
                              {showProject && t.project ? `${t.project} #${t.id}` : `Tugas #${t.id}`}
                            </Text>
                          </View>
                          <View
                            className="size-6 rounded-full bg-primary/15 border border-primary/30 items-center justify-center shrink-0"
                            accessibilityLabel={t.pic ? `PIC ${t.pic}` : "Belum ada PIC"}
                          >
                            <Text className="text-[10px] font-bold text-primary">{initials}</Text>
                          </View>
                        </View>

                        {/* Task title */}
                        <Text
                          className="text-[13px] font-semibold leading-snug text-foreground"
                          numberOfLines={2}
                        >
                          {t.nama || t.name}
                        </Text>

                        {/* Optional short description */}
                        {t.deskripsi ? (
                          <Text className="text-muted-foreground text-xs leading-relaxed" numberOfLines={2}>
                            {t.deskripsi}
                          </Text>
                        ) : null}

                        {/* Compact metadata pills */}
                        <View className="flex-row flex-wrap items-center gap-1.5 pt-0.5">
                          {t.tenggat ? (
                            <View
                              className={cn(
                                "flex-row items-center gap-1 rounded-md border px-1.5 py-0.5",
                                isOverdue
                                  ? "border-danger/40 bg-danger/10"
                                  : "border-border/80 bg-panel",
                              )}
                            >
                              <Calendar size={10} color={isOverdue ? colors.danger : colors.muted} />
                              <Text
                                className={cn(
                                  "text-[10px] font-medium",
                                  isOverdue ? "text-danger" : "text-muted-foreground",
                                )}
                              >
                                {tanggal(t.tenggat)}
                              </Text>
                            </View>
                          ) : null}
                          {t.pic && t.pic !== "-" ? (
                            <View className="rounded-md border border-border/80 bg-panel px-1.5 py-0.5">
                              <Text className="text-[10px] text-muted-foreground" numberOfLines={1}>
                                {t.pic}
                              </Text>
                            </View>
                          ) : null}
                          {t.perluBarang ? (
                            <View className="flex-row items-center gap-1 rounded-md border border-warning/40 bg-warning/10 px-1.5 py-0.5">
                              <Package size={10} color={colors.warning} />
                              <Text className="text-[10px] font-medium text-warning">Perlu barang</Text>
                            </View>
                          ) : null}
                        </View>
                      </Pressable>

                      {/* Compact action footer */}
                      <View className="flex-row items-center justify-between gap-1.5 pt-2 border-t border-border/50">
                        <TaskStatusDropdown task={t} onSelectStatus={onChangeStatus} compact />
                        <View className="flex-row items-center gap-0.5">
                          {canMoveLeft ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              onPress={() => onChangeStatus(t, kanbanColumns[colIdx - 1]!)}
                            >
                              <ChevronLeft size={14} color={colors.muted} />
                            </Button>
                          ) : null}
                          {canMoveRight ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              onPress={() => onChangeStatus(t, kanbanColumns[colIdx + 1]!)}
                            >
                              <ChevronRight size={14} color={colors.primary} />
                            </Button>
                          ) : null}
                          {onDeleteTask ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              onPress={() => onDeleteTask(t)}
                            >
                              <Trash2 size={13} color={colors.danger} />
                            </Button>
                          ) : null}
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            {/* GitHub Projects-style bottom '+ Tambah tugas' bar */}
            {onAddTask ? (
              <Pressable
                onPress={onAddTask}
                className="flex-row items-center gap-1.5 border-t border-border/60 px-3.5 py-2.5 active:opacity-75"
              >
                <Plus size={14} color={colors.muted} />
                <Text className="text-xs font-medium text-muted-foreground">Tambah tugas</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}
