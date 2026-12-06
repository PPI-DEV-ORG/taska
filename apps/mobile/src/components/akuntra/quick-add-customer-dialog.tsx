import * as React from "react";
import { Pressable, View } from "react-native";
import { Building2, Plus, User } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { FormField } from "@/components/akuntra/basics";
import { useApp } from "@/store/app-store";
import { colors } from "@/tokens";
import { cn } from "@/lib/utils";
import { type Row } from "@/constants/modules";

export function QuickAddCustomerDialog({
  open,
  onOpenChange,
  onSuccess,
  initialCompanyName,
  size = "md",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (newCustomer: Row) => void;
  initialCompanyName?: string;
  size?: "md" | "lg";
}) {
  const { addRow, data, refreshModule, toast } = useApp();
  const [customerType, setCustomerType] = React.useState<"PERUSAHAAN" | "PERORANGAN">("PERUSAHAAN");
  const [nama, setNama] = React.useState(initialCompanyName ?? "");
  const [telepon, setTelepon] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [kota, setKota] = React.useState("");
  const [kontak, setKontak] = React.useState("");
  const [jabatan, setJabatan] = React.useState("");
  const [teleponPic, setTeleponPic] = React.useState("");
  const [emailPic, setEmailPic] = React.useState("");
  const [catatan, setCatatan] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");

  const matchedExistingCompany = React.useMemo(() => {
    if (customerType !== "PERUSAHAAN" || !nama.trim()) return null;
    const target = nama.trim().toLowerCase();
    return (
      (data.customers ?? []).find(
        (c) =>
          (c.type ?? "PERUSAHAAN") !== "PERORANGAN" &&
          String(c.nama || c.name || "").trim().toLowerCase() === target,
      ) ?? null
    );
  }, [customerType, nama, data.customers]);

  const resetForm = React.useCallback(() => {
    setCustomerType("PERUSAHAAN");
    setNama("");
    setTelepon("");
    setEmail("");
    setKota("");
    setKontak("");
    setJabatan("");
    setTeleponPic("");
    setEmailPic("");
    setCatatan("");
    setError("");
    setLoading(false);
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) resetForm();
    onOpenChange(nextOpen);
  };

  async function handleSave() {
    if (!nama.trim()) {
      setError(
        customerType === "PERORANGAN"
          ? "Nama lengkap pelanggan wajib diisi."
          : "Nama perusahaan / instansi wajib diisi.",
      );
      return;
    }
    if (customerType === "PERUSAHAAN" && matchedExistingCompany && !kontak.trim()) {
      setError("Perusahaan ini sudah terdaftar. Isi nama kontak PIC baru untuk menambah kontak.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const created = await addRow("customers", {
        type: customerType,
        tipePelanggan: customerType === "PERORANGAN" ? "Perorangan" : "Perusahaan",
        nama: nama.trim(),
        kota: kota.trim() || undefined,
        telepon: telepon.trim() || undefined,
        email: email.trim() || undefined,
        kontak: customerType === "PERORANGAN" ? nama.trim() : kontak.trim() || "-",
        jabatan: jabatan.trim() || undefined,
        teleponPic: customerType === "PERORANGAN" ? undefined : teleponPic.trim() || undefined,
        emailPic: customerType === "PERORANGAN" ? undefined : emailPic.trim() || undefined,
        catatan: catatan.trim() || undefined,
        status: "Aktif",
      });

      if (created) {
        if (created._matchedExistingCompany) {
          toast(`Kontak "${kontak.trim()}" ditambahkan ke ${created.nama}!`, "success");
          void refreshModule("customers");
        } else {
          toast(`Pelanggan "${created.nama || nama.trim()}" berhasil ditambahkan!`, "success");
        }
        resetForm();
        onOpenChange(false);
        onSuccess?.(created);
      }
    } catch (err: any) {
      setError(err?.message || "Gagal menambahkan pelanggan baru.");
    } finally {
      setLoading(false);
    }
  }

  const isPersonal = customerType === "PERORANGAN";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className={size === "lg" ? "sm:max-w-2xl" : "sm:max-w-lg"}>
        <DialogHeader>
          <View className="flex-row items-center gap-2.5">
            <View className={cn("rounded-lg bg-primary/10 items-center justify-center", size === "lg" ? "w-10 h-10" : "w-8 h-8")}>
              {isPersonal ? (
                <User size={size === "lg" ? 20 : 18} color={colors.primary} />
              ) : (
                <Building2 size={size === "lg" ? 20 : 18} color={colors.primary} />
              )}
            </View>
            <View className="flex-1">
              <DialogTitle>Tambah Pelanggan Baru</DialogTitle>
              <DialogDescription>
                {isPersonal
                  ? "Pelanggan perorangan (instalasi rumah / pribadi)"
                  : "Perusahaan/instansi dapat memiliki banyak kontak PIC"}
              </DialogDescription>
            </View>
          </View>
        </DialogHeader>

        <View className={cn("py-1", size === "lg" ? "gap-4" : "gap-3")}>
          {/* Toggle Tipe Pelanggan */}
          <View className="flex-row gap-2 bg-muted/40 p-1 rounded-xl border border-border">
            <Pressable
              onPress={() => {
                setCustomerType("PERUSAHAAN");
                setError("");
              }}
              className={cn(
                "flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-lg",
                !isPersonal ? "bg-card border border-primary/40 shadow-sm" : "bg-transparent",
              )}
            >
              <Building2 size={14} color={!isPersonal ? colors.primary : colors.muted} />
              <Text
                className={cn(
                  "text-xs font-semibold",
                  !isPersonal ? "text-primary" : "text-muted-foreground",
                )}
              >
                Perusahaan / Instansi
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setCustomerType("PERORANGAN");
                setError("");
              }}
              className={cn(
                "flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-lg",
                isPersonal ? "bg-card border border-primary/40 shadow-sm" : "bg-transparent",
              )}
            >
              <User size={14} color={isPersonal ? colors.primary : colors.muted} />
              <Text
                className={cn(
                  "text-xs font-semibold",
                  isPersonal ? "text-primary" : "text-muted-foreground",
                )}
              >
                Perorangan
              </Text>
            </Pressable>
          </View>

          <FormField
            label={isPersonal ? "Nama Lengkap Pelanggan" : "Nama Perusahaan / Instansi"}
            required
            error={error}
          >
            <Input
              value={nama}
              onChangeText={(v) => {
                setNama(v);
                setError("");
              }}
              placeholder={
                isPersonal
                  ? "Contoh: Bpk. Andi Wijaya"
                  : "Contoh: PT Sumber Makmur Sentosa"
              }
              autoFocus
            />
          </FormField>

          {matchedExistingCompany ? (
            <View className="rounded-lg bg-primary/10 border border-primary/30 px-3 py-2">
              <Text className="text-xs text-primary font-medium">
                Perusahaan ini sudah terdaftar. Isi data kontak PIC di bawah untuk menambah kontak baru di{" "}
                {matchedExistingCompany.nama}.
              </Text>
            </View>
          ) : null}

          {isPersonal ? (
            <>
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <FormField label="Nomor Telepon / WA">
                    <Input
                      value={telepon}
                      onChangeText={setTelepon}
                      placeholder="0812-xxxx-xxxx"
                      keyboardType="phone-pad"
                    />
                  </FormField>
                </View>
                <View className="flex-1">
                  <FormField label="Kota">
                    <Input
                      value={kota}
                      onChangeText={setKota}
                      placeholder="Contoh: Jakarta"
                    />
                  </FormField>
                </View>
              </View>

              <FormField label="Email (Opsional)">
                <Input
                  value={email}
                  onChangeText={setEmail}
                  placeholder="email@pribadi.com"
                  keyboardType="email-address"
                />
              </FormField>
            </>
          ) : (
            <>
              {/* Kontak Perusahaan (disembunyikan jika PT sudah ada) */}
              {!matchedExistingCompany ? (
                <View className="gap-2.5">
                  <View className="flex-row gap-2">
                    <View className="flex-1">
                      <FormField label="Telepon Perusahaan">
                        <Input
                          value={telepon}
                          onChangeText={setTelepon}
                          placeholder="021-xxxx-xxxx"
                          keyboardType="phone-pad"
                        />
                      </FormField>
                    </View>
                    <View className="flex-1">
                      <FormField label="Email Perusahaan">
                        <Input
                          value={email}
                          onChangeText={setEmail}
                          placeholder="info@perusahaan.com"
                          keyboardType="email-address"
                        />
                      </FormField>
                    </View>
                  </View>

                  <FormField label="Kota">
                    <Input
                      value={kota}
                      onChangeText={setKota}
                      placeholder="Contoh: Jakarta"
                    />
                  </FormField>
                </View>
              ) : null}

              {/* Data Kontak PIC */}
              <View className="rounded-xl border border-border/80 bg-muted/20 p-3 gap-2.5">
                <Text className="text-xs font-semibold text-foreground">Data Kontak PIC</Text>
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <FormField label="Nama Kontak PIC" required={Boolean(matchedExistingCompany)}>
                      <Input
                        value={kontak}
                        onChangeText={(v) => {
                          setKontak(v);
                          setError("");
                        }}
                        placeholder="Contoh: Pak Mulyadi"
                      />
                    </FormField>
                  </View>
                  <View className="flex-1">
                    <FormField label="Jabatan (Opsional)">
                      <Input
                        value={jabatan}
                        onChangeText={setJabatan}
                        placeholder="Procurement / IT"
                      />
                    </FormField>
                  </View>
                </View>

                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <FormField label="Telepon / WA PIC">
                      <Input
                        value={teleponPic}
                        onChangeText={setTeleponPic}
                        placeholder="0812-xxxx-xxxx"
                        keyboardType="phone-pad"
                      />
                    </FormField>
                  </View>
                  <View className="flex-1">
                    <FormField label="Email PIC (Opsional)">
                      <Input
                        value={emailPic}
                        onChangeText={setEmailPic}
                        placeholder="pic@perusahaan.com"
                        keyboardType="email-address"
                      />
                    </FormField>
                  </View>
                </View>
              </View>
            </>
          )}

          {!matchedExistingCompany ? (
            <FormField label="Alamat / Catatan (Opsional)">
              <Textarea
                value={catatan}
                onChangeText={setCatatan}
                placeholder={
                  isPersonal
                    ? "Alamat rumah, lokasi instalasi, atau catatan khusus..."
                    : "Alamat kantor, lokasi proyek, atau catatan khusus..."
                }
                className="min-h-[60px]"
              />
            </FormField>
          ) : null}
        </View>

        <DialogFooter className="flex-row justify-end gap-2 pt-2">
          <Button
            variant="outline"
            onPress={() => {
              resetForm();
              onOpenChange(false);
            }}
            disabled={loading}
          >
            <Text>Batal</Text>
          </Button>
          <Button onPress={handleSave} disabled={loading}>
            <Plus size={16} color={colors.background} />
            <Text>
              {loading
                ? "Menyimpan..."
                : matchedExistingCompany
                  ? "Tambah Kontak PIC"
                  : "Simpan Pelanggan"}
            </Text>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
