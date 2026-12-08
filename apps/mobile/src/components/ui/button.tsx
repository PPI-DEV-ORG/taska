import * as React from "react";
import { TextClassContext } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import { ActivityIndicator, Platform, Pressable } from "react-native";

const buttonVariants = cva(
  cn(
    "group shrink-0 flex-row items-center justify-center gap-2 rounded-md shadow-none",
    Platform.select({
      web: "focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive whitespace-nowrap outline-none transition-all focus-visible:ring-[3px] disabled:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
    }),
  ),
  {
    variants: {
      variant: {
        default: cn(
          "bg-primary active:bg-primary/90 shadow-sm shadow-black/5",
          Platform.select({ web: "hover:bg-primary/90" }),
        ),
        destructive: cn(
          "bg-destructive active:bg-destructive/90 dark:bg-destructive/60 shadow-sm shadow-black/5",
          Platform.select({
            web: "hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40",
          }),
        ),
        outline: cn(
          "border-border bg-background active:bg-accent dark:bg-input/30 dark:border-input dark:active:bg-input/50 border shadow-sm shadow-black/5",
          Platform.select({
            web: "hover:bg-accent dark:hover:bg-input/50",
          }),
        ),
        secondary: cn(
          "bg-secondary active:bg-secondary/80 shadow-sm shadow-black/5",
          Platform.select({ web: "hover:bg-secondary/80" }),
        ),
        ghost: cn(
          "active:bg-accent dark:active:bg-accent/50",
          Platform.select({ web: "hover:bg-accent dark:hover:bg-accent/50" }),
        ),
        link: "",
      },
      size: {
        default: cn(
          "h-10 px-4 py-2 sm:h-9",
          Platform.select({ web: "has-[>svg]:px-3" }),
        ),
        sm: cn(
          "h-9 gap-1.5 rounded-md px-3 sm:h-8",
          Platform.select({ web: "has-[>svg]:px-2.5" }),
        ),
        lg: cn(
          "h-11 rounded-md px-6 sm:h-10",
          Platform.select({ web: "has-[>svg]:px-4" }),
        ),
        icon: "h-10 w-10 sm:h-9 sm:w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

const buttonTextVariants = cva(
  cn(
    "text-foreground text-sm font-medium",
    Platform.select({ web: "pointer-events-none transition-colors" }),
  ),
  {
    variants: {
      variant: {
        default: "text-primary-foreground",
        destructive: "text-white",
        outline: cn(
          "group-active:text-accent-foreground",
          Platform.select({ web: "group-hover:text-accent-foreground" }),
        ),
        secondary: "text-secondary-foreground",
        ghost: "group-active:text-accent-foreground",
        link: cn(
          "text-primary group-active:underline",
          Platform.select({
            web: "underline-offset-4 hover:underline group-hover:underline",
          }),
        ),
      },
      size: {
        default: "",
        sm: "",
        lg: "",
        icon: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

type ButtonProps = React.ComponentProps<typeof Pressable> &
  React.RefAttributes<typeof Pressable> &
  VariantProps<typeof buttonVariants> & {
    /** Tampilkan spinner dan nonaktifkan tombol saat aksi sedang berlangsung. */
    loading?: boolean;
    /** Matikan penguncian otomatis jika onPress mengembalikan Promise. */
    disableAutoLoading?: boolean;
  };

function Button({
  className,
  variant,
  size,
  loading = false,
  disableAutoLoading = false,
  disabled,
  onPress,
  children,
  accessibilityState,
  ...props
}: ButtonProps) {
  const [autoBusy, setAutoBusy] = React.useState(false);
  const busyRef = React.useRef(false);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isBusy = Boolean(loading || autoBusy);
  const isDisabled = Boolean(disabled || isBusy);

  // Kunci tombol secara sinkron saat onPress async dipanggil agar tap cepat/koneksi lambat tidak memicu multi-submit.
  const handlePress = React.useCallback(
    (event: Parameters<NonNullable<ButtonProps["onPress"]>>[0]) => {
      if (disabled || loading || busyRef.current || !onPress) return;
      const result: unknown = onPress(event);
      if (
        !disableAutoLoading &&
        result != null &&
        typeof (result as PromiseLike<unknown>).then === "function"
      ) {
        busyRef.current = true;
        setAutoBusy(true);
        Promise.resolve(result).finally(() => {
          busyRef.current = false;
          if (mountedRef.current) {
            setAutoBusy(false);
          }
        });
      }
    },
    [disabled, loading, disableAutoLoading, onPress],
  );

  const spinnerColor =
    !variant || variant === "default" || variant === "destructive"
      ? "#ffffff"
      : "#0f766e";

  return (
    <TextClassContext.Provider value={buttonTextVariants({ variant, size })}>
      <Pressable
        className={cn(
          isDisabled && "opacity-50",
          buttonVariants({ variant, size }),
          className,
        )}
        role="button"
        disabled={isDisabled}
        accessibilityState={{ ...accessibilityState, disabled: isDisabled, busy: isBusy }}
        onPress={onPress ? handlePress : undefined}
        {...props}
      >
        {typeof children === "function"
          ? (state) => (
              <>
                {isBusy ? <ActivityIndicator size="small" color={spinnerColor} /> : null}
                {children(state)}
              </>
            )
          : (
              <>
                {isBusy ? <ActivityIndicator size="small" color={spinnerColor} /> : null}
                {children}
              </>
            )}
      </Pressable>
    </TextClassContext.Provider>
  );
}

export { Button, buttonTextVariants, buttonVariants };
export type { ButtonProps };
