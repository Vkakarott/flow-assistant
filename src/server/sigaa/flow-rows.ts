import type { SigaaCurriculumItem, SigaaRequirement } from "./types";

export interface ExistingFlowItem {
  id: number;
  externalCode: string | null;
}

export interface FlowItemRow {
  id: number;
  externalCode: string;
  externalRequirements: SigaaRequirement[];
  nome: string;
  periodoIdeal: number;
  preRequisitos: number[];
  cargaHoraria: number;
  creditos: number;
  tipo: string;
}

// Local ids stay stable per SIGAA code so stored progress survives reimports.
function assignIds(
  items: SigaaCurriculumItem[],
  existing: ExistingFlowItem[]
): Map<string, number> {
  const idByCode = new Map<string, number>();
  for (const row of existing) {
    if (row.externalCode) idByCode.set(row.externalCode, row.id);
  }
  let nextId = Math.max(0, ...existing.map((row) => row.id)) + 1;
  for (const item of items) {
    if (!idByCode.has(item.code)) idByCode.set(item.code, nextId++);
  }
  return idByCode;
}

// True when the expression only joins its codes with "E", so every code is
// required; any other token ("OU", unknown words) makes it ambiguous.
export function isAllRequired(requirement: SigaaRequirement): boolean {
  const codes = new Set(requirement.codes);
  return requirement.sourceText
    .replace(/[()]/g, " ")
    .split(/\s+/)
    .filter((token) => token && !codes.has(token.toUpperCase()))
    .every((token) => token.toUpperCase() === "E");
}

function mapPrerequisites(item: SigaaCurriculumItem, idByCode: Map<string, number>): number[] {
  const ids = item.requirements
    .filter((requirement) => requirement.kind === "prerequisite" && isAllRequired(requirement))
    .flatMap((requirement) => requirement.codes.map((code) => idByCode.get(code)))
    .filter((value): value is number => value !== undefined);
  return Array.from(new Set(ids));
}

export function buildFlowItemRows(
  items: SigaaCurriculumItem[],
  existing: ExistingFlowItem[]
): FlowItemRow[] {
  const idByCode = assignIds(items, existing);
  return items.map((item) => {
    const id = idByCode.get(item.code);
    if (id === undefined) throw new Error(`Não foi possível atribuir ID para ${item.code}.`);
    return {
      id,
      externalCode: item.code,
      externalRequirements: item.requirements,
      nome: item.name,
      periodoIdeal: item.period,
      preRequisitos: mapPrerequisites(item, idByCode),
      cargaHoraria: item.hours,
      creditos: Math.floor(item.hours / 16),
      tipo: item.type
    };
  });
}
