import * as React from "react";
import { cn } from "@/lib/utils";
import { Platform, TextInput } from "react-native";

type TextInputHandle = React.ComponentRef<typeof TextInput>;

function Textarea({
  ref,
  className,
  multiline = true,
  numberOfLines = Platform.select({ web: 2, native: 8 }), // On web, numberOfLines also determines initial height. On native, it determines the maximum height.
  placeholderClassName,
  value,
  defaultValue,
  onChangeText,
  ...props
}: React.ComponentProps<typeof TextInput> & React.RefAttributes<TextInputHandle>) {
  const isAndroidControlled = Platform.OS === "android" && value !== undefined;
  const innerRef = React.useRef<TextInputHandle | null>(null);
  const lastNativeTextRef = React.useRef<string>(value ?? defaultValue ?? "");
  const [androidDefaultValue] = React.useState(() => value);

  // Pada Android (Fabric + IME composing), mengirim prop `value` balik di setiap keystroke
  // membuat kursor melompat / karakter kacau saat user mengedit di tengah kalimat.
  // Biarkan native EditText memegang teks saat diketik, dan sinkronkan hanya jika `value`
  // diubah secara programatik dari luar (misal reset form atau prefill).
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

  return (
    <TextInput
      ref={setMergedRef}
      className={cn(
        "text-foreground border-input dark:bg-input/30 flex min-h-16 w-full flex-row rounded-md border bg-transparent px-3 py-2 text-base shadow-sm shadow-black/5 md:text-sm",
        Platform.select({
          web: "placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive field-sizing-content resize-y outline-none transition-[color,box-shadow] focus-visible:ring-[3px] disabled:cursor-not-allowed",
        }),
        props.editable === false && "opacity-50",
        className,
      )}
      placeholderClassName={cn("text-muted-foreground", placeholderClassName)}
      multiline={multiline}
      numberOfLines={numberOfLines}
      textAlignVertical="top"
      {...props}
      value={isAndroidControlled ? undefined : value}
      defaultValue={isAndroidControlled ? androidDefaultValue : defaultValue}
      onChangeText={handleChangeText}
    />
  );
}

export { Textarea };
