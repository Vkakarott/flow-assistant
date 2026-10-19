import { isSlotId } from "./optional-slots";

export interface Ingresso {
    ano: number;
    semestre: 1 | 2;
}

export interface AcademicState {
    ingresso: Ingresso;
    periodoOffset: number;
    concluidas: number[];
    cursando: number[];
    optativas: Record<string, number>;
}

export const initialAcademicState: AcademicState = {
    ingresso: { ano: 2023, semestre: 2 },
    periodoOffset: 0,
    concluidas: [],
    cursando: [],
    optativas: {}
};

export type AcademicAction =
    | { type: "SET_PERIODO_OFFSET"; value: number }
    | { type: "MARK_CURSANDO"; id: number }
    | { type: "MARK_CONCLUIDA"; id: number }
    | { type: "MARK_PENDENTE"; id: number }
    | { type: "CHOOSE_OPTATIVA"; slotId: number; itemId: number }
    | { type: "CLEAR_OPTATIVA"; slotId: number }
    | { type: "HYDRATE"; state: AcademicState };

function unique(values: number[]): number[] {
    return [...new Set(values)];
}

function without(values: number[], id: number): number[] {
    return values.filter(value => value !== id);
}

function withoutChoice(
    optativas: Record<string, number>,
    slotId: number
): Record<string, number> {
    const rest = { ...optativas };
    delete rest[String(slotId)];
    return rest;
}

export function sanitizeAcademicState(state: AcademicState): AcademicState {
    const optativas = state.optativas ?? {};
    const hasProgress = (id: number): boolean =>
        !isSlotId(id) || String(id) in optativas;
    const concluidas = unique(state.concluidas.filter(hasProgress));

    return {
        ...state,
        optativas,
        concluidas,
        cursando: unique(
            state.cursando.filter(id => hasProgress(id) && !concluidas.includes(id))
        )
    };
}

export function academicReducer(
    state: AcademicState,
    action: AcademicAction
): AcademicState {
    switch (action.type) {
        case "SET_PERIODO_OFFSET":
            return {
                ...state,
                periodoOffset: action.value
            };

        case "MARK_CURSANDO":
            return {
                ...state,
                concluidas: without(state.concluidas, action.id),
                cursando: unique([...state.cursando, action.id])
            };

        case "MARK_CONCLUIDA":
            return {
                ...state,
                cursando: without(state.cursando, action.id),
                concluidas: unique([...state.concluidas, action.id])
            };

        case "MARK_PENDENTE":
            return {
                ...state,
                cursando: without(state.cursando, action.id),
                concluidas: without(state.concluidas, action.id)
            };

        case "CHOOSE_OPTATIVA":
            return {
                ...state,
                optativas: { ...state.optativas, [String(action.slotId)]: action.itemId }
            };

        case "CLEAR_OPTATIVA":
            return {
                ...state,
                optativas: withoutChoice(state.optativas, action.slotId),
                cursando: without(state.cursando, action.slotId),
                concluidas: without(state.concluidas, action.slotId)
            };

        case "HYDRATE":
            return sanitizeAcademicState(action.state);

        default:
            return state;
    }
}
