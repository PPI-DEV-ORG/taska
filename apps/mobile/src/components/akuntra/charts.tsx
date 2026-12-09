import * as React from "react";
import { Platform, Pressable, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { Text } from "@/components/ui/text";
import { Panel } from "@/components/akuntra/basics";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { chartSeries, colors } from "@/tokens";

const safeNonNeg = (v: number): number => (Number.isFinite(v) ? Math.max(0, v) : 0);

export type Series = { name: string; color: string };

export function ChartCard({
  title,
  subtitle,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { isMobile } = useBreakpoint();
  return (
    <Panel
      title={title}
      subtitle={subtitle}
      right={right}
      className={isMobile ? "w-full" : "min-w-[280px] flex-1"}
    >
      {children}
    </Panel>
  );
}

function Legend({ series }: { series: Series[] }) {
  return (
    <View className="mt-3 flex-row flex-wrap items-center justify-center gap-4">
      {series.map((s) => (
        <View key={s.name} className="flex-row items-center gap-1.5">
          <View className="size-2.5 rounded-full" style={{ backgroundColor: s.color }} />
          <Text className="text-muted-foreground text-[12px] font-medium">{s.name}</Text>
        </View>
      ))}
    </View>
  );
}

/** Batang vertikal, satu atau beberapa seri (maksimal 5). Grid redup, legenda di bawah. */
export function BarChart({
  data,
  series,
  format = (n) => String(n),
  height = 170,
}: {
  data: { label: string; values: number[] }[];
  series: Series[];
  format?: (n: number) => string;
  height?: number;
}) {
  const max = Math.max(1, ...data.flatMap((d) => d.values));
  const yTicks = [
    { p: 1, label: format(max) },
    { p: 0.5, label: format(Math.round(max * 0.5 * 10) / 10) },
    { p: 0, label: "0" },
  ];

  return (
    <View>
      <View className="flex-row items-end">
        {/* Y-axis labels */}
        <View style={{ height }} className="w-12 relative justify-between pb-1 pr-2">
          {yTicks.map((t) => (
            <View
              key={t.p}
              className="absolute right-2"
              style={{ bottom: t.p * (height - 30) }}
            >
              <Text className="text-[10px] text-muted-foreground text-right font-medium" numberOfLines={1}>
                {t.label}
              </Text>
            </View>
          ))}
        </View>

        {/* Chart bars & grid */}
        <View className="flex-1">
          <View style={{ height }} className="relative flex-row items-end gap-2 pt-6">
            {[0, 0.5, 1].map((p) => (
              <View
                key={p}
                className="absolute left-0 right-0"
                style={{ bottom: p * (height - 30) + 6, height: 1, backgroundColor: colors.border }}
              />
            ))}
            {data.map((d) => (
              <View key={d.label} className="flex-1 flex-row items-end justify-center gap-1.5" style={{ height: "100%" }}>
                {d.values.map((v, i) => (
                  <View key={i} className="flex-1 items-center justify-end" style={{ maxWidth: 32, height: "100%" }}>
                    {v > 0 ? (
                      <Text className="text-foreground font-semibold mb-1 text-[10px] text-center" numberOfLines={1}>
                        {format(v)}
                      </Text>
                    ) : null}
                    <View
                      style={{
                        height: Math.max(4, (v / max) * (height - 48)),
                        width: "100%",
                        backgroundColor: series[i]?.color ?? chartSeries[i % chartSeries.length],
                        borderTopLeftRadius: 6,
                        borderTopRightRadius: 6,
                      }}
                    />
                  </View>
                ))}
              </View>
            ))}
          </View>
          <View className="mt-2.5 flex-row gap-2">
            {data.map((d) => (
              <Text key={d.label} className="text-muted-foreground flex-1 text-center text-[11px] font-medium" numberOfLines={1}>
                {d.label}
              </Text>
            ))}
          </View>
        </View>
      </View>
      {series.length > 1 || data.length > 7 ? <Legend series={series} /> : null}
    </View>
  );
}

/** Batang horizontal untuk distribusi (sumber lead, alasan Lost, kategori). */
export function HBarChart({
  data,
  format = (n) => String(n),
}: {
  data: { label: string; value: number; color?: string; text?: string; [k: string]: any }[];
  format?: (n: number, item?: any) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View className="gap-3">
      {data.map((d, i) => (
        <View key={d.label} className="gap-1">
          <View className="flex-row justify-between gap-2">
            <Text className="flex-1 text-xs font-medium text-foreground" numberOfLines={1}>
              {d.label}
            </Text>
            <Text className="text-muted-foreground text-xs font-semibold">
              {d.text ?? format(d.value, d)}
            </Text>
          </View>
          <View className="bg-muted/40 h-2.5 overflow-hidden rounded-full">
            <View
              style={{
                width: `${(safeNonNeg(d.value) / max) * 100}%`,
                backgroundColor: d.color ?? chartSeries[i % chartSeries.length],
                height: "100%",
                borderRadius: 999,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Funnel lead: lebar batang mengikuti jumlah, label jelas. */
export function Funnel({
  data,
  format = (n) => String(n),
}: {
  data: { label: string; value: number }[];
  format?: (n: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View className="gap-2.5">
      {data.map((d, i) => (
        <View key={d.label} className="flex-row items-center gap-3">
          <Text className="text-muted-foreground w-24 text-xs font-medium" numberOfLines={1}>
            {d.label}
          </Text>
          <View className="flex-1">
            <View
              className="h-7 justify-center rounded-lg px-2.5 shadow-sm"
              style={{
                width: `${Math.max(15, (d.value / max) * 100)}%`,
                backgroundColor: chartSeries[i % chartSeries.length],
              }}
            >
              <Text className="text-xs font-bold text-white">{format(d.value)}</Text>
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * WaveChart: Grafik area bergelombang halus (Smooth Cubic Bezier)
 * dengan gradasi lembut palet warna Akuntra.
 */
/** Hitung skala atas yang rapi (kelipatan 1, 2, 5, 10) agar garis grid & sumbu Y enak dibaca. */
function niceCeiling(rawMax: number): number {
  if (!(rawMax > 0)) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const frac = rawMax / exp;
  const nice = frac <= 1 ? 1 : frac <= 1.5 ? 1.5 : frac <= 2 ? 2 : frac <= 3 ? 3 : frac <= 5 ? 5 : 10;
  return Math.max(rawMax, nice * exp);
}

/** Bangun kurva cubic bezier halus tanpa overshoot (monotone horizontal tangent). */
function buildSmoothPath(pts: { x: number; y: number }[]): string {
  const first = pts[0];
  if (!first) return "";
  if (pts.length === 1) return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    if (!p0 || !p1) continue;
    const dx = (p1.x - p0.x) * 0.42;
    d += ` C ${(p0.x + dx).toFixed(1)} ${p0.y.toFixed(1)}, ${(p1.x - dx).toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function WaveChart({
  data,
  color = colors.primary,
  fillGradient = true,
  height = 190,
  format = (n) => String(n),
  badgeText,
}: {
  data: { label: string; value: number }[];
  color?: string;
  fillGradient?: boolean;
  height?: number;
  format?: (n: number) => string;
  badgeText?: string;
}) {
  const gradId = `wg_${React.useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [containerW, setContainerW] = React.useState(0);
  const [activeIdx, setActiveIdx] = React.useState<number | null>(null);

  const values = data.map((d) => safeNonNeg(d.value));
  const rawMax = Math.max(0, ...values);
  const yMax = niceCeiling(rawMax > 0 ? rawMax * 1.12 : 1);

  const svgW = Math.max(260, containerW || 420);
  const padLeft = 48;
  const padRight = 22;
  const padTop = 22;
  const padBottom = 26;
  const innerW = Math.max(120, svgW - padLeft - padRight);
  const innerH = Math.max(80, height - padTop - padBottom);
  const stepX = data.length > 1 ? innerW / (data.length - 1) : 0;

  const points = data.map((d, i) => {
    const val = safeNonNeg(d.value);
    const x = data.length > 1 ? padLeft + i * stepX : padLeft + innerW / 2;
    const y = padTop + innerH - (val / yMax) * innerH;
    return { x, y, value: val, label: d.label };
  });

  const pathD = buildSmoothPath(points);
  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const baselineY = padTop + innerH;
  const areaD =
    firstPt && lastPt
      ? `${pathD} L ${lastPt.x.toFixed(1)} ${baselineY.toFixed(1)} L ${firstPt.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
      : "";

  const activePt = activeIdx !== null ? points[activeIdx] : null;
  const yTicks = [0, 0.5, 1];

  return (
    <View className="w-full">
      <View className="mb-2 flex-row flex-wrap items-center justify-between gap-2 min-h-[24px]">
        {activePt ? (
          <View className="flex-row items-center gap-2 rounded-full bg-panel border border-border px-2.5 py-0.5">
            <View className="size-2 rounded-full" style={{ backgroundColor: color }} />
            <Text className="text-[11px] font-bold text-foreground">
              {activePt.label}: {format(activePt.value)}
            </Text>
          </View>
        ) : badgeText ? (
          <View className="rounded-full bg-primary/10 px-2.5 py-0.5">
            <Text className="text-[11px] font-bold text-primary">{badgeText}</Text>
          </View>
        ) : (
          <View />
        )}
        <Text className="text-[11px] font-semibold text-muted-foreground">
          Tertinggi: {format(rawMax)}
        </Text>
      </View>

      <View
        className="w-full relative overflow-hidden"
        style={{ height }}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && w !== containerW) setContainerW(w);
        }}
      >
        {data.length === 0 ? (
          <View className="flex-1 items-center justify-center">
            <Text className="text-xs text-muted-foreground">Belum ada data untuk ditampilkan</Text>
          </View>
        ) : (
        <>
        <Svg width={svgW} height={height}>
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <Stop offset="80%" stopColor={color} stopOpacity={0.04} />
              <Stop offset="100%" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>

          {/* Grid Horisontal & Label Sumbu Y */}
          {yTicks.map((ratio) => {
            const y = padTop + innerH * (1 - ratio);
            const tickVal = Math.round(yMax * ratio * 10) / 10;
            return (
              <React.Fragment key={ratio}>
                <Line
                  x1={padLeft}
                  y1={y}
                  x2={svgW - padRight}
                  y2={y}
                  stroke={colors.border}
                  strokeWidth={1}
                  strokeDasharray={ratio === 0 ? undefined : "4,4"}
                />
                <SvgText
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={10}
                  fill={colors.muted}
                >
                  {format(tickVal)}
                </SvgText>
              </React.Fragment>
            );
          })}

          {/* Garis Panduan Vertikal saat Hover / Tap */}
          {activePt ? (
            <Line
              x1={activePt.x}
              y1={padTop}
              x2={activePt.x}
              y2={baselineY}
              stroke={color}
              strokeOpacity={0.35}
              strokeWidth={1.2}
              strokeDasharray="3,3"
            />
          ) : null}

          {/* Area Gradient */}
          {fillGradient && areaD ? <Path d={areaD} fill={`url(#${gradId})`} /> : null}

          {/* Kurva Halus */}
          {pathD ? (
            <Path
              d={pathD}
              fill="none"
              stroke={color}
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {/* Titik & Label Nilai */}
          {points.map((pt, idx) => {
            const isActive = activeIdx === idx;
            const showLabel = isActive || pt.value > 0;
            return (
              <React.Fragment key={idx}>
                {isActive ? (
                  <Circle cx={pt.x} cy={pt.y} r={9} fill={color} fillOpacity={0.16} />
                ) : null}
                <Circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 5 : 3.8}
                  fill={pt.value > 0 || isActive ? color : "#FFFFFF"}
                  stroke={pt.value > 0 || isActive ? "#FFFFFF" : color}
                  strokeWidth={2}
                />
                {showLabel ? (
                  <SvgText
                    x={pt.x}
                    y={Math.max(12, pt.y - 10)}
                    textAnchor="middle"
                    fontSize={10.5}
                    fontWeight="700"
                    fill={colors.foreground}
                  >
                    {format(pt.value)}
                  </SvgText>
                ) : null}
                {/* Label Sumbu X tepat di bawah titik */}
                <SvgText
                  x={pt.x}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={isActive ? "700" : "500"}
                  fill={isActive ? colors.foreground : colors.muted}
                >
                  {pt.label}
                </SvgText>
              </React.Fragment>
            );
          })}
        </Svg>

        {/* Zona Interaktif Hover (Web) & Tap (Mobile) */}
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: padLeft - 12,
            right: padRight - 12,
            flexDirection: "row",
          }}
        >
          {points.map((_, idx) => (
            <Pressable
              key={idx}
              style={{ flex: 1, height: "100%" }}
              onPress={() => setActiveIdx((cur) => (cur === idx ? null : idx))}
              {...(Platform.OS === "web"
                ? {
                    onHoverIn: () => setActiveIdx(idx),
                    onHoverOut: () => setActiveIdx(null),
                  }
                : {})}
            />
          ))}
        </View>
        </>
        )}
      </View>
    </View>
  );
}

/**
 * LineChart: Grafik garis tren multi-seri responsif 1:1 (tanpa distorsi) dengan kurva halus & tooltip interaktif
 */
export function LineChart({
  data,
  series,
  format = (n) => String(n),
  height = 190,
}: {
  data: { label: string; values: number[] }[];
  series: Series[];
  format?: (n: number) => string;
  height?: number;
}) {
  const baseGradId = `lg_${React.useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [containerW, setContainerW] = React.useState(0);
  const [activeIdx, setActiveIdx] = React.useState<number | null>(null);

  const allValues = data.flatMap((d) => d.values.map((v) => safeNonNeg(v)));
  const rawMax = Math.max(0, ...allValues);
  const yMax = niceCeiling(rawMax > 0 ? rawMax * 1.12 : 1);

  const svgW = Math.max(260, containerW || 420);
  const padLeft = 48;
  const padRight = 22;
  const padTop = 20;
  const padBottom = 26;
  const innerW = Math.max(120, svgW - padLeft - padRight);
  const innerH = Math.max(80, height - padTop - padBottom);
  const stepX = data.length > 1 ? innerW / (data.length - 1) : 0;
  const baselineY = padTop + innerH;

  const seriesPoints = series.map((s, sIdx) => ({
    series: s,
    points: data.map((d, i) => {
      const val = safeNonNeg(d.values[sIdx] ?? 0);
      const x = data.length > 1 ? padLeft + i * stepX : padLeft + innerW / 2;
      const y = padTop + innerH - (val / yMax) * innerH;
      return { x, y, val, label: d.label };
    }),
  }));

  const activeDatum = activeIdx !== null ? data[activeIdx] : null;
  const activeX =
    activeIdx !== null
      ? data.length > 1
        ? padLeft + activeIdx * stepX
        : padLeft + innerW / 2
      : null;

  const yTicks = [0, 0.5, 1];

  return (
    <View className="w-full">
      {/* Bar Tooltip / Ringkasan Interaktif */}
      <View className="mb-2 flex-row flex-wrap items-center justify-between gap-2 min-h-[24px]">
        {activeDatum ? (
          <View className="flex-row flex-wrap items-center gap-2.5 rounded-full bg-panel border border-border px-2.5 py-0.5">
            <Text className="text-[11px] font-bold text-foreground">{activeDatum.label}</Text>
            {series.map((s, sIdx) => (
              <View key={s.name} className="flex-row items-center gap-1">
                <View className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
                <Text className="text-[11px] text-foreground">
                  {s.name}: <Text className="font-bold">{format(activeDatum.values[sIdx] ?? 0)}</Text>
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text className="text-[11px] text-muted-foreground">
            {Platform.OS === "web" ? "Arahkan kursor ke titik untuk detail" : "Ketuk grafik untuk melihat detail"}
          </Text>
        )}
        <Text className="text-[11px] font-semibold text-muted-foreground">
          Tertinggi: {format(rawMax)}
        </Text>
      </View>

      <View
        className="w-full relative overflow-hidden"
        style={{ height }}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && w !== containerW) setContainerW(w);
        }}
      >
        {data.length === 0 ? (
          <View className="flex-1 items-center justify-center">
            <Text className="text-xs text-muted-foreground">Belum ada data untuk ditampilkan</Text>
          </View>
        ) : (
        <>
        <Svg width={svgW} height={height}>
          <Defs>
            {series.map((s, sIdx) => (
              <LinearGradient key={s.name} id={`${baseGradId}_${sIdx}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={s.color} stopOpacity={sIdx === 0 ? 0.14 : 0.12} />
                <Stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </LinearGradient>
            ))}
          </Defs>

          {/* Grid Horisontal & Label Sumbu Y */}
          {yTicks.map((ratio) => {
            const y = padTop + innerH * (1 - ratio);
            const tickVal = Math.round(yMax * ratio * 10) / 10;
            return (
              <React.Fragment key={ratio}>
                <Line
                  x1={padLeft}
                  y1={y}
                  x2={svgW - padRight}
                  y2={y}
                  stroke={colors.border}
                  strokeWidth={1}
                  strokeDasharray={ratio === 0 ? undefined : "4,4"}
                />
                <SvgText
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={10}
                  fill={colors.muted}
                >
                  {format(tickVal)}
                </SvgText>
              </React.Fragment>
            );
          })}

          {/* Garis Panduan Vertikal */}
          {activeX !== null ? (
            <Line
              x1={activeX}
              y1={padTop}
              x2={activeX}
              y2={baselineY}
              stroke={colors.muted}
              strokeOpacity={0.45}
              strokeWidth={1.2}
              strokeDasharray="3,3"
            />
          ) : null}

          {/* Area & Kurva tiap Seri */}
          {seriesPoints.map(({ series: s, points: pts }, sIdx) => {
            const lineD = buildSmoothPath(pts);
            const first = pts[0];
            const last = pts[pts.length - 1];
            const areaD =
              first && last
                ? `${lineD} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
                : "";
            return (
              <React.Fragment key={s.name}>
                {areaD ? <Path d={areaD} fill={`url(#${baseGradId}_${sIdx})`} /> : null}
                {lineD ? (
                  <Path
                    d={lineD}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null}
                {pts.map((pt, pIdx) => {
                  const isActive = activeIdx === pIdx;
                  return (
                    <React.Fragment key={pIdx}>
                      {isActive ? (
                        <Circle cx={pt.x} cy={pt.y} r={8} fill={s.color} fillOpacity={0.16} />
                      ) : null}
                      <Circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isActive ? 4.8 : 3.5}
                        fill={pt.val > 0 || isActive ? s.color : "#FFFFFF"}
                        stroke={pt.val > 0 || isActive ? "#FFFFFF" : s.color}
                        strokeWidth={2}
                      />
                    </React.Fragment>
                  );
                })}
              </React.Fragment>
            );
          })}

          {/* Label Sumbu X */}
          {data.map((d, idx) => {
            const x = data.length > 1 ? padLeft + idx * stepX : padLeft + innerW / 2;
            const isActive = activeIdx === idx;
            return (
              <SvgText
                key={idx}
                x={x}
                y={height - 6}
                textAnchor="middle"
                fontSize={10.5}
                fontWeight={isActive ? "700" : "500"}
                fill={isActive ? colors.foreground : colors.muted}
              >
                {d.label}
              </SvgText>
            );
          })}
        </Svg>

        {/* Zona Interaktif Hover (Web) & Tap (Mobile) */}
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: padLeft - 12,
            right: padRight - 12,
            flexDirection: "row",
          }}
        >
          {data.map((_, idx) => (
            <Pressable
              key={idx}
              style={{ flex: 1, height: "100%" }}
              onPress={() => setActiveIdx((cur) => (cur === idx ? null : idx))}
              {...(Platform.OS === "web"
                ? {
                    onHoverIn: () => setActiveIdx(idx),
                    onHoverOut: () => setActiveIdx(null),
                  }
                : {})}
            />
          ))}
        </View>
        </>
        )}
      </View>

      <Legend series={series} />
    </View>
  );
}

/**
 * PieChart / DonutChart: Diagram lingkaran elegan dengan rasio dan legenda
 */
export function PieChart({
  data,
  size = 150,
  donut = true,
  strokeWidth = 24,
  centerLabel,
  centerValue,
  format = (n) => String(n),
}: {
  data: { label: string; value: number; color?: string }[];
  size?: number;
  donut?: boolean;
  strokeWidth?: number;
  centerLabel?: string;
  centerValue?: string;
  format?: (n: number) => string;
}) {
  const { isMobile } = useBreakpoint();
  const total = data.reduce((acc, d) => acc + safeNonNeg(d.value), 0);
  const safeTotal = Math.max(1, total);

  // Perhitungan SVG Donut
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const slices = data.reduce<
    { label: string; value: number; color: string; pct: number; strokeDash: number; offset: number }[]
  >((acc, d, i) => {
    const val = safeNonNeg(d.value);
    const pct = total > 0 ? (val / safeTotal) * 100 : 0;
    const strokeDash = (pct / 100) * circumference;
    const prev = acc[acc.length - 1];
    const offset = prev ? prev.offset + prev.strokeDash : 0;
    acc.push({
      ...d,
      value: val,
      pct: Math.round(pct),
      strokeDash,
      offset,
      color: d.color ?? chartSeries[i % chartSeries.length] ?? colors.primary,
    });
    return acc;
  }, []);

  return (
    <View className={isMobile ? "items-center gap-4 py-1" : "flex-row flex-wrap items-center justify-around gap-4 py-1"}>
      {/* Visual Lingkaran (Web & Native via react-native-svg) */}
      <View style={{ width: size, height: size }} className="relative items-center justify-center">
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke={colors.border}
            strokeWidth={strokeWidth}
            opacity={0.3}
          />
          {slices
            .filter((sl) => sl.strokeDash > 0.5)
            .map((sl, idx) => (
              <Circle
                key={idx}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="transparent"
                stroke={sl.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${sl.strokeDash} ${Math.max(0, circumference - sl.strokeDash)}`}
                strokeDashoffset={-sl.offset}
                rotation={-90}
                origin={`${size / 2}, ${size / 2}`}
                strokeLinecap="round"
              />
            ))}
        </Svg>

        {/* Teks di Tengah Donut */}
        {donut ? (
          <View className="absolute items-center justify-center pointer-events-none px-2 text-center">
            <Text className="text-sm font-extrabold text-foreground" numberOfLines={1}>
              {centerValue ?? format(total)}
            </Text>
            {centerLabel ? (
              <Text className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider" numberOfLines={1}>
                {centerLabel}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Legenda Kategori & Persentase */}
      <View className={isMobile ? "w-full gap-2" : "flex-1 min-w-[150px] gap-2"}>
        {slices.map((sl, idx) => (
          <View key={idx} className="flex-row items-center justify-between gap-2 border-b border-border/40 pb-1.5 last:border-b-0">
            <View className="flex-row items-center gap-2 flex-1 pr-1">
              <View className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: sl.color }} />
              <Text className="text-xs font-medium text-foreground" numberOfLines={1}>
                {sl.label}
              </Text>
            </View>
            <View className="items-end shrink-0">
              <Text className="text-xs font-bold text-foreground">
                {format(sl.value)}
              </Text>
              <Text className="text-[10px] text-muted-foreground font-semibold">
                {sl.pct}%
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

