import * as React from "react";
import { ActivityIndicator, Platform, Pressable, View } from "react-native";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { colors } from "@/tokens";
import { api } from "@/services/api";
import { pickNativeDocuments } from "@/lib/native-file-picker";
import { useApp } from "@/store/app-store";
import {
  UploadCloud,
  FileCheck,
  AlertTriangle,
} from "lucide-react-native";
import type { FileItem } from "./types";

export function FileReplaceDialog({
  visible,
  onClose,
  onSuccess,
  file,
}: {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  file?: FileItem | null;
}) {
  const { toast } = useApp();
  const [selectedFile, setSelectedFile] = React.useState<any | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handlePickFile = async () => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const input = document.createElement("input");
      input.type = "file";
      input.onchange = (e: any) => {
        const f = e.target?.files?.[0];
        if (f) {
          setSelectedFile(f);
        }
      };
      input.click();
      return;
    }
    try {
      const picked = await pickNativeDocuments({ multiple: false, mimeTypes: "*/*" });
      if (picked[0]) {
        setSelectedFile({
          uri: picked[0].uri,
          name: picked[0].name,
          size: picked[0].size,
          type: picked[0].mimeType,
          isNative: true,
        });
      }
    } catch (e) {
      toast((e as Error).message || "Gagal memilih berkas.", "danger");
    }
  };

  const handleUpload = async () => {
    if (!file || !selectedFile) {
      toast("Pilih berkas pengganti terlebih dahulu", "danger");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      if (selectedFile.isNative) {
        formData.append("file", {
          uri: selectedFile.uri,
          name: selectedFile.name,
          type: selectedFile.type || "application/octet-stream",
        } as any);
      } else {
        formData.append("file", selectedFile);
      }

      await api("PUT", `/file-management/files/${file.id}/replace`, undefined, { form: formData });
      toast("Berkas berhasil diperbarui ke versi baru!", "success");
      onSuccess();
      onClose();
    } catch (e) {
      toast((e as Error).message, "danger");
    } finally {
      setSubmitting(false);
    }
  };

  if (!file) return null;

  return (
    <Dialog open={visible} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md bg-card p-4 sm:p-6 gap-0">
          {/* Header */}
          <View className="mb-4 flex-row items-center justify-between border-b border-border pb-3 pr-8">
            <View className="flex-1 min-w-0 flex-row items-center gap-2.5">
              <View className="rounded-xl p-2 shrink-0" style={{ backgroundColor: `${colors.primary}1A` }}>
                <UploadCloud size={20} color={colors.primary} />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-base font-bold text-foreground" numberOfLines={1}>Ganti Berkas</Text>
                <Text className="text-xs text-muted-foreground" numberOfLines={1} ellipsizeMode="middle">{file.displayName}</Text>
              </View>
            </View>
          </View>

          <View className="space-y-4">
            <View className="gap-2 rounded-xl border border-border/80 bg-muted/20 p-3">
              <View className="flex-row items-center gap-1.5">
                <FileCheck size={14} color={colors.primary} />
                <Text className="text-xs font-semibold text-foreground">Prinsip Versioning PRD</Text>
              </View>
              <Text className="text-[11px] text-muted-foreground">
                ID berkas tetap sama sehingga seluruh dokumen ({file.usedBy.length} relasi transaksi) tetap terhubung secara otomatis ke versi terbaru.
              </Text>
            </View>

            {/* Area Pilih Berkas */}
            <Pressable
              onPress={handlePickFile}
              className="items-center justify-center rounded-xl border-2 border-dashed border-border/90 bg-muted/10 p-6 hover:bg-muted/30"
            >
              <UploadCloud size={32} color={colors.primary} />
              <Text className="mt-2 text-xs font-bold text-foreground">
                {selectedFile ? selectedFile.name : "Klik untuk Memilih Berkas Pengganti"}
              </Text>
              {selectedFile ? (
                <Text className="text-[10px] text-muted-foreground">
                  Ukuran: {(selectedFile.size / 1024).toFixed(1)} KB
                </Text>
              ) : (
                <Text className="text-[10px] text-muted-foreground">PDF, Gambar, Excel, dsb</Text>
              )}
            </Pressable>
          </View>

          {/* Footer */}
          <View className="mt-6 flex-row justify-end gap-2 border-t border-border pt-3">
            <Button variant="ghost" size="sm" onPress={onClose} disabled={submitting}>
              <Text>Batal</Text>
            </Button>
            <Button
              size="sm"
              onPress={handleUpload}
              disabled={submitting || !selectedFile}
              style={{ backgroundColor: colors.primary }}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <Text className="text-white font-semibold">Unggah Versi Baru</Text>
              )}
            </Button>
          </View>
      </DialogContent>
    </Dialog>
  );
}
