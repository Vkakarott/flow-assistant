import type { Disciplina } from "./types";

export interface SlotPosition {
  id: number;
  nome: string;
  periodoIdeal: number;
}

export interface PlannerData {
  disciplinas: Disciplina[];
  catalog: Disciplina[];
}

const SLOTS_PER_PERIOD = 2;

export function isSlotId(id: number): boolean {
  return id < 0;
}

function toRoman(value: number): string {
  const table: Array<[number, string]> = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
    [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]
  ];
  let rest = value;
  let result = "";
  for (const [amount, symbol] of table) {
    while (rest >= amount) {
      result += symbol;
      rest -= amount;
    }
  }
  return result;
}

function compareDisplayOrder(a: { id: number; periodoIdeal: number }, b: { id: number; periodoIdeal: number }): number {
  return a.periodoIdeal - b.periodoIdeal || a.id - b.id;
}

export function buildSlotPositions(count: number, lastPeriod: number): SlotPosition[] {
  const placed = Array.from({ length: Math.max(0, count) }, (_, index) => {
    const stepsBack = Math.floor(index / SLOTS_PER_PERIOD);
    const periodoIdeal = index < SLOTS_PER_PERIOD * lastPeriod ? lastPeriod - stepsBack : lastPeriod;
    return { id: -(index + 1), periodoIdeal };
  });
  return placed
    .sort(compareDisplayOrder)
    .map((slot, index) => ({ ...slot, nome: `Optativa ${toRoman(index + 1)}` }));
}

/** Maps each slot card id to its display label ("Optativa I"), numbered in display order. */
export function buildSlotLabels(items: Disciplina[]): Map<number, string> {
  const labels = new Map<number, string>();
  items
    .filter((item) => isSlotId(item.id))
    .sort(compareDisplayOrder)
    .forEach((slot, index) => labels.set(slot.id, `Optativa ${toRoman(index + 1)}`));
  return labels;
}

/** Resolves each slot's chosen optativa; unknown or already-used choices leave the slot empty. */
function resolveChoices(
  slots: SlotPosition[],
  catalog: Map<number, Disciplina>,
  choices: Record<string, number>
): Map<number, number | null> {
  const used = new Set<number>();
  const resolved = new Map<number, number | null>();
  for (const slot of slots) {
    const chosen = choices[String(slot.id)];
    const valid = chosen !== undefined && catalog.has(chosen) && !used.has(chosen);
    if (valid) used.add(chosen);
    resolved.set(slot.id, valid ? chosen : null);
  }
  return resolved;
}

function buildSlotCard(
  slot: SlotPosition,
  chosen: Disciplina | undefined,
  mandatoryIds: Set<number>,
  slotByOptativa: Map<number, number>
): Disciplina {
  const base = { id: slot.id, periodoIdeal: slot.periodoIdeal, tipo: "optativa" as const };
  if (!chosen) {
    return { ...base, nome: slot.nome, preRequisitos: [], cargaHoraria: 0, creditos: 0, optionalSlot: { chosenId: null } };
  }
  const preRequisitos = chosen.preRequisitos
    .map((id) => (mandatoryIds.has(id) ? id : slotByOptativa.get(id)))
    .filter((id): id is number => id !== undefined && id !== slot.id);
  return {
    ...base,
    nome: chosen.nome,
    preRequisitos,
    cargaHoraria: chosen.cargaHoraria,
    creditos: chosen.creditos,
    optionalSlot: { chosenId: chosen.id }
  };
}

function remapPrerequisites(item: Disciplina, slotByOptativa: Map<number, number>, optativaIds: Set<number>): Disciplina {
  const preRequisitos = item.preRequisitos
    .map((id) => (optativaIds.has(id) ? slotByOptativa.get(id) : id))
    .filter((id): id is number => id !== undefined);
  return { ...item, preRequisitos };
}

export function buildPlannerData(
  items: Disciplina[],
  optionalSlots: number | null,
  choices: Record<string, number>
): PlannerData {
  if (optionalSlots === null) return { disciplinas: items, catalog: [] };

  const catalog = items.filter((item) => item.tipo === "optativa");
  const mandatory = items.filter((item) => item.tipo !== "optativa");
  const lastPeriod = mandatory.reduce((max, item) => Math.max(max, item.periodoIdeal), 1);
  const catalogById = new Map(catalog.map((item) => [item.id, item]));
  const slots = buildSlotPositions(optionalSlots, lastPeriod);
  const resolved = resolveChoices(slots, catalogById, choices);

  const slotByOptativa = new Map<number, number>();
  for (const [slotId, chosenId] of resolved) {
    if (chosenId !== null) slotByOptativa.set(chosenId, slotId);
  }
  const mandatoryIds = new Set(mandatory.map((item) => item.id));
  const optativaIds = new Set(catalogById.keys());

  const cards = slots.map((slot) => {
    const chosenId = resolved.get(slot.id) ?? null;
    return buildSlotCard(slot, chosenId === null ? undefined : catalogById.get(chosenId), mandatoryIds, slotByOptativa);
  });
  const remapped = mandatory.map((item) => remapPrerequisites(item, slotByOptativa, optativaIds));
  return { disciplinas: [...remapped, ...cards], catalog };
}

function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Case- and accent-insensitive match of a catalog item against a name or SIGAA code query. */
export function matchesQuery(item: Pick<Disciplina, "nome" | "codigo">, query: string): boolean {
  const needle = normalizeText(query.trim());
  if (!needle) return true;
  return normalizeText(item.nome).includes(needle) || normalizeText(item.codigo ?? "").includes(needle);
}
