import type { AcademicState, Ingresso } from "./state";
import type { Disciplina } from "./types";

export interface SimulatedSemester {
    periodo: number;
    label: string;
    disciplinas: Disciplina[];
}

export interface SimulationPlan {
    semesters: SimulatedSemester[];
    remainingCount: number;
    inFlightCount: number;
    completionPeriodo: number;
    completionLabel: string;
    feasible: boolean;
}

function compareDisciplina(a: Disciplina, b: Disciplina): number {
    if (a.periodoIdeal !== b.periodoIdeal) {
        return a.periodoIdeal - b.periodoIdeal;
    }

    if (a.preRequisitos.length !== b.preRequisitos.length) {
        return a.preRequisitos.length - b.preRequisitos.length;
    }

    return a.id - b.id;
}

export function getAcademicTerm(ingresso: Ingresso, periodo: number) {
    const zeroBased = Math.max(periodo - 1, 0);
    const semesterOffset = (ingresso.semestre - 1) + zeroBased;

    return {
        ano: ingresso.ano + Math.floor(semesterOffset / 2),
        semestre: (semesterOffset % 2 === 0 ? 1 : 2) as 1 | 2
    };
}

export function formatAcademicTerm(ingresso: Ingresso, periodo: number): string {
    const term = getAcademicTerm(ingresso, periodo);
    return `${term.ano}.${term.semestre}`;
}

export function calculateRequiredLoad(remainingCount: number, targetSemesters: number): number {
    if (remainingCount <= 0) {
        return 0;
    }

    return Math.max(1, Math.ceil(remainingCount / Math.max(targetSemesters, 1)));
}

export function buildSimulationPlan(
    disciplinas: Disciplina[],
    state: Pick<AcademicState, "concluidas" | "cursando" | "ingresso">,
    currentPeriodo: number,
    coursesPerSemester: number
): SimulationPlan {
    const safeLoad = Math.max(1, Math.floor(coursesPerSemester));
    const concludedIds = new Set(state.concluidas);
    const inFlightIds = new Set(state.cursando.filter((id) => !concludedIds.has(id)));
    const simulatedConcluded = new Set([...concludedIds, ...inFlightIds]);
    const pending = disciplinas
        .filter((disciplina) => !simulatedConcluded.has(disciplina.id))
        .sort(compareDisciplina);

    if (pending.length === 0) {
        return {
            semesters: [],
            remainingCount: 0,
            inFlightCount: inFlightIds.size,
            completionPeriodo: currentPeriodo,
            completionLabel: formatAcademicTerm(state.ingresso, currentPeriodo),
            feasible: true
        };
    }

    const pendingMap = new Map(pending.map((disciplina) => [disciplina.id, disciplina]));
    const semesters: SimulatedSemester[] = [];
    let semesterOffset = 1;

    while (pendingMap.size > 0) {
        const available = Array.from(pendingMap.values())
            .filter((disciplina) =>
                disciplina.preRequisitos.every((prereqId) => simulatedConcluded.has(prereqId))
            )
            .sort(compareDisciplina);

        if (available.length === 0) {
            return {
                semesters,
                remainingCount: pending.length,
                inFlightCount: inFlightIds.size,
                completionPeriodo: currentPeriodo + semesterOffset - 1,
                completionLabel: formatAcademicTerm(state.ingresso, currentPeriodo + semesterOffset - 1),
                feasible: false
            };
        }

        const selected = available.slice(0, safeLoad);
        const periodo = currentPeriodo + semesterOffset;

        semesters.push({
            periodo,
            label: formatAcademicTerm(state.ingresso, periodo),
            disciplinas: selected
        });

        selected.forEach((disciplina) => {
            simulatedConcluded.add(disciplina.id);
            pendingMap.delete(disciplina.id);
        });

        semesterOffset += 1;
    }

    const completionPeriodo = currentPeriodo + semesters.length;

    return {
        semesters,
        remainingCount: pending.length,
        inFlightCount: inFlightIds.size,
        completionPeriodo,
        completionLabel: formatAcademicTerm(state.ingresso, completionPeriodo),
        feasible: true
    };
}
