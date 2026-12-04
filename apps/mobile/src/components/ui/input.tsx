import * as React from "react";
import { cn } from "@/lib/utils";
import { colors } from "@/tokens";
import { Eye, EyeOff } from "lucide-react-native";
import { Platform, Pressable, TextInput, View } from "react-native";

type TextInputHandle = React.ComponentRef<typeof TextInput>;

type InputProps = React.ComponentProps<typeof TextInput> &
  React.RefAttributes<TextInputHandle> & {
    showPasswordToggle?: boolean;
  };

function Input({
  ref,
  className,
  secureTextEntry,
  showPasswordToggle = true,
  value,
  defaultValue,
  onChangeText,
  ...props
}: InputProps) {
  const [passwordVisible, setPasswordVisible] = React.useState(false);
  const canTogglePassword = Boolean(secureTextEntry && showPasswordToggle);

  const isAndroidControlled = Platform.OS === "android" && value !== undefined;
  const innerRef = React.useRef<TextInputHandle | null>(null);
  const lastNativeTextRef = React.useRef<string>(value ?? defaultValue ?? "");
  const [androidDefaultValue] = React.useState(() => value);

  // Pada Android (Fabric + IME composing), mengirim prop `value` balik di setiap keystroke
  // membuat kursor melompat / teks di depan tertimpa saat user mengedit di tengah teks.
  // Biarkan native EditText memegang teks saat diketik, dan sinkronkan hanya jika `value`
  // diubah secara programatik dari luar (misal reset form, prefill, atau format angka).
  React.useEffect(() => {
    if (!isAndroidControlled) return;
    const next = value ?? "";
    if (next !== lastNativeTextRef.current) {
      lastNativeTextRef.current = next;
      innerRef.current?.setNativeProps({ text: next });
    }
  }, [isAndroidControlled, value]);

  const setMergedRef = React.useCallback(
    (node: TextInputHandle | null) => {
      innerRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref && "current" in ref) {
        ref.current = node;
      }
    },
    [ref],
  );

  const handleChangeText = React.useCallback(
    (text: string) => {
      if (isAndroidControlled) {
        lastNativeTextRef.current = text;
      }
      onChangeText?.(text);
    },
    [isAndroidControlled, onChangeText],
  );

  const inputEl = (
    <TextInput
      ref={setMergedRef}
      className={cn(
        "dark:bg-input/30 border-input bg-background text-foreground flex h-10 w-full min-w-0 flex-row items-center rounded-md border px-3 py-1 text-base leading-5 shadow-sm shadow-black/5 sm:h-9",
        props.editable === false &&
          cn(
            "opacity-50",
            Platform.select({
              web: "disabled:pointer-events-none disabled:cursor-not-allowed",
            }),
          ),
        Platform.select({
          web: cn(
            "placeholder:text-muted-foreground selection:bg-primary outline-none transition-[color,box-shadow] md:text-sm",
            "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
            "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
          ),
          native: "placeholder:text-muted-foreground/50",
        }),
        canTogglePassword && "pr-10",
        className,
      )}
      secureTextEntry={canTogglePassword ? !passwordVisible : secureTextEntry}
      {...props}
      value={isAndroidControlled ? undefined : value}
      defaultValue={isAndroidControlled ? androidDefaultValue : defaultValue}
      onChangeText={handleChangeText}
    />
  );

  if (!canTogglePassword) {
    return inputEl;
  }

  return (
    <View className="relative w-full justify-center">
      {inputEl}
      <Pressable
        onPress={() => setPasswordVisible((prev) => !prev)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={passwordVisible ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
        className="absolute bottom-0 right-0 top-0 items-center justify-center px-3"
      >
        {passwordVisible ? (
          <EyeOff size={18} color={colors.muted} />
        ) : (
          <Eye size={18} color={colors.muted} />
        )}
      </Pressable>
    </View>
  );
}

export { Input };
