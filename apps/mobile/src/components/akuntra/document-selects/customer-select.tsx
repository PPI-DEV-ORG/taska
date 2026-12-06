import * as React from "react";
import { View, Pressable, ScrollView, Platform } from "react-native";
import { Search, ChevronDown, Check, Building2, User } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { NativeTextInput } from "@/components/ui/native-text-input";
import { Text } from "@/components/ui/text";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/akuntra/status-badge";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { useApp } from "@/store/app-store";
import { api } from "@/services/api";
import { colors } from "@/tokens";
import { cn } from "@/lib/utils";
import type { Row } from "@/constants/modules";

type CustomerContactItem = {
  id: number;
  name: string;
  position?: string | null;
  phone?: string | null;
  email?: string | null;
  isPrimary?: boolean;
};

type FlattenedCustomerOption = {
  key: string;
  customer: Row;
  contact: CustomerContactItem | null;
  isPersonal: boolean;
  companyName: string;
  companyPhone: string;
  companyEmail: string;
  picName: string;
  position: string;
  picPhone: string;
  picEmail: string;
  kota: string;
  status: string;
};

export interface CustomerSelectProps {
  value?: string;
  customerId?: string | number | null;
  onChange: (customer: Row | null) => void;
  placeholder?: string;
  error?: boolean;
  allowClear?: boolean;
  onAddNew?: () => void;
  addNewLabel?: string;
}

export function CustomerSelect({
  value,
  customerId,
  onChange,
  placeholder = "Cari & pilih customer / pelanggan...",
  error,
  allowClear = true,
  onAddNew,
  addNewLabel = "+ Tambah Customer Baru",
}: CustomerSelectProps) {
  const { isMobile } = useBreakpoint();
  const { data } = useApp();
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [fetchedCustomers, setFetchedCustomers] = React.useState<Row[]>([]);
  const [selectedContactKey, setSelectedContactKey] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    if (!data.customers || data.customers.length === 0) {
      api<any>("GET", "/customers")
        .then((res) => {
          if (!active) return;
          const items = Array.isArray(res) ? res : (res?.items ?? []);
          setFetchedCustomers(
            items.map((c: any) => ({
              id: String(c.id),
              type: c.type === "PERORANGAN" ? "PERORANGAN" : "PERUSAHAAN",
              name: c.name ?? "",
              nama: c.name ?? c.nama ?? c.company ?? "",
              company: c.company ?? c.name ?? "",
              kontak: c.pic ?? c.kontak ?? "-",
              pic: c.pic ?? c.kontak ?? "-",
              email: c.email ?? "",
              telepon: c.phone ?? c.telepon ?? "",
              phone: c.phone ?? c.telepon ?? "",
              kota: c.city ?? c.kota ?? "-",
              city: c.city ?? c.kota ?? "-",
              contacts: Array.isArray(c.contacts) ? c.contacts : [],
              status:
                c.status === "AKTIF" || c.status === "Aktif"
                  ? "Aktif"
                  : c.status || "Aktif",
            })),
          );
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [data.customers]);

  const customerList: Row[] = React.useMemo(() => {
    if (data.customers && data.customers.length > 0) return data.customers;
    return fetchedCustomers;
  }, [data.customers, fetchedCustomers]);

  // Flatten: 1 baris = 1 kontak PIC (dengan nama perusahaan yang sama) atau 1 pelanggan perorangan
  const flatOptions: FlattenedCustomerOption[] = React.useMemo(() => {
    const out: FlattenedCustomerOption[] = [];
    for (const c of customerList) {
      const isPersonal = c.type === "PERORANGAN" || c.tipePelanggan === "Perorangan";
      const companyName = c.nama || c.name || c.company || `Customer #${c.id}`;
      const kota = c.kota || c.city || "-";
      const status = c.status || "Aktif";
      const contacts: CustomerContactItem[] = Array.isArray(c.contacts) ? c.contacts : [];

      if (isPersonal || contacts.length === 0) {
        out.push({
          key: `cust-${c.id}`,
          customer: c,
          contact: contacts[0] ?? null,
          isPersonal,
          companyName,
          companyPhone: c.telepon || c.phone || "",
          companyEmail: c.email || "",
          picName: isPersonal ? "Perorangan" : c.kontak || c.pic || "-",
          position: contacts[0]?.position || "",
          picPhone: contacts[0]?.phone || "",
          picEmail: contacts[0]?.email || "",
          kota,
          status,
        });
      } else {
        for (const ct of contacts) {
          out.push({
            key: `cust-${c.id}-ct-${ct.id}`,
            customer: c,
            contact: ct,
            isPersonal: false,
            companyName,
            companyPhone: c.telepon || c.phone || "",
            companyEmail: c.email || "",
            picName: ct.name || c.kontak || c.pic || "-",
            position: ct.position || "",
            picPhone: ct.phone || "",
            picEmail: ct.email || "",
            kota,
            status,
          });
        }
      }
    }
    return out;
  }, [customerList]);

  const selectedCustomer = React.useMemo(() => {
    if (customerId) {
      const match = customerList.find(
        (c) => String(c.id) === String(customerId),
      );
      if (match) return match;
    }
    if (value && value !== "-") {
      const qVal = value.trim().toLowerCase();
      return (
        customerList.find((c) => {
          const comp = String(c.company || "").toLowerCase();
          const nm = String(c.nama || c.name || "").toLowerCase();
          return (
            comp === qVal ||
            nm === qVal ||
            `${nm} (${comp})`.toLowerCase() === qVal ||
            String(c.id) === qVal
          );
        }) || null
      );
    }
    return null;
  }, [customerList, customerId, value]);

  const displayLabel = React.useMemo(() => {
    if (selectedCustomer) {
      const isPersonal =
        selectedCustomer.type === "PERORANGAN" ||
        selectedCustomer.tipePelanggan === "Perorangan";
      const name =
        selectedCustomer.nama ||
        selectedCustomer.name ||
        selectedCustomer.company;
      if (isPersonal) return name;
      const pic = selectedCustomer.kontak || selectedCustomer.pic;
      return pic && pic !== "-" ? `${name} (${pic})` : name;
    }
    return value && value !== "-" ? value : "";
  }, [selectedCustomer, value]);

  const filteredOptions = React.useMemo(() => {
    if (!q.trim()) return flatOptions;
    const term = q.trim().toLowerCase();
    return flatOptions.filter((opt) => {
      return (
        opt.companyName.toLowerCase().includes(term) ||
        opt.companyPhone.toLowerCase().includes(term) ||
        opt.companyEmail.toLowerCase().includes(term) ||
        opt.picName.toLowerCase().includes(term) ||
        opt.position.toLowerCase().includes(term) ||
        opt.picPhone.toLowerCase().includes(term) ||
        opt.picEmail.toLowerCase().includes(term) ||
        opt.kota.toLowerCase().includes(term)
      );
    });
  }, [flatOptions, q]);

  function handleSelectOption(opt: FlattenedCustomerOption | null) {
    if (!opt) {
      setSelectedContactKey(null);
      onChange(null);
      setOpen(false);
      return;
    }
    setSelectedContactKey(opt.key);
    if (opt.contact && !opt.isPersonal) {
      onChange({
        ...opt.customer,
        kontak: opt.contact.name,
        pic: opt.contact.name,
        telepon: opt.contact.phone || opt.customer.telepon || "",
        phone: opt.contact.phone || opt.customer.phone || "",
        email: opt.contact.email || opt.customer.email || "",
        selectedContactId: opt.contact.id,
      });
    } else {
      onChange(opt.customer);
    }
    setOpen(false);
  }

  function isOptionSelected(opt: FlattenedCustomerOption): boolean {
    if (selectedContactKey) return selectedContactKey === opt.key;
    if (!selectedCustomer || String(selectedCustomer.id) !== String(opt.customer.id)) return false;
    if (opt.isPersonal || !opt.contact) return true;
    return Boolean(opt.contact.isPrimary);
  }

  const isSelectedPersonal =
    selectedCustomer?.type === "PERORANGAN" ||
    selectedCustomer?.tipePelanggan === "Perorangan";

  return (
    <>
      <Pressable
        onPress={() => {
          setQ("");
          setOpen(true);
        }}
        className={cn(
          "bg-input border-border h-11 flex-row items-center justify-between rounded-lg border px-3 w-full",
          error && "border-danger",
        )}
      >
        <View className="flex-1 mr-2 flex-row items-center gap-2">
          {isSelectedPersonal ? (
            <User size={16} color={displayLabel ? colors.primary : colors.muted} />
          ) : (
            <Building2 size={16} color={displayLabel ? colors.primary : colors.muted} />
          )}
          <Text
            className={cn(
              "text-base md:text-sm flex-1",
              !displayLabel && "text-muted-foreground",
            )}
            numberOfLines={1}
          >
            {displayLabel || placeholder}
          </Text>
        </View>
        <ChevronDown size={16} color={colors.muted} />
      </Pressable>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="w-[96vw] max-w-5xl lg:max-w-6xl max-h-[90vh] p-4 sm:p-6"
          style={Platform.select({
            web: { width: "min(96vw, 1100px)", maxWidth: "1100px" } as any,
          })}
        >
          <DialogHeader>
            <View className="flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:pr-8">
              <View className="flex-row items-center gap-2 min-w-0 sm:flex-1 sm:mr-2">
                <Building2 size={20} color={colors.primary} className="shrink-0" />
                <DialogTitle numberOfLines={1} className="flex-1 leading-snug py-0.5">
                  Pilih Customer / Pelanggan
                </DialogTitle>
              </View>
              {onAddNew ? (
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() => {
                    setOpen(false);
                    onAddNew();
                  }}
                  className="flex-row items-center gap-1.5 shrink-0 self-start sm:self-auto"
                >
                  <Text className="text-xs font-semibold text-primary">
                    {addNewLabel}
                  </Text>
                </Button>
              ) : null}
            </View>
          </DialogHeader>

          {/* Search bar */}
          <View className="bg-input border-border h-11 flex-row items-center gap-2 rounded-lg border px-3 mt-2">
            <Search size={16} color={colors.muted} className="shrink-0" />
            <NativeTextInput
              value={q}
              onChangeText={setQ}
              placeholder="Cari nama PT, nama PIC, telepon, kota..."
              placeholderTextColor={colors.muted}
              autoFocus
              className="flex-1 h-full text-sm text-foreground bg-transparent p-0"
              style={Platform.select({ web: { outlineStyle: "none" } as any })}
            />
          </View>

          {isMobile ? (
            /* Mobile Card View: 1 card = 1 kontak / perorangan */
            <ScrollView className="max-h-[58vh] mt-3" contentContainerClassName="gap-2 pb-2">
              {allowClear && (
                <Pressable
                  onPress={() => handleSelectOption(null)}
                  className={cn(
                    "p-3 rounded-xl border border-dashed border-border/80 flex-row items-center justify-between",
                    !customerId && !value ? "bg-primary/10 border-primary" : "bg-card hover:bg-muted/30",
                  )}
                >
                  <Text className="text-xs font-semibold text-muted-foreground">
                    - Tanpa Customer / Kosongkan -
                  </Text>
                  {!customerId && !value && <Check size={16} color={colors.primary} />}
                </Pressable>
              )}

              {filteredOptions.map((opt) => {
                const isSelected = isOptionSelected(opt);
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => handleSelectOption(opt)}
                    className={cn(
                      "p-3.5 rounded-xl border border-border/80 bg-card active:bg-panel transition-colors gap-2 shadow-xs",
                      isSelected && "border-primary bg-primary/5",
                    )}
                  >
                    <View className="flex-row items-start justify-between gap-2">
                      <View className="flex-1 min-w-0">
                        <View className="flex-row items-center gap-1.5 flex-wrap">
                          {opt.isPersonal ? <User size={14} color={colors.primary} /> : null}
                          <Text className={cn("text-sm font-bold", isSelected ? "text-primary" : "text-foreground")}>
                            {opt.companyName}
                          </Text>
                          {opt.isPersonal ? (
                            <View className="px-2 py-0.5 rounded-full bg-muted">
                              <Text className="text-[10px] font-semibold text-muted-foreground">Perorangan</Text>
                            </View>
                          ) : null}
                        </View>
                        {opt.kota && opt.kota !== "-" ? (
                          <Text className="text-[11px] text-muted-foreground mt-0.5">{opt.kota}</Text>
                        ) : null}
                      </View>
                      <StatusBadge status={opt.status} />
                    </View>

                    <View className="flex-row items-center justify-between border-t border-border/40 pt-2 mt-0.5">
                      <View className="flex-1 mr-2 min-w-0">
                        {!opt.isPersonal ? (
                          <Text className="text-xs font-medium text-foreground" numberOfLines={1}>
                            PIC: <Text className="font-semibold text-foreground">{opt.picName}</Text>
                            {opt.position ? ` · ${opt.position}` : ""}
                          </Text>
                        ) : null}
                        {opt.isPersonal ? (
                          opt.companyPhone || opt.companyEmail ? (
                            <Text className="text-[11px] text-muted-foreground mt-0.5" numberOfLines={1}>
                              {[opt.companyPhone, opt.companyEmail].filter(Boolean).join(" · ")}
                            </Text>
                          ) : (
                            <Text className="text-[11px] text-muted-foreground">Pelanggan perorangan</Text>
                          )
                        ) : opt.picPhone || opt.picEmail ? (
                          <Text className="text-[11px] text-muted-foreground mt-0.5" numberOfLines={1}>
                            {[opt.picPhone, opt.picEmail].filter(Boolean).join(" · ")}
                          </Text>
                        ) : null}
                      </View>
                      {isSelected ? (
                        <View className="size-7 rounded-full bg-primary/20 items-center justify-center shrink-0">
                          <Check size={14} color={colors.primary} />
                        </View>
                      ) : (
                        <View className="px-2.5 py-1 rounded-lg bg-primary/10 border border-primary/20 shrink-0">
                          <Text className="text-[11px] font-semibold text-primary">Pilih</Text>
                        </View>
                      )}
                    </View>
                  </Pressable>
                );
              })}

              {filteredOptions.length === 0 && (
                <View className="p-8 items-center justify-center gap-2">
                  <Text className="text-sm font-semibold text-muted-foreground text-center">
                    Tidak ada customer yang cocok dengan &quot;{q}&quot;
                  </Text>
                </View>
              )}
            </ScrollView>
          ) : (
            /* Desktop Table View: 1 baris = 1 kontak PIC (perusahaan sama) atau 1 perorangan */
            <View className="border border-border/80 rounded-xl overflow-hidden mt-3 bg-card flex-1">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ minWidth: "100%" }}
              >
                <View className="flex-1 min-w-[700px]">
                  {/* Header */}
                  <View className="flex-row items-center bg-muted/60 px-4 py-2.5 border-b border-border/70 text-xs font-bold text-muted-foreground">
                    <Text className="text-[11px] font-bold text-muted-foreground w-1/3 min-w-[220px]">
                      Nama Pelanggan / Perusahaan
                    </Text>
                    <Text className="text-[11px] font-bold text-muted-foreground w-1/4 min-w-[160px] px-2">
                      Kontak / PIC
                    </Text>
                    <Text className="text-[11px] font-bold text-muted-foreground w-36 px-2">
                      Kota / Wilayah
                    </Text>
                    <Text className="text-[11px] font-bold text-muted-foreground flex-1 min-w-[100px] px-2 text-center">
                      Status
                    </Text>
                    <Text className="text-[11px] font-bold text-muted-foreground w-20 text-center">
                      Aksi
                    </Text>
                  </View>

                  {/* Rows */}
                  <ScrollView
                    className="max-h-[50vh]"
                    contentContainerClassName="divide-y divide-border/40"
                  >
                    {allowClear && (
                      <Pressable
                        onPress={() => handleSelectOption(null)}
                        className="p-3.5 hover:bg-muted/30 active:bg-muted/50 flex-row items-center justify-between"
                      >
                        <Text className="text-xs font-medium text-muted-foreground">
                          - Tanpa Customer / Kosongkan -
                        </Text>
                        {!customerId && !value && (
                          <Check size={16} color={colors.primary} />
                        )}
                      </Pressable>
                    )}

                    {filteredOptions.map((opt) => {
                      const isSelected = isOptionSelected(opt);
                      return (
                        <Pressable
                          key={opt.key}
                          onPress={() => handleSelectOption(opt)}
                          className={cn(
                            "p-3.5 hover:bg-primary/5 active:bg-primary/10 transition-colors flex-row items-center justify-between gap-2",
                            isSelected && "bg-primary/10",
                          )}
                        >
                          <View className="w-1/3 min-w-[220px]">
                            <View className="flex-row items-center gap-1.5 flex-wrap">
                              <Text
                                className={cn(
                                  "text-xs font-bold text-foreground",
                                  isSelected && "text-primary",
                                )}
                              >
                                {opt.companyName}
                              </Text>
                              {opt.isPersonal ? (
                                <View className="px-1.5 py-0.5 rounded bg-muted">
                                  <Text className="text-[10px] font-semibold text-muted-foreground">
                                    Perorangan
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            {opt.companyPhone || opt.companyEmail ? (
                              <Text className="text-[11px] text-muted-foreground mt-0.5" numberOfLines={1}>
                                {[opt.companyPhone, opt.companyEmail].filter(Boolean).join(" · ")}
                              </Text>
                            ) : null}
                          </View>

                          <View className="w-1/4 min-w-[160px] px-2">
                            <Text className="text-xs font-semibold text-foreground" numberOfLines={1}>
                              {opt.picName}
                              {opt.position ? ` · ${opt.position}` : ""}
                            </Text>
                            {!opt.isPersonal && (opt.picPhone || opt.picEmail) ? (
                              <Text className="text-[11px] text-muted-foreground mt-0.5" numberOfLines={1}>
                                {[opt.picPhone, opt.picEmail].filter(Boolean).join(" · ")}
                              </Text>
                            ) : null}
                          </View>

                          <View className="w-36 px-2">
                            <Text className="text-xs text-foreground" numberOfLines={1}>
                              {opt.kota}
                            </Text>
                          </View>

                          <View className="flex-1 min-w-[100px] items-center px-2">
                            <StatusBadge status={opt.status} />
                          </View>

                          <View className="w-20 items-center justify-center">
                            {isSelected ? (
                              <View className="size-7 rounded-full bg-primary/20 items-center justify-center">
                                <Check size={14} color={colors.primary} />
                              </View>
                            ) : (
                              <View className="h-7 px-2.5 rounded-md items-center justify-center">
                                <Text className="text-[11px] font-semibold text-muted-foreground">
                                  Pilih
                                </Text>
                              </View>
                            )}
                          </View>
                        </Pressable>
                      );
                    })}

                    {filteredOptions.length === 0 && (
                      <View className="p-8 items-center justify-center gap-2">
                        <Text className="text-sm font-semibold text-muted-foreground">
                          Tidak ada data customer yang cocok dengan &quot;{q}&quot;
                        </Text>
                      </View>
                    )}
                  </ScrollView>
                </View>
              </ScrollView>
            </View>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
