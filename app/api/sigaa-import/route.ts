import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../src/auth/options";
import {
  getUfgCourses,
  getUfgCurricula,
  getUfgCurriculumSnapshot
} from "../../../src/server/sigaa/ufg";
import {
  makeFlowCode,
  publishSigaaCurriculum,
  validateSnapshot
} from "../../../src/server/sigaa/import-flow";
import { getFlowOptionalSlots } from "../../../src/server/flow";
import type { SigaaCourse } from "../../../src/server/sigaa/types";

export const runtime = "nodejs";
export const maxDuration = 300;

async function authorize() {
  return Boolean(await getServerSession(authOptions));
}

async function getCourseAndCurriculum(courseId: string, curriculumId: string) {
  const [courses, curricula] = await Promise.all([
    getUfgCourses(),
    getUfgCurricula(courseId)
  ]);
  const course = courses.find((candidate) => candidate.id === courseId);
  const listedCurriculum = curricula.find((candidate) => candidate.id === curriculumId);
  const curriculum = course && listedCurriculum
    ? { ...listedCurriculum, courseName: course.name }
    : null;
  if (!course || !curriculum) return null;
  return { course, curriculum };
}

const MAX_OPTIONAL_SLOTS = 20;

function buildPppUrl(courseId: string): string {
  return `https://sigaa.sistemas.ufg.br/sigaa/public/curso/ppp.jsf?lc=pt_BR&id=${courseId}`;
}

function parseOptionalSlots(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 0 && value <= MAX_OPTIONAL_SLOTS ? value : null;
}

async function buildPreviewResponse(
  course: SigaaCourse,
  curriculum: Parameters<typeof getUfgCurriculumSnapshot>[0]
) {
  const snapshot = await getUfgCurriculumSnapshot(curriculum, true);
  const items = snapshot.items.map(({ code, name, period, hours, type, requirements }) => ({
    code,
    name,
    period,
    hours,
    type,
    requirements
  }));
  const savedOptionalSlots = await getFlowOptionalSlots(makeFlowCode(course, curriculum.id));
  return NextResponse.json(
    { snapshot: { ...snapshot, items }, savedOptionalSlots, pppUrl: buildPppUrl(course.id) },
    { headers: { "Cache-Control": "no-store" } }
  );
}

function errorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Falha ao consultar o SIGAA.";
  return NextResponse.json({ error: message }, { status: 502 });
}

export async function GET(request: Request) {
  if (!(await authorize())) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const resource = searchParams.get("resource");

  try {
    if (resource === "courses") {
      const courses = await getUfgCourses();
      return NextResponse.json({ courses }, { headers: { "Cache-Control": "no-store" } });
    }

    const courseId = searchParams.get("courseId") ?? "";
    if (!/^\d+$/.test(courseId)) {
      return NextResponse.json({ error: "Selecione um curso válido." }, { status: 400 });
    }

    if (resource === "curricula") {
      const curricula = await getUfgCurricula(courseId);
      return NextResponse.json({ curricula }, { headers: { "Cache-Control": "no-store" } });
    }

    if (resource === "preview") {
      const curriculumId = searchParams.get("curriculumId") ?? "";
      if (!/^\d+$/.test(curriculumId)) {
        return NextResponse.json({ error: "Selecione uma matriz válida." }, { status: 400 });
      }

      const selected = await getCourseAndCurriculum(courseId, curriculumId);
      if (!selected) {
        return NextResponse.json({ error: "Curso ou matriz não encontrados no SIGAA." }, { status: 404 });
      }

      return await buildPreviewResponse(selected.course, selected.curriculum);
    }

    return NextResponse.json({ error: "Tipo de consulta inválido." }, { status: 400 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  if (!(await authorize())) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "Banco de dados não configurado." }, { status: 503 });
  }

  let payload: { institution?: string; courseId?: string; curriculumId?: string; optionalSlots?: unknown };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });
  }

  const institution = payload.institution ?? "ufg";
  const courseId = payload.courseId ?? "";
  const curriculumId = payload.curriculumId ?? "";
  if (institution !== "ufg" || !/^\d+$/.test(courseId) || !/^\d+$/.test(curriculumId)) {
    return NextResponse.json({ error: "Selecione uma instituição, curso e matriz válidos." }, { status: 400 });
  }

  const optionalSlots = parseOptionalSlots(payload.optionalSlots);
  if (optionalSlots === null) {
    return NextResponse.json({ error: "Informe quantas optativas o curso exige (0 a 20)." }, { status: 400 });
  }

  try {
    const selected = await getCourseAndCurriculum(courseId, curriculumId);
    if (!selected) {
      return NextResponse.json({ error: "Curso ou matriz não encontrados no SIGAA." }, { status: 404 });
    }
    const snapshot = await getUfgCurriculumSnapshot(selected.curriculum, true);
    const structuralErrors = validateSnapshot(snapshot);
    if (structuralErrors.length) {
      return NextResponse.json({ error: structuralErrors.join(" "), warnings: snapshot.warnings }, { status: 422 });
    }

    const imported = await publishSigaaCurriculum(selected.course, snapshot, optionalSlots);
    return NextResponse.json({ ok: true, ...imported, warnings: snapshot.warnings });
  } catch (error) {
    return errorResponse(error);
  }
}
