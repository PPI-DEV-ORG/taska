import * as React from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { CheckCircle2, FileText, X } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { FileUploader, type FileUploaderHandle } from "@/components/akuntra/file-uploader";
import { openFilePreview } from "@/components/akuntra/file-preview-modal";
import { authFileUrl } from "@/services/api";
import { useApp } from "@/store/app-store";
import { colors } from "@/tokens";
import { type Row } from "@/constants/modules";
import { getTaskProofFiles, isImageFile, type TaskImageFile } from "./task-tree";

export function CompleteTaskDialog({
  task,
  open,
  onOpenChange,
  onCompleted,
}: {
  task: Row | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCompleted?: (task: Row) => void;
}) {
  const { patchRow, setStatus, toast } = useApp();
  const [proofFiles, setProofFiles] = React.useState<TaskImageFile[]>([]);
  const [uploaderKey, setUploaderKey] = React.useState(0);
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const fileUploaderRef = React.useRef<FileUploaderHandle | null>(null);
  const [prevKey, setPrevKey] = React.useState<string | null>(null);

  const currentKey = open && task ? `${task.id}-${open}` : null;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    if (open && task) {
      setProofFiles(getTaskProofFiles(task));
      setNote(String(task.completionNote ?? ""));
      setUploaderKey((k) => k + 1);
    }
  }

  if (!task) return null;

  async function handleComplete() {
    if (fileUploaderRef.current?.hasStaged()) {
      try {
        await fileUploaderRef.current.flush();
      } catch {}
    }

    const proofFileIds = proofFiles.map((f) => f.id);
    const firstFid = proofFileIds[0] ?? (task?.proofFileId || task?.bastFileId || task?.fileId ? Number(task.proofFileId || task.bastFileId || task.fileId) : null);

    if (!proofFileIds.length && !firstFid) {
      toast("Bukti selesai tugas (minimal 1 foto/dokumen) wajib diunggah", "danger");
      return;
    }

    const finalProofIds = proofFileIds.length ? proofFileIds : firstFid ? [firstFid] : [];

    setSubmitting(true);
    try {
      const trimmedNote = note.trim();
      const patchOk = await patchRow("tasks", task!.id, {
        status: "DONE",
        progres: 100,
        proofFileId: firstFid,
        proofFileIds: finalProofIds,
        proofFiles,
        fileId: firstFid,
        ...(trimmedNote ? { completionNote: trimmedNote } : {}),
      });
      if (!patchOk) return;

      const statusExtra: Record<string, any> = {
        ...(firstFid ? { proofFileId: firstFid } : {}),
        proofFileIds: finalProofIds,
        ...(trimmedNote ? { completionNote: trimmedNote } : {}),
      };
      const statusOk = await setStatus(
        "tasks",
        task!.id,
        "DONE",
        trimmedNote || undefined,
        statusExtra,
      );
      if (!statusOk) return;
      toast("Tugas berhasil diselesaikan dengan bukti!");
      onOpenChange(false);
      onCompleted?.({
        ...task!,
        status: "DONE",
        progres: 100,
        proofFileId: firstFid,
        proofFileIds: finalProofIds,
        proofFiles,
        fileId: firstFid,
        ...(trimmedNote ? { completionNote: trimmedNote } : {}),
      });
    } catch (err: any) {
      toast(err?.message || "Gagal menyelesaikan tugas", "danger");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex-row items-center gap-2">
            <CheckCircle2 size={18} className="text-primary" />
            <Text className="font-bold text-base">Selesaikan Tugas</Text>
          </DialogTitle>
          <DialogDescription>
            Tugas &quot;{task.nama}&quot; akan ditandai selesai (DONE 100%). Unggah satu atau beberapa foto/dokumen bukti penyelesaian.
          </DialogDescription>
        </DialogHeader>

        <ScrollView className="flex-1 -mx-1 px-1" contentContainerClassName="gap-3 py-2" showsVerticalScrollIndicator>
          {proofFiles.length > 0 ? (
            <View className="gap-1.5">
              <Text className="text-xs font-semibold text-foreground">
                Bukti Terlampir ({proofFiles.length})
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {proofFiles.map((f) => {
                  const url = authFileUrl(f.id);
                  const isImg = isImageFile(f);
                  return (
                    <View
                      key={f.id}
                      className="relative w-20 h-20 rounded-lg overflow-hidden border border-border bg-card"
                    >
                      <Pressable
                        onPress={() => openFilePreview({ url, title: f.originalName })}
                        className="w-full h-full items-center justify-center p-1"
                      >
                        {isImg ? (
                          <Image source={{ uri: url }} className="w-full h-full rounded" resizeMode="cover" />
                        ) : (
                          <View className="items-center justify-center gap-1 px-1">
                            <FileText size={20} color={colors.primary} />
                            <Text className="text-[9px] text-muted-foreground text-center" numberOfLines={2}>
                              {f.originalName}
                            </Text>
                          </View>
                        )}
                      </Pressable>
                      <Pressable
                        onPress={() => setProofFiles((prev) => prev.filter((x) => x.id !== f.id))}
                        accessibilityLabel={`Hapus ${f.originalName}`}
                        className="absolute top-1 right-1 size-5 rounded-full bg-black/70 items-center justify-center"
                      >
                        <X size={11} color="#ffffff" />
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          <FileUploader
            key={uploaderKey}
            label="Upload Bukti Selesai (Bisa Banyak Foto / PDF) *"
            kind="semua"
            multiple
            accept="image/*,application/pdf,.pdf,.jpg,.jpeg,.png,.webp"
            allowedExtensions={["jpg", "jpeg", "png", "webp", "pdf"]}
            category="task-proof"
            handleRef={(h) => { fileUploaderRef.current = h; }}
            autoFlush
            onUploaded={(id, file) => {
              setProofFiles((prev) =>
                prev.some((x) => x.id === id)
                  ? prev
                  : [...prev, { id, originalName: file.name, mimeType: file.mimeType || "image/jpeg" }],
              );
            }}
            onRemoved={(fileId) => {
              if (fileId != null) {
                setProofFiles((prev) => prev.filter((x) => x.id !== fileId));
              }
            }}
          />

          <View className="gap-1">
            <Text className="text-xs text-muted-foreground font-medium">Catatan Penyelesaian (Opsional)</Text>
            <Textarea
              value={note}
              onChangeText={setNote}
              placeholder="Contoh: Pekerjaan selesai dites normal, dokumentasi terlampir..."
              numberOfLines={3}
            />
          </View>
        </ScrollView>

        <DialogFooter className="shrink-0 gap-2 pt-2">
          <Button variant="outline" onPress={() => onOpenChange(false)} disabled={submitting}>
            <Text>Batal</Text>
          </Button>
          <Button onPress={handleComplete} disabled={submitting}>
            <Text className="text-white font-semibold">{submitting ? "Menyimpan..." : "Tandai Selesai"}</Text>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
