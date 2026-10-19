"use client";

import { useEffect, useMemo, useState } from "react";

import { calcularStatus } from "../../core/status";
import type { AcademicAction, AcademicState } from "../../core/state";
import type { Disciplina } from "../../core/types";

interface OptionalSlotDialogProps {
    slot: Disciplina;
    label: string;
    catalog: Disciplina[];
    takenIds: Set<number>;
    state: AcademicState;
    dispatch: React.Dispatch<AcademicAction>;
    onClose: () => void;
}

const actionButtonClass =
    "rounded-md border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";

function matchesQuery(item: Disciplina, query: string): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return item.nome.toLowerCase().includes(needle) || String(item.id).includes(needle);
}

function findMissingPrerequisites(
    chosen: Disciplina | undefined,
    catalog: Disciplina[],
    placedIds: Set<number>
): Disciplina[] {
    if (!chosen) return [];
    return chosen.preRequisitos
        .filter((id) => !placedIds.has(id))
        .map((id) => catalog.find((item) => item.id === id))
        .filter((item): item is Disciplina => item !== undefined);
}

function useEscapeKey(onClose: () => void): void {
    useEffect(() => {
        const handler = (event: KeyboardEvent): void => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [onClose]);
}

export function OptionalSlotDialog({
    slot,
    label,
    catalog,
    takenIds,
    state,
    dispatch,
    onClose
}: OptionalSlotDialogProps) {
    const [query, setQuery] = useState("");
    useEscapeKey(onClose);

    const chosenId = slot.optionalSlot?.chosenId ?? null;
    const status = calcularStatus(slot, state);
    const options = useMemo(
        () => catalog.filter((item) => !takenIds.has(item.id) && matchesQuery(item, query)),
        [catalog, takenIds, query]
    );
    const placedIds = new Set(takenIds);
    if (chosenId !== null) placedIds.add(chosenId);
    const missing = findMissingPrerequisites(catalog.find((item) => item.id === chosenId), catalog, placedIds);

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-label={label}
                className="w-full max-w-md space-y-3 rounded-xl border border-white/10 bg-[#0f0f11] p-4"
                onClick={(event) => event.stopPropagation()}
            >
                <h2 className="text-sm font-semibold text-slate-100">{label}</h2>
                <input
                    type="search"
                    autoFocus
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Buscar por nome ou código"
                    className="w-full rounded-md border border-white/10 bg-black/60 px-2.5 py-2 text-sm text-slate-100 outline-none focus:border-white/30"
                />
                <ul className="max-h-56 space-y-1 overflow-auto pr-1 text-xs">
                    {options.length === 0 && <li className="text-slate-400">Nenhuma optativa encontrada.</li>}
                    {options.map((item) => (
                        <li key={item.id}>
                            <button
                                type="button"
                                onClick={() => dispatch({ type: "CHOOSE_OPTATIVA", slotId: slot.id, itemId: item.id })}
                                className={`w-full rounded-md border px-2 py-1 text-left text-slate-200 hover:bg-white/10 ${
                                    item.id === chosenId ? "border-sky-400 bg-sky-900/30" : "border-white/10 bg-white/5"
                                }`}
                            >
                                {item.nome}
                            </button>
                        </li>
                    ))}
                </ul>
                {missing.map((item) => (
                    <div key={item.id} className="rounded-md border border-amber-400/40 bg-amber-900/20 px-2 py-1 text-xs text-amber-200">
                        {`Requer ${item.nome}, que não está em nenhum cartão.`}
                    </div>
                ))}
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={actionButtonClass} onClick={() => dispatch({ type: "MARK_PENDENTE", id: slot.id })}>
                        Pendente
                    </button>
                    <button
                        type="button"
                        className={actionButtonClass}
                        disabled={chosenId === null || status === "bloqueada"}
                        onClick={() => dispatch({ type: "MARK_CURSANDO", id: slot.id })}
                    >
                        Cursando
                    </button>
                    <button
                        type="button"
                        className={actionButtonClass}
                        disabled={chosenId === null}
                        onClick={() => dispatch({ type: "MARK_CONCLUIDA", id: slot.id })}
                    >
                        Concluída
                    </button>
                    <button
                        type="button"
                        className={`${actionButtonClass} ml-auto`}
                        disabled={chosenId === null}
                        onClick={() => dispatch({ type: "CLEAR_OPTATIVA", slotId: slot.id })}
                    >
                        Limpar escolha
                    </button>
                </div>
            </div>
        </div>
    );
}
