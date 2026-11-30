import { Pressable, View } from "react-native";
import { Check } from "lucide-react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

/** Stepper visual berlingkaran + garis penghubung (selaras dengan Status Tracker detail dokumen). */
export function Stepper({
  steps,
  current,
  onStepPress,
}: {
  steps: string[];
  current: number;
  onStepPress?: (index: number) => void;
}) {
  return (
    <View className="bg-card border-border rounded-2xl border px-3 py-3.5 gap-3">
      <View className="flex-row items-center justify-between px-1">
        <Text className="text-xs font-semibold text-muted-foreground">
          Langkah {current + 1} dari {steps.length}
        </Text>
        <Text className="text-xs font-bold text-primary">{steps[current]}</Text>
      </View>

      <View className="flex-row items-start w-full">
        {steps.map((label, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === steps.length - 1;
          const done = idx < current;
          const active = idx === current;
          const prevLineActive = idx > 0 && idx <= current;
          const nextLineActive = !isLast && idx < current;
          const canJump = Boolean(onStepPress && done);

          return (
            <Pressable
              key={label}
              disabled={!canJump}
              onPress={() => canJump && onStepPress?.(idx)}
              className="flex-1 items-center min-w-0"
            >
              <View className="w-full flex-row items-center">
                <View
                  className={cn(
                    "h-[2px] flex-1",
                    isFirst ? "bg-transparent" : prevLineActive ? "bg-emerald-600" : "bg-border",
                  )}
                />
                <View
                  className={cn(
                    "h-7 w-7 rounded-full items-center justify-center border shrink-0",
                    done
                      ? "bg-emerald-600 border-emerald-600"
                      : active
                      ? "bg-primary border-primary"
                      : "bg-card border-border",
                  )}
                >
                  {done ? (
                    <Check size={13} color="#fff" />
                  ) : (
                    <Text
                      className={cn(
                        "text-[11px] font-bold",
                        active ? "text-white" : "text-muted-foreground",
                      )}
                    >
                      {idx + 1}
                    </Text>
                  )}
                </View>
                <View
                  className={cn(
                    "h-[2px] flex-1",
                    isLast ? "bg-transparent" : nextLineActive ? "bg-emerald-600" : "bg-border",
                  )}
                />
              </View>
              <Text
                className={cn(
                  "text-[11px] mt-1.5 px-1 text-center leading-tight",
                  active
                    ? "text-primary font-bold"
                    : done
                    ? "text-foreground font-medium"
                    : "text-muted-foreground",
                )}
                numberOfLines={2}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
