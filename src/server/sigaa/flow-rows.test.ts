import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildFlowItemRows } from "./flow-rows";
import type { SigaaCurriculumItem, SigaaRequirement } from "./types";

function item(code: string, requirements: SigaaRequirement[] = []): SigaaCurriculumItem {
  return {
    code,
    name: `Disciplina ${code}`,
    period: 1,
    hours: 64,
    type: "obrigatoria",
    componentId: "",
    detailAction: "",
    detailFields: {},
    detailFormFields: {},
    requirements
  };
}

function prerequisite(...codes: string[]): SigaaRequirement {
  return { kind: "prerequisite", codes, sourceText: codes.join(" OU ") };
}

describe("buildFlowItemRows", () => {
  it("keeps existing ids and appends new codes after the highest id", () => {
    const rows = buildFlowItemRows(
      [item("INF0001"), item("INF0002"), item("INF0003")],
      [{ id: 7, externalCode: "INF0002" }, { id: 3, externalCode: null }]
    );

    assert.deepEqual(
      rows.map((row) => [row.externalCode, row.id]),
      [["INF0001", 8], ["INF0002", 7], ["INF0003", 9]]
    );
  });

  it("maps only unambiguous single-code prerequisites to graph edges", () => {
    const rows = buildFlowItemRows(
      [
        item("INF0001"),
        item("INF0002"),
        item("INF0003", [prerequisite("INF0001"), prerequisite("INF0002", "INF0009")]),
        item("INF0004", [prerequisite("EXT0001")])
      ],
      []
    );

    assert.deepEqual(rows[2].preRequisitos, [1]);
    assert.deepEqual(rows[3].preRequisitos, []);
  });

  it("maps every code of an all-required expression to graph edges", () => {
    const both = (sourceText: string): SigaaRequirement => ({
      kind: "prerequisite",
      codes: ["INF0001", "INF0002"],
      sourceText
    });
    const rows = buildFlowItemRows(
      [
        item("INF0001"),
        item("INF0002"),
        item("INF0003", [both("( INF0001 E INF0002 )")]),
        item("INF0004", [both("INF0001 E INF0002")]),
        item("INF0005", [both("( INF0001 OU INF0002 )")]),
        item("INF0006", [both("( INF0001 E INF0002 ) OU INF0002")])
      ],
      []
    );

    assert.deepEqual(rows[2].preRequisitos, [1, 2]);
    assert.deepEqual(rows[3].preRequisitos, [1, 2]);
    assert.deepEqual(rows[4].preRequisitos, []);
    assert.deepEqual(rows[5].preRequisitos, []);
  });

  it("derives credits from the workload", () => {
    const [row] = buildFlowItemRows([item("INF0001")], []);
    assert.equal(row.creditos, 4);
    assert.equal(row.cargaHoraria, 64);
  });
});
