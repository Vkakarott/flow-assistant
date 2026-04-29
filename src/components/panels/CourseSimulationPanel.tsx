import { useEffect, useMemo, useState } from "react";

import type { AcademicState } from "../../core/state";
import type { Disciplina } from "../../core/types";
import {
    buildSimulationPlan,
    calculateRequiredLoad,
    formatAcademicTerm
} from "../../core/simulation";

interface CourseSimulationPanelProps {
    disciplinas: Disciplina[];
    state: AcademicState;
    periodoAtual: number;
}

function getDefaultTargetSemesters(remainingCount: number): number {
    if (remainingCount <= 0) {
        return 1;
    }

    return Math.max(1, Math.ceil(remainingCount / 5));
}

function getDefaultLoad(remainingCount: number): number {
    if (remainingCount <= 0) {
        return 1;
    }

    return Math.min(8, Math.max(1, Math.ceil(remainingCount / 6)));
}

function pluralize(count: number, singular: string, plural: string): string {
    return count === 1 ? singular : plural;
}

export function CourseSimulationPanel({
    disciplinas,
    state,
    periodoAtual
}: CourseSimulationPanelProps) {
    const concludedIds = useMemo(() => new Set(state.concluidas), [state.concluidas]);
    const inFlightIds = useMemo(
        () => state.cursando.filter((id) => !concludedIds.has(id)),
        [concludedIds, state.cursando]
    );
    const remainingDisciplinas = useMemo(
        () =>
            disciplinas.filter(
                (disciplina) =>
                    !concludedIds.has(disciplina.id) && !inFlightIds.includes(disciplina.id)
            ),
        [concludedIds, disciplinas, inFlightIds]
    );
    const remainingCount = remainingDisciplinas.length;

    const [targetSemesters, setTargetSemesters] = useState(getDefaultTargetSemesters(remainingCount));
    const [coursesPerSemester, setCoursesPerSemester] = useState(getDefaultLoad(remainingCount));

    useEffect(() => {
        setTargetSemesters(getDefaultTargetSemesters(remainingCount));
        setCoursesPerSemester(getDefaultLoad(remainingCount));
    }, [remainingCount]);

    const simulationPlan = useMemo(
        () => buildSimulationPlan(disciplinas, state, periodoAtual, coursesPerSemester),
        [coursesPerSemester, disciplinas, periodoAtual, state]
    );
    const minimumPlan = useMemo(
        () => buildSimulationPlan(disciplinas, state, periodoAtual, Math.max(remainingCount, 1)),
        [disciplinas, periodoAtual, remainingCount, state]
    );

    const requiredLoad = calculateRequiredLoad(remainingCount, targetSemesters);
    const targetPlan = useMemo(
        () => buildSimulationPlan(disciplinas, state, periodoAtual, Math.max(requiredLoad, 1)),
        [disciplinas, periodoAtual, requiredLoad, state]
    );

    const currentTermLabel = formatAcademicTerm(state.ingresso, periodoAtual);
    const canHitTarget =
        remainingCount === 0 ||
        (targetPlan.feasible && targetPlan.semesters.length <= targetSemesters);

    return (
        <div className="rounded-lg border border-white/10 bg-black/35 p-3">
            <div className="space-y-3">
                <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Simulação v2
                    </div>
                    <div className="mt-1 text-xs text-slate-300">
                        Projeção sem grade horária, considerando pré-requisitos e a ordem ideal atual.
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                    <div className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-slate-200">
                        Pendentes após o semestre atual: {remainingCount}
                    </div>
                    <div className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-slate-200">
                        Cursando agora: {inFlightIds.length}
                    </div>
                    <div className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-slate-200">
                        Prazo mínimo teórico: {minimumPlan.semesters.length} {pluralize(minimumPlan.semesters.length, "semestre", "semestres")}
                    </div>
                    <div className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-slate-200">
                        Semestre base: {currentTermLabel}
                    </div>
                </div>

                <div className="space-y-2 rounded-md border border-white/10 bg-white/5 p-3">
                    <div className="text-xs font-medium text-slate-100">
                        Se eu cursar X matérias por semestre
                    </div>
                    <label className="block text-[11px] uppercase tracking-wide text-slate-400">
                        Matérias por semestre
                    </label>
                    <input
                        type="number"
                        min={1}
                        max={12}
                        value={coursesPerSemester}
                        onChange={(event) => setCoursesPerSemester(Math.max(1, Number(event.target.value) || 1))}
                        className="w-full rounded-md border border-white/10 bg-black/60 px-2.5 py-2 text-sm text-slate-100 outline-none focus:border-white/30"
                    />
                    <div className="text-xs text-slate-300">
                        {simulationPlan.feasible ? (
                            <>Estimativa de conclusão: <span className="font-semibold text-slate-100">{simulationPlan.completionLabel}</span></>
                        ) : (
                            "Não foi possível montar uma projeção com os dados atuais."
                        )}
                    </div>
                    {simulationPlan.inFlightCount > 0 && (
                        <div className="text-[11px] text-slate-400">
                            A projeção assume que as matérias em andamento fecham até o fim de {currentTermLabel}.
                        </div>
                    )}
                </div>

                <div className="space-y-2 rounded-md border border-white/10 bg-white/5 p-3">
                    <div className="text-xs font-medium text-slate-100">
                        Se eu quiser terminar em X semestres
                    </div>
                    <label className="block text-[11px] uppercase tracking-wide text-slate-400">
                        Semestres restantes
                    </label>
                    <input
                        type="number"
                        min={1}
                        max={16}
                        value={targetSemesters}
                        onChange={(event) => setTargetSemesters(Math.max(1, Number(event.target.value) || 1))}
                        className="w-full rounded-md border border-white/10 bg-black/60 px-2.5 py-2 text-sm text-slate-100 outline-none focus:border-white/30"
                    />
                    <div className="text-xs text-slate-300">
                        Você precisa mirar em pelo menos <span className="font-semibold text-slate-100">{requiredLoad}</span> {pluralize(requiredLoad, "matéria", "matérias")} por semestre.
                    </div>
                    <div className="text-[11px] text-slate-400">
                        {canHitTarget
                            ? `Com esse ritmo, a conclusão pode acontecer até ${targetPlan.completionLabel}.`
                            : `Mesmo com ${requiredLoad} por semestre, os pré-requisitos empurram a conclusão para ${targetPlan.completionLabel}.`}
                    </div>
                </div>

                {simulationPlan.feasible && simulationPlan.semesters.length > 0 && (
                    <div className="space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            Plano sugerido
                        </div>
                        <div className="max-h-64 space-y-2 overflow-auto pr-1">
                            {simulationPlan.semesters.map((semester) => (
                                <div
                                    key={semester.periodo}
                                    className="rounded-md border border-white/10 bg-white/5 p-2"
                                >
                                    <div className="text-xs font-medium text-slate-100">
                                        {semester.label} · {semester.disciplinas.length} {pluralize(semester.disciplinas.length, "matéria", "matérias")}
                                    </div>
                                    <div className="mt-1 text-xs text-slate-300">
                                        {semester.disciplinas.map((disciplina) => disciplina.nome).join(", ")}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
