import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPlannerData, buildSlotLabels, matchesQuery, buildSlotPositions, isSlotId } from "./optional-slots";
import { buildSimulationPlan } from "./simulation";
import type { Disciplina } from "./types";

function item(
  id: number,
  tipo: Disciplina["tipo"],
  periodoIdeal: number,
  preRequisitos: number[] = []
): Disciplina {
  return { id, nome: `Item ${id}`, periodoIdeal, preRequisitos, cargaHoraria: 60, creditos: 4, tipo };
}

const state = { concluidas: [], cursando: [], ingresso: { ano: 2024, semestre: 1 as const } };

describe("buildSlotPositions", () => {
  it("places five slots backwards from the last period, two per period", () => {
    const slots = buildSlotPositions(5, 9);
    assert.deepEqual(
      slots.map((s) => [s.nome, s.periodoIdeal]),
      [
        ["Optativa I", 7],
        ["Optativa II", 8],
        ["Optativa III", 8],
        ["Optativa IV", 9],
        ["Optativa V", 9]
      ]
    );
    assert.deepEqual(slots.map((s) => s.id).sort((a, b) => b - a), [-1, -2, -3, -4, -5]);
  });

  it("keeps remaining slot ids when the count shrinks", () => {
    const ids = (n: number) => new Set(buildSlotPositions(n, 9).map((s) => s.id));
    assert.ok([...ids(4)].every((id) => ids(5).has(id)));
    assert.ok(!ids(4).has(-5));
  });

  it("stacks overflow slots in the last period", () => {
    const slots = buildSlotPositions(20, 9);
    assert.equal(slots.length, 20);
    assert.equal(slots.filter((s) => s.periodoIdeal === 9).length, 4);
  });
});

describe("buildPlannerData", () => {
  it("returns legacy items untouched when optionalSlots is null", () => {
    const items = [item(1, "obrigatoria", 1), item(10, "optativa", 5)];
    const result = buildPlannerData(items, null, {});
    assert.equal(result.disciplinas, items);
    assert.deepEqual(result.catalog, []);
  });

  it("replaces catalog optativas with empty slots", () => {
    const items = [
      item(1, "obrigatoria", 1),
      item(2, "obrigatoria", 4),
      item(10, "optativa", 5),
      item(11, "optativa", 5),
      item(12, "optativa", 5)
    ];
    const result = buildPlannerData(items, 2, {});
    assert.equal(result.disciplinas.length, 4);
    assert.equal(result.catalog.length, 3);
    const slots = result.disciplinas.filter((d) => isSlotId(d.id));
    assert.equal(slots.length, 2);
    for (const slot of slots) {
      assert.equal(slot.optionalSlot?.chosenId, null);
      assert.deepEqual(slot.preRequisitos, []);
      assert.equal(slot.cargaHoraria, 0);
      assert.equal(slot.creditos, 0);
      assert.equal(slot.tipo, "optativa");
    }
  });

  it("fills a slot with the chosen optativa name and its mandatory prerequisites", () => {
    const items = [
      item(1, "obrigatoria", 1),
      item(2, "obrigatoria", 4),
      { ...item(10, "optativa", 5, [2, 999]), nome: "Computação Gráfica", cargaHoraria: 45, creditos: 3 }
    ];
    const result = buildPlannerData(items, 1, { "-1": 10 });
    const slot = result.disciplinas.find((d) => d.id === -1);
    assert.equal(slot?.nome, "Computação Gráfica");
    assert.equal(slot?.cargaHoraria, 45);
    assert.equal(slot?.creditos, 3);
    assert.equal(slot?.optionalSlot?.chosenId, 10);
    assert.deepEqual(slot?.preRequisitos, [2]);
  });

  it("remaps a prerequisite on an optativa held by another slot", () => {
    const items = [item(1, "obrigatoria", 1), item(10, "optativa", 5), item(11, "optativa", 5, [10])];
    const result = buildPlannerData(items, 2, { "-1": 10, "-2": 11 });
    const slot = result.disciplinas.find((d) => d.id === -2);
    assert.deepEqual(slot?.preRequisitos, [-1]);
  });

  it("remaps mandatory prerequisites on a held optativa", () => {
    const items = [item(1, "obrigatoria", 1, [10]), item(10, "optativa", 5)];
    const result = buildPlannerData(items, 1, { "-1": 10 });
    assert.deepEqual(result.disciplinas.find((d) => d.id === 1)?.preRequisitos, [-1]);
  });

  it("drops a prerequisite on an optativa not held by any slot", () => {
    const items = [
      item(1, "obrigatoria", 1, [10]),
      item(10, "optativa", 5),
      item(11, "optativa", 5, [10])
    ];
    const result = buildPlannerData(items, 1, { "-1": 11 });
    assert.deepEqual(result.disciplinas.find((d) => d.id === -1)?.preRequisitos, []);
    assert.deepEqual(result.disciplinas.find((d) => d.id === 1)?.preRequisitos, []);
  });

  it("shows a slot as empty when its choice is unknown", () => {
    const items = [item(1, "obrigatoria", 1), item(10, "optativa", 5)];
    const result = buildPlannerData(items, 1, { "-1": 999 });
    assert.equal(result.disciplinas.find((d) => d.id === -1)?.optionalSlot?.chosenId, null);
  });

  it("uses a duplicated choice only in the first slot", () => {
    const items = [item(1, "obrigatoria", 3), item(10, "optativa", 5)];
    const result = buildPlannerData(items, 2, { "-1": 10, "-2": 10 });
    const slots = buildSlotPositions(2, 3);
    const first = slots[0];
    const second = slots[1];
    assert.equal(result.disciplinas.find((d) => d.id === first.id)?.optionalSlot?.chosenId, 10);
    assert.equal(result.disciplinas.find((d) => d.id === second.id)?.optionalSlot?.chosenId, null);
  });

  it("simulates slots instead of the catalog", () => {
    const items = [
      item(1, "obrigatoria", 1),
      item(2, "obrigatoria", 2),
      item(10, "optativa", 5),
      item(11, "optativa", 5),
      item(12, "optativa", 5)
    ];
    const planner = buildPlannerData(items, 2, {});
    const plan = buildSimulationPlan(planner.disciplinas, state, 1, 2);
    assert.equal(plan.remainingCount, 4);
  });

  it("reports infeasible plans for mutually dependent slots", () => {
    const items = [
      item(1, "obrigatoria", 1),
      item(10, "optativa", 5, [11]),
      item(11, "optativa", 5, [10])
    ];
    const planner = buildPlannerData(items, 2, { "-1": 10, "-2": 11 });
    const plan = buildSimulationPlan(planner.disciplinas, state, 1, 2);
    assert.equal(plan.feasible, false);
  });
});

describe("buildSlotLabels", () => {
  it("matches the labels of the empty slot cards", () => {
    const { disciplinas } = buildPlannerData([item(1, "obrigatoria", 3), item(10, "optativa", 0)], 3, { "-1": 10 });
    const labels = buildSlotLabels(disciplinas);
    const expected = buildSlotPositions(3, 3);
    for (const slot of expected) assert.equal(labels.get(slot.id), slot.nome);
    assert.equal(labels.size, 3);
  });
});

describe("matchesQuery", () => {
  const item = { nome: "Introdução à COMPUTAÇÃO", codigo: "INF0416" };

  it("matches everything on a blank query", () => {
    assert.equal(matchesQuery(item, "   "), true);
  });

  it("matches the SIGAA code case-insensitively", () => {
    assert.equal(matchesQuery(item, "inf0416"), true);
    assert.equal(matchesQuery(item, "0416"), true);
  });

  it("matches the name ignoring case and accents", () => {
    assert.equal(matchesQuery(item, "computacao"), true);
    assert.equal(matchesQuery(item, "introducao a"), true);
  });

  it("does not match unrelated text or items without code", () => {
    assert.equal(matchesQuery(item, "xyz"), false);
    assert.equal(matchesQuery({ nome: "Cálculo" }, "undefined"), false);
  });
});
