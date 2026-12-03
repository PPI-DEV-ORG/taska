import * as React from "react";
import { Redirect, Slot, usePathname, useRouter } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { Lock } from "lucide-react-native";
import { AppShell } from "@/components/akuntra/app-shell";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useApp } from "@/store/app-store";
import { getAccess } from "@/services/api";
import { getPackageForRoute, PACKAGE_LABELS } from "@/lib/entitlements";
import { colors } from "@/tokens";

export default function AppLayout() {
  const { user, hydrated, logout, offline, isPackageEnabled } = useApp();
  const pathname = usePathname();
  const router = useRouter();

  // Sesi habis (token dibersihkan oleh api layer): saat pindah halaman, lempar ke login.
  React.useEffect(() => {
    if (hydrated && user && !offline && !getAccess()) logout();
  }, [pathname, hydrated, user, offline, logout]);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#181716" }}>
        <ActivityIndicator color="#00c094" />
      </View>
    );
  }
  if (!user) return <Redirect href="/login" />;

  const routePkg = getPackageForRoute(pathname);
  if (!isPackageEnabled(routePkg)) {
    return (
      <AppShell>
        <View className="flex-1 items-center justify-center p-6 gap-3">
          <View className="size-14 rounded-2xl bg-muted items-center justify-center">
            <Lock size={26} color={colors.muted} />
          </View>
          <Text className="text-base font-bold text-foreground text-center">
            Modul Tidak Aktif
          </Text>
          <Text className="text-xs text-muted-foreground text-center max-w-sm">
            Modul &quot;{PACKAGE_LABELS[routePkg]}&quot; belum diaktifkan pada paket langganan Anda. Hubungi administrator untuk aktivasi.
          </Text>
          <Button size="sm" onPress={() => router.replace("/dashboard")} className="mt-1">
            <Text className="text-xs font-semibold text-white">Kembali ke Beranda</Text>
          </Button>
        </View>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <Slot />
    </AppShell>
  );
}
