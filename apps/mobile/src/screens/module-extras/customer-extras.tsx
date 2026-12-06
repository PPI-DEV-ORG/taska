import * as React from "react";
import { Pressable, View } from "react-native";
import { Pencil, Plus, Star, Trash2, User, Phone, Mail } from "lucide-react-native";
import { FormField, Panel } from "@/components/akuntra/basics";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/services/api";
import { useApp } from "@/store/app-store";
import { colors } from "@/tokens";
import { cn } from "@/lib/utils";
import type { Row } from "@/constants/modules";

type CustomerContact = {
  id: number;
  name: string;
  position?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
  isPrimary?: boolean;
  status?: string;
};

export function CustomerExtras({
  row,
  onRefresh,
}: {
  row: Row;
  onRefresh?: () => Promise<void> | void;
}) {
  const { can, refreshModule, toast } = useApp();
  const canCreate = can("customers", "C");
  const canUpdate = can("customers", "U");
  const isPersonal = row.type === "PERORANGAN" || row.tipePelanggan === "Perorangan";

  const [localContacts, setLocalContacts] = React.useState<CustomerContact[] | null>(null);
  const contacts: CustomerContact[] = localContacts ?? (Array.isArray(row.contacts) ? row.contacts : []);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CustomerContact | null>(null);
  const [name, setName] = React.useState("");
  const [position, setPosition] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [isPrimary, setIsPrimary] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [err, setErr] = React.useState("");

  const reloadContacts = React.useCallback(async () => {
    try {
      const list = await api<CustomerContact[]>("GET", `/customers/${row.id}/contacts`);
      if (Array.isArray(list)) setLocalContacts(list);
    } catch {}
    await onRefresh?.();
    void refreshModule("customers");
  }, [row.id, onRefresh, refreshModule]);

  function openAdd() {
    setEditing(null);
    setName("");
    setPosition("");
    setPhone("");
    setEmail("");
    setIsPrimary(contacts.length === 0);
    setErr("");
    setModalOpen(true);
  }

  function openEdit(c: CustomerContact) {
    setEditing(c);
    setName(c.name || "");
    setPosition(c.position || "");
    setPhone(c.phone || "");
    setEmail(c.email || "");
    setIsPrimary(Boolean(c.isPrimary));
    setErr("");
    setModalOpen(true);
  }

  async function handleSave() {
    if (!name.trim()) {
      setErr("Nama kontak PIC wajib diisi.");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const body = {
        name: name.trim(),
        position: position.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        isPrimary,
      };
      if (editing) {
        await api("PATCH", `/customers/${row.id}/contacts/${editing.id}`, body);
        toast("Kontak PIC diperbarui.", "success");
      } else {
        await api("POST", `/customers/${row.id}/contacts`, body);
        toast(`Kontak "${name.trim()}" ditambahkan.`, "success");
      }
      setModalOpen(false);
      await reloadContacts();
    } catch (e: any) {
      setErr(e?.message || "Gagal menyimpan kontak.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSetPrimary(c: CustomerContact) {
    try {
      await api("PATCH", `/customers/${row.id}/contacts/${c.id}`, { isPrimary: true });
      toast(`"${c.name}" dijadikan PIC utama.`, "success");
      await reloadContacts();
    } catch (e: any) {
      toast(e?.message || "Gagal mengubah PIC utama.", "danger");
    }
  }

  async function handleDelete(c: CustomerContact) {
    try {
      await api("DELETE", `/customers/${row.id}/contacts/${c.id}`);
      toast(`Kontak "${c.name}" dihapus.`, "success");
      await reloadContacts();
    } catch (e: any) {
      toast(e?.message || "Gagal menghapus kontak.", "danger");
    }
  }

  return (
    <>
      <Panel
        title={isPersonal ? "Kontak Pelanggan" : `Daftar Kontak / PIC (${contacts.length})`}
        right={
          canCreate && !isPersonal ? (
            <Button size="sm" variant="outline" onPress={openAdd} className="gap-1.5">
              <Plus size={14} color={colors.primary} />
              <Text className="text-xs font-semibold text-primary">Tambah PIC</Text>
            </Button>
          ) : null
        }
      >
        {contacts.length === 0 ? (
          <Text className="text-xs text-muted-foreground">
            Belum ada kontak PIC terdaftar untuk pelanggan ini.
          </Text>
        ) : (
          <View className="gap-2">
            {contacts.map((c) => (
              <View
                key={c.id}
                className={cn(
                  "rounded-xl border p-3 flex-row items-start justify-between gap-2",
                  c.isPrimary ? "border-primary/40 bg-primary/5" : "border-border bg-card",
                )}
              >
                <View className="flex-1 min-w-0 gap-1">
                  <View className="flex-row items-center flex-wrap gap-1.5">
                    <User size={14} color={c.isPrimary ? colors.primary : colors.muted} />
                    <Text className="text-sm font-semibold text-foreground">{c.name}</Text>
                    {c.isPrimary ? (
                      <View className="px-2 py-0.5 rounded-full bg-primary/15">
                        <Text className="text-[10px] font-semibold text-primary">PIC Utama</Text>
                      </View>
                    ) : null}
                    {c.position ? (
                      <Text className="text-xs text-muted-foreground">· {c.position}</Text>
                    ) : null}
                  </View>
                  <View className="flex-row flex-wrap items-center gap-3">
                    {c.phone ? (
                      <View className="flex-row items-center gap-1">
                        <Phone size={12} color={colors.muted} />
                        <Text className="text-xs text-muted-foreground">{c.phone}</Text>
                      </View>
                    ) : null}
                    {c.email ? (
                      <View className="flex-row items-center gap-1">
                        <Mail size={12} color={colors.muted} />
                        <Text className="text-xs text-muted-foreground">{c.email}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {canUpdate ? (
                  <View className="flex-row items-center gap-1 shrink-0">
                    {!c.isPrimary && !isPersonal ? (
                      <Pressable
                        onPress={() => void handleSetPrimary(c)}
                        hitSlop={6}
                        className="size-8 rounded-lg border border-border items-center justify-center bg-card"
                      >
                        <Star size={14} color={colors.muted} />
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => openEdit(c)}
                      hitSlop={6}
                      className="size-8 rounded-lg border border-border items-center justify-center bg-card"
                    >
                      <Pencil size={14} color={colors.text} />
                    </Pressable>
                    {contacts.length > 1 ? (
                      <Pressable
                        onPress={() => void handleDelete(c)}
                        hitSlop={6}
                        className="size-8 rounded-lg border border-border items-center justify-center bg-card"
                      >
                        <Trash2 size={14} color={colors.danger} />
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </Panel>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Kontak PIC" : "Tambah Kontak PIC"}</DialogTitle>
          </DialogHeader>
          <View className="gap-3 py-1">
            <FormField label="Nama Kontak PIC" required error={err}>
              <Input
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  setErr("");
                }}
                placeholder="Contoh: Pak Mulyadi"
                autoFocus
              />
            </FormField>
            <FormField label="Jabatan (Opsional)">
              <Input
                value={position}
                onChangeText={setPosition}
                placeholder="Contoh: Procurement / IT Manager"
              />
            </FormField>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <FormField label="Telepon / WA">
                  <Input
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="0812-xxxx-xxxx"
                    keyboardType="phone-pad"
                  />
                </FormField>
              </View>
              <View className="flex-1">
                <FormField label="Email">
                  <Input
                    value={email}
                    onChangeText={setEmail}
                    placeholder="nama@perusahaan.com"
                    keyboardType="email-address"
                  />
                </FormField>
              </View>
            </View>
            {!isPersonal ? (
              <Pressable
                onPress={() => setIsPrimary((p) => !p)}
                className="flex-row items-center gap-2 py-1"
              >
                <View
                  className={cn(
                    "size-4 rounded border items-center justify-center",
                    isPrimary ? "bg-primary border-primary" : "border-border bg-card",
                  )}
                >
                  {isPrimary ? <Star size={10} color={colors.background} /> : null}
                </View>
                <Text className="text-xs text-foreground">Jadikan PIC Utama perusahaan</Text>
              </Pressable>
            ) : null}
          </View>
          <DialogFooter className="flex-row justify-end gap-2 pt-2">
            <Button variant="outline" onPress={() => setModalOpen(false)} disabled={saving}>
              <Text>Batal</Text>
            </Button>
            <Button onPress={() => void handleSave()} disabled={saving}>
              <Text>{saving ? "Menyimpan..." : "Simpan"}</Text>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
