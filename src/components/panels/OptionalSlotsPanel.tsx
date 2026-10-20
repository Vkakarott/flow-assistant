"use client";

import { useState } from "react";

interface OptionalSlotsPanelProps {
    flowCode: string;
    optionalSlots: number;
    onSaved: (value: number) => void;
}

async function saveOptionalSlots(flowCode: string, value: number): Promise<string | null> {
    try {
        const response = await fetch(`/api/flows/${encodeURIComponent(flowCode)}/optional-slots`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ optionalSlots: value })
        });
        if (response.ok) return null;
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        return data.error ?? "Não foi possível salvar.";
    } catch {
        return "Não foi possível salvar.";
    }
}

export function OptionalSlotsPanel({ flowCode, optionalSlots, onSaved }: OptionalSlotsPanelProps) {
    const [draft, setDraft] = useState(String(optionalSlots));
    const [error, setError] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);

    const handleSave = async (): Promise<void> => {
        const value = Number(draft);
        if (draft.trim() === "" || !Number.isInteger(value) || value < 0 || value > 20) {
            setError("Informe um número de optativas entre 0 e 20.");
            return;
        }
        setIsSaving(true);
        const failure = await saveOptionalSlots(flowCode, value);
        setIsSaving(false);
        setError(failure);
        if (!failure) onSaved(value);
    };

    return (
        <div className="space-y-2 rounded-lg border border-white/10 bg-black/35 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Optativas exigidas
            </div>
            <div className="flex gap-2">
                <input
                    type="number"
                    min={0}
                    max={20}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    className="w-full rounded-md border border-white/10 bg-black/60 px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-white/30"
                />
                <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={isSaving}
                    className="rounded-md border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/10 disabled:opacity-40"
                >
                    Salvar
                </button>
            </div>
            {error && <div className="text-xs text-red-300">{error}</div>}
        </div>
    );
}
