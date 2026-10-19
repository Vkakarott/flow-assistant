import { load } from "cheerio";
import type {
  SigaaCourse,
  SigaaCurriculum,
  SigaaCurriculumItem,
  SigaaCurriculumSnapshot,
  SigaaRequirement
} from "./types";

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function getPostbackFields(onclick: string): Record<string, string> {
  const objectMatch = onclick.match(/jsfcljs\([^,]+,\s*(\{.*?\}),\s*['"]{2}\)/);
  if (!objectMatch) return {};

  const fields: Record<string, string> = {};
  const pairPattern = /'([^']+)'\s*:\s*'([^']*)'/g;
  for (const match of objectMatch[1].matchAll(pairPattern)) {
    fields[match[1]] = match[2];
  }
  return fields;
}

export function parseCourses(html: string, institution: string, baseUrl: string): SigaaCourse[] {
  const $ = load(html);
  const courses: SigaaCourse[] = [];
  let unit = "";

  $("tr").each((_, row) => {
    const $row = $(row);
    const rowText = normalizeText($row.text());
    if ($row.find("td[colspan]").length && !$row.find("a[href*='portal.jsf']").length) {
      unit = rowText;
      return;
    }

    const link = $row.find("a[href*='portal.jsf?id=']").first();
    const href = link.attr("href");
    if (!href) return;

    const id = new URL(href, baseUrl).searchParams.get("id");
    const cells = $row.find("td").toArray().map((cell) => normalizeText($(cell).text()));
    if (!id || !cells[0]) return;

    courses.push({
      institution,
      id,
      name: cells[0],
      unit,
      campus: cells[1] ?? "",
      modality: cells[2] ?? "",
      url: new URL(href, `${baseUrl}/public/curso/`).toString()
    });
  });

  return courses;
}

export function parseCurricula(
  html: string,
  institution: string,
  courseId: string,
  courseName: string,
  baseUrl: string
): SigaaCurriculum[] {
  const $ = load(html);
  const results: SigaaCurriculum[] = [];

  $("tr").each((_, row) => {
    const $row = $(row);
    const label = normalizeText($row.text());
    const match = label.match(/Detalhes da Matriz Curricular\s+([^,]+),\s*Criado em\s+(\d{4})/i);
    if (!match) return;

    const onclick = $row.find("a[onclick]").first().attr("onclick") ?? "";
    const fields = getPostbackFields(onclick);
    const id = fields.id;
    const code = match[1].trim();
    if (!id || !code) return;

    results.push({
      institution,
      courseId,
      courseName,
      id,
      code,
      label: `${code} · ${match[2]}`,
      url: new URL(`/sigaa/link/public/curso/curriculo/${encodeURIComponent(id)}`, baseUrl).toString()
    });
  });

  return results;
}

export function parseCurriculum(
  html: string,
  curriculum: SigaaCurriculum,
  baseUrl: string
): SigaaCurriculumSnapshot {
  const $ = load(html);
  const warningSet = new Set<string>();
  const items: SigaaCurriculumItem[] = [];

  let effectiveTerm: string | null = null;
  let minimumHours: number | null = null;
  let minimumPeriods: number | null = null;
  let expectedPeriods: number | null = null;
  let maximumPeriods: number | null = null;
  $("tr").each((_, row) => {
    const label = normalizeText($(row).find("th, td").first().text()).toLocaleLowerCase("pt-BR");
    const value = normalizeText($(row).find("td").last().text());
    if (label.startsWith("período letivo de entrada em vigor")) effectiveTerm = value;
    if (label.startsWith("carga horária:")) {
      const hoursMatch = normalizeText($(row).text()).match(/TotalMínima\s+(\d+)/i);
      if (hoursMatch) minimumHours = Number(hoursMatch[1]);
    }
    if (label.startsWith("prazos em períodos letivo:")) {
      const values = $(row)
        .find("td")
        .toArray()
        .map((cell) => normalizeText($(cell).text()));
      const valueFor = (key: string) => {
        const index = values.findIndex((value) => value.toLocaleLowerCase("pt-BR") === key);
        return index >= 0 ? Number.parseInt(values[index + 1] ?? "", 10) : Number.NaN;
      };
      const minimum = valueFor("mínimo");
      const expected = valueFor("médio");
      const maximum = valueFor("máximo");
      minimumPeriods = Number.isFinite(minimum) ? minimum : null;
      expectedPeriods = Number.isFinite(expected) ? expected : null;
      maximumPeriods = Number.isFinite(maximum) ? maximum : null;
    }
  });

  let period = 0;
  $("tr").each((_, row) => {
    const $row = $(row);
    if ($row.hasClass("tituloRelatorio")) {
      const match = normalizeText($row.text()).match(/^(\d+)\s*[º°]/);
      if (match) period = Number(match[1]);
      return;
    }
    if (!$row.hasClass("componentes")) return;

    const itemText = normalizeText($row.find("td").first().text());
    const match = itemText.match(/^([A-Z\d]+)\s*-\s*(.*?)\s*-\s*(\d+)\s*h\.?$/i);
    if (!match || period < 1) {
      warningSet.add("Uma disciplina não pôde ser interpretada a partir da matriz.");
      return;
    }

    const link = $row.find("a[title*='Detalhes do Componente']").first();
    const detailFields = getPostbackFields(link.attr("onclick") ?? "");
    const form = $("form#formulario");
    const action = form.attr("action");
    if (!detailFields.id || !action || !Object.keys(detailFields).length) {
      warningSet.add(`${match[1]} está sem link público para os detalhes do componente.`);
      return;
    }

    const typeText = normalizeText($row.find("td").eq(1).text()).toLocaleLowerCase("pt-BR");
    const type = typeText.includes("optativa") ? "optativa" : "obrigatoria";
    const current = items.find((item) => item.code === match[1]);
    if (current) {
      warningSet.add(`Código duplicado na matriz: ${match[1]}.`);
      return;
    }

    items.push({
      code: match[1],
      name: match[2].trim(),
      period,
      hours: Number(match[3]),
      type,
      componentId: detailFields.id,
      detailAction: new URL(action, baseUrl).toString(),
      detailFields,
      detailFormFields: Object.fromEntries(
        form
          .find("input[type='hidden'][name]")
          .toArray()
          .map((input) => [$(input).attr("name") ?? "", $(input).attr("value") ?? ""])
          .filter(([name]) => name)
      ),
      requirements: []
    });
  });

  if (!items.length) warningSet.add("Nenhuma disciplina foi encontrada na matriz selecionada.");

  return {
    curriculum,
    effectiveTerm,
    minimumHours,
    minimumPeriods,
    expectedPeriods,
    maximumPeriods,
    items,
    warnings: Array.from(warningSet)
  };
}

export function parseComponentCode(html: string): string | null {
  const $ = load(html);
  const label = $("th").filter((_, node) =>
    normalizeText($(node).text()).toLocaleLowerCase("pt-BR") === "código:"
  ).first();
  const code = normalizeText(label.next("td").text()).toUpperCase();
  return code || null;
}

export function parseComponentRequirements(
  html: string,
  curriculumCode: string
): SigaaRequirement[] {
  const $ = load(html);
  const wantedCode = curriculumCode.toLocaleUpperCase("pt-BR");
  const requirements: SigaaRequirement[] = [];
  const readCodes = (cell: ReturnType<typeof $>) =>
    Array.from(
      new Set(
        cell
          .find("acronym[title]")
          .toArray()
          .map((node) => {
            const title = normalizeText($(node).attr("title") ?? "");
            return title.match(/^([A-Z\d]+)\s*-/i)?.[1]?.toUpperCase() ?? "";
          })
          .filter(Boolean)
      )
    );

  $("tr").each((_, row) => {
    const label = normalizeText($(row).find("th").first().text()).toLocaleLowerCase("pt-BR");
    const cell = $(row).find("td").first();
    let kind: SigaaRequirement["kind"] | null = null;
    if (label.startsWith("pré-requisitos:")) kind = "prerequisite";
    if (label.startsWith("co-requisitos:")) kind = "corequisite";
    if (label.startsWith("equivalências:")) kind = "equivalence";
    if (!kind) return;
    const codes = readCodes(cell);
    if (codes.length) requirements.push({ kind, codes, sourceText: normalizeText(cell.text()) });
  });

  const table = $("table").filter((_, node) =>
    normalizeText($(node).find("caption").first().text())
      .toLocaleLowerCase("pt-BR")
      .includes("expressões específicas de currículo")
  ).first();

  table.find("tbody tr").each((_, row) => {
    const cells = $(row).find("td").toArray();
    if (cells.length < 3) return;
    const curriculumText = normalizeText($(cells[0]).text()).toLocaleUpperCase("pt-BR");
    if (!curriculumText.includes(wantedCode)) return;

    for (const [kind, cell] of [
      ["corequisite", cells[1]],
      ["prerequisite", cells[2]]
    ] as const) {
      const codes = readCodes($(cell));
      if (codes.length) {
        requirements.push({
          kind,
          codes,
          sourceText: normalizeText($(cell).text())
        });
      }
    }
  });

  const equivalenceTable = $("table").filter((_, node) =>
    normalizeText($(node).find("caption").first().text())
      .toLocaleLowerCase("pt-BR")
      .includes("equivalência(s) específica(s)")
  ).first();
  equivalenceTable.find("tbody tr").each((_, row) => {
    const cells = $(row).find("td").toArray();
    if (cells.length < 2) return;
    const curriculumText = normalizeText($(cells[1]).text()).toLocaleUpperCase("pt-BR");
    if (!curriculumText.includes(wantedCode)) return;
    const codes = readCodes($(cells[0]));
    if (codes.length) {
      requirements.push({
        kind: "equivalence",
        codes,
        sourceText: normalizeText($(cells[0]).text())
      });
    }
  });

  return requirements.filter((requirement, index, all) =>
    all.findIndex((candidate) =>
      candidate.kind === requirement.kind &&
      candidate.codes.join("|") === requirement.codes.join("|") &&
      candidate.sourceText === requirement.sourceText
    ) === index
  );
}
