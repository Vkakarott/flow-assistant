import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  parseComponentCode,
  parseComponentRequirements,
  parseCourses,
  parseCurricula,
  parseCurriculum
} from "./parser";

const fixture = (name: string) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("SIGAA HTML parser", () => {
  it("discovers a course and its official id from the public course list", async () => {
    const html = await fixture("courses.html");
    const courses = parseCourses(html, "ufg", "https://sigaa.sistemas.ufg.br/sigaa");

    assert.equal(courses.length, 1);
    assert.equal(courses[0].id, "69673254");
    assert.equal(courses[0].name, "CIÊNCIA DA COMPUTAÇÃO");
    assert.equal(courses[0].unit, "INF - INSTITUTO DE INFORMÁTICA");
  });

  it("finds the curriculum id, code, and creation year", async () => {
    const html = await fixture("curricula.html");
    const curricula = parseCurricula(
      html,
      "ufg",
      "69673254",
      "CIÊNCIA DA COMPUTAÇÃO",
      "https://sigaa.sistemas.ufg.br"
    );

    assert.equal(curricula.length, 1);
    assert.equal(curricula[0].id, "118188393");
    assert.equal(curricula[0].code, "CICOMP-BI-4");
    assert.match(curricula[0].url, /\/sigaa\/link\/public\/curso\/curriculo\/118188393$/);
  });

  it("extracts period, workload, type, and component postback ids", async () => {
    const html = await fixture("curriculum.html");
    const curriculum = {
      institution: "ufg",
      courseId: "69673254",
      courseName: "CIÊNCIA DA COMPUTAÇÃO",
      id: "118188393",
      code: "CICOMP-BI-4",
      label: "CICOMP-BI-4 · 2024",
      url: "https://sigaa.sistemas.ufg.br/sigaa/link/public/curso/curriculo/118188393"
    };
    const snapshot = parseCurriculum(html, curriculum, "https://sigaa.sistemas.ufg.br");

    assert.deepEqual(
      snapshot.items.map(({ code, period, hours, type, componentId }) => ({ code, period, hours, type, componentId })),
      [
        { code: "INF0446", period: 1, hours: 128, type: "obrigatoria", componentId: "241756" },
        { code: "INF0447", period: 2, hours: 64, type: "obrigatoria", componentId: "241778" }
      ]
    );
    assert.equal(snapshot.items[0].detailFormFields["javax.faces.ViewState"], "j_id1");
  });

  it("keeps curriculum-specific prerequisite expressions", async () => {
    const html = await fixture("component-detail.html");
    const requirements = parseComponentRequirements(html, "CICOMP-BI-4");

    assert.deepEqual(requirements, [
      { kind: "corequisite", codes: ["INF0445"], sourceText: "INF0445" },
      { kind: "equivalence", codes: ["INF0440"], sourceText: "INF0440" },
      { kind: "prerequisite", codes: ["INF0446"], sourceText: "INF0446" },
      { kind: "equivalence", codes: ["INF0439"], sourceText: "INF0439" }
    ]);
  });

  it("identifies which component a detail page describes", async () => {
    const html = await fixture("component-detail.html");

    assert.equal(parseComponentCode(html), "INF0447");
    assert.equal(parseComponentCode("<table><tr><th>Nome:</th><td>X</td></tr></table>"), null);
  });
});
