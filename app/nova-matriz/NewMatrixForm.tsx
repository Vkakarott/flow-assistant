"use client";

import { useEffect, useState } from "react";

interface SigaaCourse {
  id: string;
  name: string;
  unit: string;
  campus: string;
  modality: string;
}

interface SigaaCurriculum {
  id: string;
  code: string;
  label: string;
}

interface PreviewItem {
  code: string;
  name: string;
  period: number;
  hours: number;
  type: "obrigatoria" | "optativa";
  requirements: Array<{
    kind: "prerequisite" | "corequisite" | "equivalence";
    codes: string[];
    sourceText: string;
  }>;
}

interface CurriculumPreview {
  curriculum: { code: string; courseName: string };
  effectiveTerm: string | null;
  minimumHours: number | null;
  items: PreviewItem[];
  warnings: string[];
}

function parseSlotsInput(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return parsed >= 0 && parsed <= 20 ? parsed : null;
}

export function NewMatrixForm() {
  const [courses, setCourses] = useState<SigaaCourse[]>([]);
  const [curricula, setCurricula] = useState<SigaaCurriculum[]>([]);
  const [courseId, setCourseId] = useState("");
  const [curriculumId, setCurriculumId] = useState("");
  const [preview, setPreview] = useState<CurriculumPreview | null>(null);
  const [pppUrl, setPppUrl] = useState("");
  const [optionalSlotsInput, setOptionalSlotsInput] = useState("");
  const [isLoadingCourses, setIsLoadingCourses] = useState(true);
  const [isLoadingCurricula, setIsLoadingCurricula] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadCourses() {
      try {
        const response = await fetch("/api/sigaa-import?resource=courses", { cache: "no-store" });
        const data = (await response.json()) as { courses?: SigaaCourse[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Não foi possível carregar os cursos.");
        if (!cancelled) setCourses(data.courses ?? []);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Falha ao consultar o SIGAA.");
      } finally {
        if (!cancelled) setIsLoadingCourses(false);
      }
    }
    void loadCourses();
    return () => { cancelled = true; };
  }, []);

  async function selectCourse(nextCourseId: string) {
    setCourseId(nextCourseId);
    setCurricula([]);
    setCurriculumId("");
    setPreview(null);
    setOptionalSlotsInput("");
    setMessage(null);
    setError(null);
    if (!nextCourseId) return;

    setIsLoadingCurricula(true);
    try {
      const response = await fetch(
        `/api/sigaa-import?resource=curricula&courseId=${encodeURIComponent(nextCourseId)}`,
        { cache: "no-store" }
      );
      const data = (await response.json()) as { curricula?: SigaaCurriculum[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Não foi possível carregar as matrizes.");
      setCurricula(data.curricula ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao consultar as matrizes.");
    } finally {
      setIsLoadingCurricula(false);
    }
  }

  async function selectCurriculum(nextCurriculumId: string) {
    setCurriculumId(nextCurriculumId);
    setPreview(null);
    setOptionalSlotsInput("");
    setMessage(null);
    setError(null);
    if (!nextCurriculumId || !courseId) return;

    setIsLoadingPreview(true);
    try {
      const query = new URLSearchParams({
        resource: "preview",
        courseId,
        curriculumId: nextCurriculumId
      });
      const response = await fetch(`/api/sigaa-import?${query}`, { cache: "no-store" });
      const data = (await response.json()) as {
        snapshot?: CurriculumPreview;
        savedOptionalSlots?: number | null;
        pppUrl?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Não foi possível preparar a prévia.");
      setPreview(data.snapshot ?? null);
      setPppUrl(data.pppUrl ?? "");
      setOptionalSlotsInput(data.savedOptionalSlots != null ? String(data.savedOptionalSlots) : "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao preparar a prévia.");
    } finally {
      setIsLoadingPreview(false);
    }
  }

  async function importCurriculum() {
    setError(null);
    setMessage(null);
    setIsImporting(true);
    try {
      const response = await fetch("/api/sigaa-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ institution: "ufg", courseId, curriculumId, optionalSlots })
      });
      const data = (await response.json()) as {
        ok?: boolean;
        displayName?: string;
        flowCode?: string;
        inserted?: number;
        warnings?: string[];
        error?: string;
      };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "Falha ao importar a matriz.");
      const warningMessage = data.warnings?.length ? ` ${data.warnings.length} aviso(s) para revisar na prévia.` : "";
      setMessage(`${data.displayName} importada (${data.inserted} disciplinas).${warningMessage}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Erro de rede durante a importação.");
    } finally {
      setIsImporting(false);
    }
  }

  const optionalSlots = parseSlotsInput(optionalSlotsInput);
  const inputClass = "theme-input w-full rounded-md px-3 py-2 text-sm text-slate-100 outline-none focus:border-white/30 disabled:opacity-60";
  const selectedCourse = courses.find((course) => course.id === courseId);
  const hasIncompleteCollection = preview?.warnings.some((warning) =>
    warning.includes("não pôde ser interpretada") ||
    warning.includes("está sem link público") ||
    warning.includes("não foi possível ler os requisitos públicos")
  ) ?? false;

  return (
    <section className="theme-panel mx-auto w-full max-w-4xl space-y-5 rounded-xl p-5">
      <div>
        <h1 className="text-lg font-semibold text-slate-100">Importar matriz do SIGAA</h1>
        <p className="mt-1 text-sm text-slate-400/90">
          Escolha o curso e a versão da matriz. A prévia consulta também os requisitos públicos das disciplinas.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="institution" className="text-sm text-slate-300">Instituição</label>
          <select id="institution" className={inputClass} value="ufg" disabled>
            <option value="ufg">Universidade Federal de Goiás (UFG)</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="course" className="text-sm text-slate-300">Curso</label>
          <select
            id="course"
            className={inputClass}
            value={courseId}
            onChange={(event) => void selectCourse(event.target.value)}
            disabled={isLoadingCourses || courses.length === 0}
          >
            <option value="">{isLoadingCourses ? "Carregando cursos..." : "Selecione um curso"}</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name} · {course.campus}{course.unit ? ` · ${course.unit}` : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectedCourse && (
        <div className="space-y-1">
          <label htmlFor="curriculum" className="text-sm text-slate-300">Matriz curricular</label>
          <select
            id="curriculum"
            className={inputClass}
            value={curriculumId}
            onChange={(event) => void selectCurriculum(event.target.value)}
            disabled={isLoadingCurricula || curricula.length === 0}
          >
            <option value="">{isLoadingCurricula ? "Carregando matrizes..." : "Selecione uma matriz"}</option>
            {curricula.map((curriculum) => (
              <option key={curriculum.id} value={curriculum.id}>{curriculum.label}</option>
            ))}
          </select>
        </div>
      )}

      {isLoadingPreview && (
        <p className="text-sm text-slate-400">Lendo a matriz e verificando os requisitos no SIGAA. Isso pode levar alguns instantes...</p>
      )}

      {preview && (
        <div className="space-y-4 rounded-lg border border-white/10 bg-black/25 p-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Prévia da importação</h2>
            <p className="mt-1 text-xs text-slate-400">
              {preview.curriculum.courseName} · {preview.curriculum.code}
              {preview.effectiveTerm ? ` · Vigência ${preview.effectiveTerm}` : ""}
              {preview.minimumHours ? ` · ${preview.minimumHours}h mínimas` : ""}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 text-xs text-slate-300">
            <span className="rounded border border-white/10 px-2 py-1">{preview.items.length} disciplinas</span>
            <span className="rounded border border-white/10 px-2 py-1">{new Set(preview.items.map((item) => item.period)).size} períodos</span>
            <span className="rounded border border-white/10 px-2 py-1">{preview.items.filter((item) => item.type === "obrigatoria").length} obrigatórias</span>
            <span className="rounded border border-white/10 px-2 py-1">{preview.items.filter((item) => item.type === "optativa").length} optativas</span>
          </div>

          <div className="max-h-72 overflow-auto rounded border border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-zinc-900 text-slate-400">
                <tr><th className="px-3 py-2">Período</th><th className="px-3 py-2">Componente</th><th className="px-3 py-2">CH</th><th className="px-3 py-2">Requisitos encontrados</th></tr>
              </thead>
              <tbody>
                {preview.items.map((item) => (
                  <tr key={item.code} className="border-t border-white/5 text-slate-300">
                    <td className="px-3 py-2">{item.period}º</td>
                    <td className="px-3 py-2"><span className="font-mono text-slate-400">{item.code}</span> {item.name}</td>
                    <td className="px-3 py-2">{item.hours}h</td>
                    <td className="px-3 py-2">
                      {item.requirements.length
                        ? item.requirements.map((requirement) => {
                          const label = requirement.kind === "prerequisite"
                            ? "Pré"
                            : requirement.kind === "corequisite" ? "Co" : "Equiv.";
                          return `${label}: ${requirement.codes.join(" / ")}`;
                        }).join("; ")
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {preview.warnings.length > 0 && (
            <div className="space-y-1 rounded-md border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-100/90">
              <div className="font-medium">Avisos para revisar</div>
              <ul className="list-inside list-disc space-y-1">
                {preview.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}
              </ul>
            </div>
          )}

          {hasIncompleteCollection && (
            <p className="text-sm text-rose-200">
              A prévia está incompleta. Atualize a seleção e tente novamente antes de importar.
            </p>
          )}

          <div className="space-y-1">
            <label htmlFor="optional-slots" className="text-sm text-slate-300">Quantas optativas o curso exige?</label>
            <input
              id="optional-slots"
              type="number"
              min={0}
              max={20}
              step={1}
              required
              className={`${inputClass} sm:w-40`}
              value={optionalSlotsInput}
              onChange={(event) => setOptionalSlotsInput(event.target.value)}
            />
            <p className="text-xs text-slate-400">
              O SIGAA não informa esse número. Consulte o PPC do curso.{" "}
              {pppUrl && (
                <a href={pppUrl} target="_blank" rel="noreferrer" className="underline hover:text-slate-200">
                  Projeto Pedagógico no SIGAA (pode estar desatualizado)
                </a>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void importCurriculum()}
            disabled={isImporting || optionalSlots === null || preview.items.length === 0 || hasIncompleteCollection}
            className="rounded-md border border-white/10 bg-white/5 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-white/10 disabled:opacity-60"
          >
            {isImporting ? "Importando matriz..." : "Importar esta matriz"}
          </button>
        </div>
      )}

      {message && <p className="text-sm text-emerald-300">{message}</p>}
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </section>
  );
}
