import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import type { SigaaCourse, SigaaCurriculumSnapshot } from "./types";

export function makeFlowCode(course: SigaaCourse, curriculumId: string): string {
  return `sigaa-${course.institution}-${course.id}-${curriculumId}`;
}

export function validateSnapshot(snapshot: SigaaCurriculumSnapshot): string[] {
  const errors: string[] = [];
  if (!snapshot.items.length) errors.push("A matriz não tem disciplinas importáveis.");
  if (new Set(snapshot.items.map((item) => item.code)).size !== snapshot.items.length) {
    errors.push("A matriz contém códigos de disciplina duplicados.");
  }
  if (snapshot.items.some((item) => !item.code || !item.name || item.period < 1 || item.hours < 1)) {
    errors.push("Há disciplinas com código, nome, período ou carga horária inválidos.");
  }
  const incompleteWarnings = snapshot.warnings.filter((warning) =>
    warning.includes("não pôde ser interpretada") ||
    warning.includes("está sem link público") ||
    warning.includes("não foi possível ler os requisitos públicos")
  );
  if (incompleteWarnings.length) {
    errors.push("A coleta está incompleta. Atualize a prévia e tente importar novamente.");
  }
  return Array.from(new Set(errors));
}

export async function publishSigaaCurriculum(
  course: SigaaCourse,
  snapshot: SigaaCurriculumSnapshot
) {
  const flowCode = makeFlowCode(course, snapshot.curriculum.id);
  const displayName = `${course.name} · ${snapshot.curriculum.code}`;
  const sourceChecksum = createHash("sha256")
    .update(JSON.stringify({
      curriculum: snapshot.curriculum,
      effectiveTerm: snapshot.effectiveTerm,
      minimumHours: snapshot.minimumHours,
      items: snapshot.items.map(({ code, name, period, hours, type, requirements }) => ({
        code,
        name,
        period,
        hours,
        type,
        requirements
      }))
    }))
    .digest("hex");

  const imported = await prisma.$transaction(async (tx) => {
    const existing = await tx.flowItem.findMany({
      where: { flowCode },
      select: { id: true, externalCode: true }
    });
    const idByCode = new Map(
      existing
        .filter((item): item is typeof item & { externalCode: string } => Boolean(item.externalCode))
        .map((item) => [item.externalCode, item.id])
    );
    let nextId = Math.max(0, ...existing.map((item) => item.id)) + 1;
    for (const item of snapshot.items) {
      if (!idByCode.has(item.code)) idByCode.set(item.code, nextId++);
    }

    for (const item of snapshot.items) {
      const id = idByCode.get(item.code);
      if (id === undefined) throw new Error(`Não foi possível atribuir ID para ${item.code}.`);

      const preRequisitos = Array.from(
        new Set(
          item.requirements
            .filter((requirement) => requirement.kind === "prerequisite" && requirement.codes.length === 1)
            .map((requirement) => idByCode.get(requirement.codes[0]))
            .filter((value): value is number => value !== undefined)
        )
      );
      const externalRequirements = item.requirements as unknown as Prisma.InputJsonValue;
      const data = {
        nome: item.name,
        periodoIdeal: item.period,
        preRequisitos,
        cargaHoraria: item.hours,
        creditos: Math.floor(item.hours / 16),
        tipo: item.type,
        externalCode: item.code,
        externalRequirements,
        active: true
      };

      await tx.flowItem.upsert({
        where: { flowCode_id: { flowCode, id } },
        update: data,
        create: { flowCode, id, ...data }
      });
    }

    const activeCodes = snapshot.items.map((item) => item.code);
    await tx.flowItem.updateMany({
      where: {
        flowCode,
        externalCode: { notIn: activeCodes }
      },
      data: { active: false }
    });

    await tx.flowCatalog.upsert({
      where: { flowCode },
      update: {
        displayName,
        source: "sigaa",
        institutionCode: course.institution,
        courseExternalId: course.id,
        courseName: course.name,
        curriculumExternalId: snapshot.curriculum.id,
        curriculumCode: snapshot.curriculum.code,
        sourceUrl: snapshot.curriculum.url,
        sourceChecksum,
        fetchedAt: new Date()
      },
      create: {
        flowCode,
        displayName,
        source: "sigaa",
        institutionCode: course.institution,
        courseExternalId: course.id,
        courseName: course.name,
        curriculumExternalId: snapshot.curriculum.id,
        curriculumCode: snapshot.curriculum.code,
        sourceUrl: snapshot.curriculum.url,
        sourceChecksum
      }
    });

    return { inserted: snapshot.items.length };
  });

  return { flowCode, displayName, ...imported };
}
