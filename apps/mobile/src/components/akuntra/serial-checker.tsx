import * as React from "react";
import { View } from "react-native";
import { AlertCircle, CheckCircle2, Copy, Trash2, TriangleAlert } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { api } from "@/services/api";
import { useApp } from "@/store/app-store";

export interface SerialDuplicateEntry {
  sn: string;
  count: number;
}

export interface SerialInputAnalysis {
  rawTokens: string[];
  rawCount: number;
  uniqueSerials: string[];
  inputDuplicates: SerialDuplicateEntry[];
  /** Jumlah baris ekstra yang duplikat di dalam input (rawCount - uniqueSerials.length). */
  inputDuplicateCount: number;
  /** SN yang juga muncul di baris barang lain dalam dokumen yang sama. */
  crossDuplicates: string[];
}

export interface SerialDbMatch {
  sn: string;
  productId?: number | null;
  productName?: string | null;
  status?: string | null;
  warehouseName?: string | null;
}

export function parseSerialTokens(text: string): string[] {
  return String(text || "")
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function analyzeSerialInput(
  text: string,
  crossLineSerials?: Iterable<string>,
): SerialInputAnalysis {
  const rawTokens = parseSerialTokens(text);
  const counts = new Map<string, { sn: string; count: number }>();
  const uniqueSerials: string[] = [];

  for (const token of rawTokens) {
    const key = token.toLowerCase();
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { sn: token, count: 1 });
      uniqueSerials.push(token);
    }
  }

  const inputDuplicates: SerialDuplicateEntry[] = [];
  counts.forEach((entry) => {
    if (entry.count > 1) {
      inputDuplicates.push(entry);
    }
  });

  const crossSet = new Set<string>();
  if (crossLineSerials) {
    for (const s of crossLineSerials) {
      const clean = String(s || "").trim().toLowerCase();
      if (clean) crossSet.add(clean);
    }
  }
  const crossDuplicates =
    crossSet.size > 0
      ? uniqueSerials.filter((sn) => crossSet.has(sn.toLowerCase()))
      : [];

  return {
    rawTokens,
    rawCount: rawTokens.length,
    uniqueSerials,
    inputDuplicates,
    inputDuplicateCount: rawTokens.length - uniqueSerials.length,
    crossDuplicates,
  };
}

export function dedupeSerialText(
  text: string,
  excludeLowerSet?: Set<string>,
): string {
  const rawTokens = parseSerialTokens(text);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const token of rawTokens) {
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    if (excludeLowerSet?.has(key)) continue;
    seen.add(key);
    result.push(token);
  }
  return result.join("\n");
}

/**
 * Cek SN terhadap database (debounced) + instant match dari cache store `data.serials`.
 * Selalu aman untuk React 19 (tidak memanggil setState sinkron di dalam useEffect).
 */
export function useSerialDbCheck(
  uniqueSerials: string[],
  enabled = true,
): { dbMatches: SerialDbMatch[]; checkingDb: boolean } {
  const { data } = useApp();
  const serialsKey = React.useMemo(
    () => (enabled ? uniqueSerials.slice(0, 500).map((s) => s.toLowerCase()).join("\n") : ""),
    [uniqueSerials, enabled],
  );

  const [apiResult, setApiResult] = React.useState<{
    key: string;
    matches: SerialDbMatch[];
  }>({ key: "", matches: [] });
  const [pendingKey, setPendingKey] = React.useState<string>("");

  React.useEffect(() => {
    if (!enabled || !serialsKey) return;
    let cancelled = false;
    const payloadSerials = uniqueSerials.slice(0, 500);
    const timer = setTimeout(() => {
      if (cancelled) return;
      setPendingKey(serialsKey);
      api<{ existing?: SerialDbMatch[] }>("POST", "/serials/check-duplicates", {
        serials: payloadSerials,
      })
        .then((res) => {
          if (cancelled) return;
          setApiResult({
            key: serialsKey,
            matches: Array.isArray(res?.existing) ? res.existing : [],
          });
          setPendingKey((prev) => (prev === serialsKey ? "" : prev));
        })
        .catch(() => {
          if (cancelled) return;
          setPendingKey((prev) => (prev === serialsKey ? "" : prev));
        });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, serialsKey, uniqueSerials]);

  // Instant fallback dari store lokal sambil menunggu hasil API
  const localMatches = React.useMemo<SerialDbMatch[]>(() => {
    if (!enabled || uniqueSerials.length === 0) return [];
    const storeSerials = (data.serials ?? []) as any[];
    if (storeSerials.length === 0) return [];
    const storeMap = new Map<string, any>();
    for (const row of storeSerials) {
      const k = String(row.sn || "").trim().toLowerCase();
      if (k) storeMap.set(k, row);
    }
    const found: SerialDbMatch[] = [];
    for (const sn of uniqueSerials) {
      const hit = storeMap.get(sn.toLowerCase());
      if (hit) {
        found.push({
          sn: String(hit.sn || sn),
          productId: hit.productId ? Number(hit.productId) : null,
          productName: hit.produk || hit.productName || null,
          status: hit.status || hit.rawStatus || null,
          warehouseName: hit.gudang || hit.warehouseName || null,
        });
      }
    }
    return found;
  }, [enabled, uniqueSerials, data.serials]);

  const dbMatches = React.useMemo<SerialDbMatch[]>(() => {
    if (!enabled || !serialsKey) return [];
    if (apiResult.key === serialsKey) return apiResult.matches;
    return localMatches;
  }, [enabled, serialsKey, apiResult, localMatches]);

  const checkingDb = Boolean(enabled && serialsKey && pendingKey === serialsKey);
  return { dbMatches, checkingDb };
}

interface SerialCheckSummaryProps {
  analysis: SerialInputAnalysis;
  dbMatches?: SerialDbMatch[];
  checkingDb?: boolean;
  targetQty?: number | null;
  requireExactTarget?: boolean;
  onRemoveDuplicates?: () => void;
  onRemoveExistingDb?: () => void;
  compact?: boolean;
}

export function SerialCheckSummary({
  analysis,
  dbMatches = [],
  checkingDb = false,
  targetQty,
  requireExactTarget = false,
  onRemoveDuplicates,
  onRemoveExistingDb,
  compact = false,
}: SerialCheckSummaryProps) {
  const dbLowerSet = React.useMemo(
    () => new Set(dbMatches.map((m) => m.sn.toLowerCase())),
    [dbMatches],
  );
  const crossLowerSet = React.useMemo(
    () => new Set(analysis.crossDuplicates.map((s) => s.toLowerCase())),
    [analysis.crossDuplicates],
  );

  const validReadyCount = React.useMemo(
    () =>
      analysis.uniqueSerials.filter(
        (sn) => !dbLowerSet.has(sn.toLowerCase()) && !crossLowerSet.has(sn.toLowerCase()),
      ).length,
    [analysis.uniqueSerials, dbLowerSet, crossLowerSet],
  );

  const hasTarget = typeof targetQty === "number" && targetQty > 0;
  const totalDupIssues =
    analysis.inputDuplicateCount + analysis.crossDuplicates.length + dbMatches.length;

  const targetDiff = hasTarget ? validReadyCount - targetQty : 0;
  const targetToneClass = !hasTarget
    ? ""
    : targetDiff === 0
      ? "bg-emerald-500/15 border-emerald-500/40"
      : targetDiff < 0
        ? "bg-amber-500/15 border-amber-500/40"
        : "bg-rose-500/15 border-rose-500/40";
  const targetTextClass = !hasTarget
    ? ""
    : targetDiff === 0
      ? "text-emerald-600 dark:text-emerald-400"
      : targetDiff < 0
        ? "text-amber-600 dark:text-amber-400"
        : "text-rose-600 dark:text-rose-400";

  return (
    <View className={compact ? "gap-1.5" : "gap-2"}>
      {/* Baris Counter Ringkas */}
      <View className="flex-row flex-wrap items-center gap-1.5">
        {hasTarget ? (
          <View className={`flex-row items-center gap-1 rounded-lg border px-2 py-1 ${targetToneClass}`}>
            {targetDiff === 0 ? (
              <CheckCircle2 size={12} color="#10b981" />
            ) : (
              <AlertCircle size={12} color={targetDiff < 0 ? "#f59e0b" : "#e11d48"} />
            )}
            <Text className={`text-[11px] font-semibold ${targetTextClass}`}>
              Target: {validReadyCount}/{targetQty} unit
              {targetDiff === 0
                ? " (Pas)"
                : targetDiff < 0
                  ? ` (Kurang ${Math.abs(targetDiff)})`
                  : ` (Lebih ${targetDiff})`}
            </Text>
          </View>
        ) : null}

        <View className="rounded-lg border border-border bg-panel/70 px-2 py-1">
          <Text className="text-[11px] font-medium text-foreground">
            Di-scan: {analysis.rawCount}
          </Text>
        </View>

        <View className="rounded-lg border border-primary/30 bg-primary/10 px-2 py-1">
          <Text className="text-[11px] font-semibold text-primary">
            Siap: {validReadyCount}
          </Text>
        </View>

        <View
          className={`rounded-lg border px-2 py-1 ${
            totalDupIssues > 0
              ? "border-rose-500/40 bg-rose-500/15"
              : "border-border bg-panel/70"
          }`}
        >
          <Text
            className={`text-[11px] ${
              totalDupIssues > 0
                ? "font-semibold text-rose-600 dark:text-rose-400"
                : "font-medium text-muted-foreground"
            }`}
          >
            Duplikat: {totalDupIssues}
          </Text>
        </View>

        {checkingDb ? (
          <Text className="text-[10px] text-muted-foreground">Mengecek DB...</Text>
        ) : null}
      </View>

      {/* Peringatan Duplikat di Input */}
      {analysis.inputDuplicates.length > 0 ? (
        <View className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 gap-1.5">
          <View className="flex-row items-center justify-between flex-wrap gap-2">
            <View className="flex-row items-center gap-1.5 flex-1">
              <Copy size={13} color="#d97706" />
              <Text className="text-[11px] font-bold text-amber-700 dark:text-amber-400 flex-1">
                Terdeteksi {analysis.inputDuplicates.length} SN duplikat di input ({analysis.inputDuplicateCount} baris ganda)
              </Text>
            </View>
            {onRemoveDuplicates ? (
              <Button size="sm" variant="outline" onPress={onRemoveDuplicates} className="h-7 px-2.5">
                <Trash2 size={12} color="#d97706" />
                <Text className="text-[11px]">Hapus Duplikat</Text>
              </Button>
            ) : null}
          </View>
          <Text className="text-[11px] font-mono text-foreground leading-relaxed">
            {analysis.inputDuplicates
              .slice(0, 8)
              .map((d) => `${d.sn} (${d.count}x)`)
              .join(", ")}
            {analysis.inputDuplicates.length > 8
              ? ` (+${analysis.inputDuplicates.length - 8} lainnya)`
              : ""}
          </Text>
        </View>
      ) : null}

      {/* Peringatan Duplikat Lintas Baris Barang */}
      {analysis.crossDuplicates.length > 0 ? (
        <View className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 gap-1">
          <View className="flex-row items-center gap-1.5">
            <TriangleAlert size={13} color="#e11d48" />
            <Text className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
              {analysis.crossDuplicates.length} SN sudah dimasukkan di baris barang lain pada dokumen ini:
            </Text>
          </View>
          <Text className="text-[11px] font-mono text-foreground leading-relaxed">
            {analysis.crossDuplicates.slice(0, 8).join(", ")}
            {analysis.crossDuplicates.length > 8
              ? ` (+${analysis.crossDuplicates.length - 8} lainnya)`
              : ""}
          </Text>
        </View>
      ) : null}

      {/* Peringatan SN Sudah Terdaftar di Sistem (DB) */}
      {dbMatches.length > 0 ? (
        <View className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 gap-1.5">
          <View className="flex-row items-center justify-between flex-wrap gap-2">
            <View className="flex-row items-center gap-1.5 flex-1">
              <TriangleAlert size={13} color="#e11d48" />
              <Text className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex-1">
                {dbMatches.length} SN sudah terdaftar di sistem (tidak bisa didaftarkan ulang)
              </Text>
            </View>
            {onRemoveExistingDb ? (
              <Button size="sm" variant="outline" onPress={onRemoveExistingDb} className="h-7 px-2.5">
                <Trash2 size={12} color="#e11d48" />
                <Text className="text-[11px]">Hapus yang Sudah Ada</Text>
              </Button>
            ) : null}
          </View>
          <Text className="text-[11px] font-mono text-foreground leading-relaxed">
            {dbMatches
              .slice(0, 6)
              .map((m) => (m.productName ? `${m.sn} (${m.productName})` : m.sn))
              .join(", ")}
            {dbMatches.length > 6 ? ` (+${dbMatches.length - 6} lainnya)` : ""}
          </Text>
        </View>
      ) : null}

      {requireExactTarget && hasTarget && targetDiff !== 0 && totalDupIssues === 0 ? (
        <Text className="text-[11px] text-amber-600 dark:text-amber-400">
          Jumlah SN unik siap simpan ({validReadyCount}) harus sama dengan target ({targetQty}).
        </Text>
      ) : null}
    </View>
  );
}
