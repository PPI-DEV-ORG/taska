import { describe, it, expect, vi } from "vitest";
import { ProjectsService } from "./projects.service.js";

function makeProjectsService(
  project: { id: number; status: string; progress: number },
  taskStatuses: string[],
) {
  const projectUpdate = vi.fn().mockImplementation(async ({ data }) => ({
    ...project,
    ...data,
  }));

  const prisma = {
    main: {
      project: {
        findUniqueOrThrow: vi.fn().mockResolvedValue(project),
        update: projectUpdate,
      },
      task: {
        findMany: vi.fn().mockResolvedValue(taskStatuses.map((status) => ({ status }))),
      },
    },
  };

  const svc = new ProjectsService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { svc, projectUpdate };
}

describe("ProjectsService.recomputeProgress", () => {
  it("menghitung rasio DONE tanpa menyertakan REJECTED dan BLOCKED", async () => {
    // 2 DONE dari 4 tugas aktif (TODO, IN_PROGRESS, DONE, DONE) => 50%
    // REJECTED dan BLOCKED diabaikan
    const { svc, projectUpdate } = makeProjectsService(
      { id: 1, status: "BERJALAN", progress: 20 },
      ["TODO", "IN_PROGRESS", "DONE", "DONE", "REJECTED", "BLOCKED"],
    );

    const res = await svc.recomputeProgress(1);
    expect(projectUpdate).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { progress: 50 },
    });
    expect(res.progress).toBe(50);
    expect(res.status).toBe("BERJALAN");
  });

  it("mencapai 100% saat semua tugas aktif DONE tanpa menutup status proyek", async () => {
    const { svc, projectUpdate } = makeProjectsService(
      { id: 2, status: "BERJALAN", progress: 75 },
      ["DONE", "DONE", "REJECTED", "BLOCKED"],
    );

    const res = await svc.recomputeProgress(2);
    expect(projectUpdate).toHaveBeenCalledWith({
      where: { id: 2 },
      data: { progress: 100 },
    });
    expect(res.progress).toBe(100);
    expect(res.status).toBe("BERJALAN");
  });

  it("turun kembali saat tugas baru ditambahkan setelah sebelumnya 100%", async () => {
    // 4 DONE + 1 TODO baru => 80%
    const { svc, projectUpdate } = makeProjectsService(
      { id: 3, status: "BERJALAN", progress: 100 },
      ["DONE", "DONE", "DONE", "DONE", "TODO"],
    );

    const res = await svc.recomputeProgress(3);
    expect(projectUpdate).toHaveBeenCalledWith({
      where: { id: 3 },
      data: { progress: 80 },
    });
    expect(res.progress).toBe(80);
  });

  it("mempertahankan progres manual bila belum ada tugas aktif", async () => {
    const { svc, projectUpdate } = makeProjectsService(
      { id: 4, status: "BERJALAN", progress: 35 },
      ["REJECTED", "BLOCKED"],
    );

    const res = await svc.recomputeProgress(4);
    expect(projectUpdate).not.toHaveBeenCalled();
    expect(res.progress).toBe(35);
  });
});
