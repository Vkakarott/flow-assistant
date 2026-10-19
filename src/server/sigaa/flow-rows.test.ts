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

  it("derives credits from the workload", () => {
    const [row] = buildFlowItemRows([item("INF0001")], []);
    assert.equal(row.creditos, 4);
    assert.equal(row.cargaHoraria, 64);
  });
});
