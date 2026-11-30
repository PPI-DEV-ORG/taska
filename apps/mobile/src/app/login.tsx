import * as React from "react";
import { Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Moon, Sun } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { FormField } from "@/components/akuntra/basics";
import { useApp } from "@/store/app-store";
import { colors } from "@/tokens";

let loginLogoSource: any;
try {
  const rawLogo = require("../../assets/AKUNTRA.png");
  loginLogoSource =
    typeof rawLogo === "string"
      ? { uri: rawLogo }
      : rawLogo?.default
      ? typeof rawLogo.default === "string"
        ? { uri: rawLogo.default }
        : rawLogo.default
      : rawLogo;
} catch {
  loginLogoSource = null;
}

export default function LoginScreen() {
  const router = useRouter();
  const { login, toast, theme, toggleTheme } = useApp();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [keyboardHeight, setKeyboardHeight] = React.useState(0);
  const scrollViewRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const passwordInputRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);

  React.useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 60);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const scrollFormIntoView = React.useCallback(() => {
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 120);
  }, []);

  async function onSubmit() {
    if (!email.trim() || !password) {
      toast("Email dan kata sandi wajib diisi", "danger");
      return;
    }
    setBusy(true);
    try {
      await login(email.trim(), password);
      router.replace("/dashboard");
    } catch (e: any) {
      toast(e?.message ?? "Login gagal. Periksa email dan kata sandi.", "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView className="bg-background flex-1">
      <View className="flex-row justify-end px-4 pt-3">
        <Pressable
          onPress={toggleTheme}
          accessibilityLabel={theme === "dark" ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
          className="bg-card border-border flex-row items-center gap-2 rounded-xl border px-3 py-2"
        >
          {theme === "dark" ? <Sun size={16} color={colors.primary} /> : <Moon size={16} color={colors.primary} />}
          <Text className="text-xs font-semibold text-foreground">
            {theme === "dark" ? "Light Mode" : "Dark Mode"}
          </Text>
        </Pressable>
      </View>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            flexGrow: 1,
            alignItems: "center",
            justifyContent: keyboardHeight > 0 ? "flex-start" : "center",
            paddingHorizontal: 16,
            paddingTop: keyboardHeight > 0 ? 8 : 24,
            paddingBottom: keyboardHeight > 0 ? keyboardHeight + 32 : 40,
          }}
        >
          <View className={`w-full max-w-[460px] ${keyboardHeight > 0 ? "gap-3" : "gap-6"}`}>
            <View className={`items-center ${keyboardHeight > 0 ? "gap-1.5" : "gap-3"}`}>
              {loginLogoSource ? (
                <Image
                  source={loginLogoSource}
                  style={{
                    width: keyboardHeight > 0 ? 140 : 220,
                    height: keyboardHeight > 0 ? 52 : 80,
                    resizeMode: "contain",
                  }}
                  resizeMode="contain"
                />
              ) : (
                <View className="bg-panel border-border/80 size-16 items-center justify-center rounded-2xl border shadow-sm">
                  <Text className="text-primary text-3xl font-black">A</Text>
                </View>
              )}
              <Text className={keyboardHeight > 0 ? "text-2xl font-semibold tracking-tight" : "text-3xl font-semibold tracking-tight"}>
                AKUNTRA
              </Text>
              {keyboardHeight === 0 ? (
                <Text className="text-text-secondary text-center text-xl font-bold">
                  Pencatatan Akurat, Bisnis Melaju Cepat
                </Text>
              ) : null}
            </View>

            <View className="bg-card border-border gap-4 rounded-xl border p-5">
              <FormField label="Email" required>
                <Input
                  value={email}
                  onChangeText={setEmail}
                  placeholder="nama@akuntra.co.id"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  returnKeyType="next"
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                  className="h-11 sm:h-11"
                />
              </FormField>
              <FormField label="Kata sandi" required>
                <Input
                  ref={passwordInputRef}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder="Masukkan kata sandi"
                  returnKeyType="go"
                  onFocus={scrollFormIntoView}
                  onSubmitEditing={onSubmit}
                  className="h-11 sm:h-11"
                />
              </FormField>

              <Button size="lg" disabled={busy} onPress={onSubmit}>
                <Text>{busy ? "Masuk..." : "Masuk"}</Text>
              </Button>
            </View>
            <Text className="text-muted-foreground text-center text-[13px]">Masuk dengan akun yang diberikan admin.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
