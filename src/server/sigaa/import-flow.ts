import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { buildFlowItemRows, type FlowItemRow } from "./flow-rows";
import type { SigaaCourse, SigaaCurriculumSnapshot } from "./types";

// The database is remote (~800ms per round trip), so the publish transaction
// keeps its query count constant and gets headroom over Prisma's 5s default.
const PUBLISH_TRANSACTION = { maxWait: 10_000, timeout: 30_000 };

async function upsertFlowItems(
  tx: Prisma.TransactionClient,
  flowCode: string,
  rows: FlowItemRow[]
): Promise<void> {
  const values = rows.map((row) => Prisma.sql`(
    ${flowCode}, ${row.id}, ${row.externalCode}, ${JSON.stringify(row.externalRequirements)}::jsonb,
    true, ${row.nome}, ${row.periodoIdeal}, ${row.preRequisitos}::int[],
    ${row.cargaHoraria}, ${row.creditos}, ${row.tipo}, NOW()
  )`);
  await tx.$executeRaw`
    INSERT INTO "flow_items" (
      "flow_code", "id", "external_code", "external_requirements",
      "active", "nome", "periodo_ideal", "pre_requisitos",
      "carga_horaria", "creditos", "tipo", "updated_at"
    )
    VALUES ${Prisma.join(values)}
    ON CONFLICT ("flow_code", "id") DO UPDATE SET
      "external_code" = EXCLUDED."external_code",
      "external_requirements" = EXCLUDED."external_requirements",
      "active" = true,
      "nome" = EXCLUDED."nome",
      "periodo_ideal" = EXCLUDED."periodo_ideal",
      "pre_requisitos" = EXCLUDED."pre_requisitos",
      "carga_horaria" = EXCLUDED."carga_horaria",
      "creditos" = EXCLUDED."creditos",
      "tipo" = EXCLUDED."tipo",
      "updated_at" = NOW()
  `;
}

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
  snapshot: SigaaCurriculumSnapshot,
  optionalSlots: number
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
    await upsertFlowItems(tx, flowCode, buildFlowItemRows(snapshot.items, existing));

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
        optionalSlots,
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
        sourceChecksum,
        optionalSlots
      }
    });

    return { inserted: snapshot.items.length };
  }, PUBLISH_TRANSACTION);

  return { flowCode, displayName, ...imported };
}
