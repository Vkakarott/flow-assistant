"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import { useRef } from "react";
import { useSession } from "next-auth/react";

import { AppLayout } from "./components/layout/AppLayout";
import { Sidebar } from "./components/panels/Sidebar";
import { CourseDiagram } from "./ui/diagram/CourseDiagram";

import {
  academicReducer,
  initialAcademicState
} from "./core/state";

import { calcularPeriodoEfetivo } from "./core/academic";
import {
  loadAcademicState,
  loadSelectedFlow,
  saveAcademicState,
  saveSelectedFlow
} from "./core/persistence";
import { buildPlannerData, buildSlotLabels } from "./core/optional-slots";
import { calcularStatus } from "./core/status";
import { OptionalSlotDialog } from "./ui/diagram/OptionalSlotDialog";
import type { Disciplina } from "./core/types";

interface FlowCatalogResponse {
  systemFlowCodes: string[];
  systemFlowLabels: Record<string, string>;
  userFlowCodes: string[];
}

interface DisciplinasResponse {
  flowCode: string;
  disciplinas: Disciplina[];
  optionalSlots?: number | null;
}

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b));
}

function formatFlowLabel(flowCode: string): string {
  return flowCode.replace(/[-_]/g, " ").toUpperCase();
}

function collectTakenIds(disciplinas: Disciplina[], exceptSlotId: number): Set<number> {
  const taken = new Set<number>();
  for (const item of disciplinas) {
    const chosenId = item.optionalSlot?.chosenId;
    if (item.id !== exceptSlotId && chosenId != null) taken.add(chosenId);
  }
  return taken;
}

function App() {
  const { data: session, status } = useSession();
  const [rawDisciplinas, setDisciplinas] = useState<Disciplina[]>([]);
  const [optionalSlots, setOptionalSlots] = useState<number | null>(null);
  const [openSlotId, setOpenSlotId] = useState<number | null>(null);
  const [availableFlowCodes, setAvailableFlowCodes] = useState<string[]>([]);
  const [flowLabels, setFlowLabels] = useState<Record<string, string>>({});
  const [selectedFlowCode, setSelectedFlowCode] = useState<string | null>(null);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  const [isLoadingDisciplinas, setIsLoadingDisciplinas] = useState(false);

  const accountScope = session?.user?.email ?? session?.user?.name ?? "guest";
  const userScope = selectedFlowCode ? `${accountScope}:${selectedFlowCode}` : null;
  const isHydratedRef = useRef(false);

  const [state, dispatch] = useReducer(
    academicReducer,
    initialAcademicState
  );

  const periodoEfetivo = calcularPeriodoEfetivo(state);

  const { disciplinas, catalog } = useMemo(
    () => buildPlannerData(rawDisciplinas, optionalSlots, state.optativas ?? {}),
    [rawDisciplinas, optionalSlots, state.optativas]
  );
  const openSlot = disciplinas.find((item) => item.id === openSlotId) ?? null;

  useEffect(() => {
    if (status === "loading") return;

    const loadCatalog = async () => {
      setIsLoadingCatalog(true);

      let systemFlowCodes: string[] = [];
      let systemFlowLabels: Record<string, string> = {};
      let userFlowCodes: string[] = [];

      try {
        const response = await fetch("/api/flows", { cache: "no-store" });
        if (response.ok) {
          const data = (await response.json()) as FlowCatalogResponse;
          systemFlowCodes = data.systemFlowCodes ?? [];
          systemFlowLabels = data.systemFlowLabels ?? {};
          userFlowCodes = data.userFlowCodes ?? [];
        }
      } catch {
        // ignore and use local data fallback
      }

      const catalogFlowCodes = uniqueSorted([
        ...systemFlowCodes,
        ...userFlowCodes
      ]);

      setAvailableFlowCodes(catalogFlowCodes);
      setFlowLabels(systemFlowLabels);

      const rememberedFlow = loadSelectedFlow(accountScope);
      const selected = rememberedFlow && catalogFlowCodes.includes(rememberedFlow)
        ? rememberedFlow
        : null;

      setSelectedFlowCode(selected);
      setIsLoadingCatalog(false);
    };

    void loadCatalog();
  }, [status, accountScope]);

  useEffect(() => {
    if (!selectedFlowCode) {
      setDisciplinas([]);
      setOptionalSlots(null);
      return;
    }

    saveSelectedFlow(selectedFlowCode, accountScope);
    setIsLoadingDisciplinas(true);

    const loadDisciplinas = async () => {
      try {
        const response = await fetch(
          `/api/disciplinas?flow=${encodeURIComponent(selectedFlowCode)}`,
          { cache: "no-store" }
        );

        if (!response.ok) {
          setDisciplinas([]);
          setOptionalSlots(null);
          return;
        }

        const data = (await response.json()) as DisciplinasResponse;
        setDisciplinas(data.disciplinas ?? []);
        setOptionalSlots(data.optionalSlots ?? null);
      } catch {
        setDisciplinas([]);
        setOptionalSlots(null);
      } finally {
        setIsLoadingDisciplinas(false);
      }
    };

    void loadDisciplinas();
  }, [selectedFlowCode, accountScope]);

  useEffect(() => {
    if (status === "loading") return;
    if (!selectedFlowCode || !userScope) return;

    isHydratedRef.current = false;

    const hydrate = async () => {
      let loadedState = loadAcademicState(userScope);

      if (status === "authenticated") {
        try {
          const response = await fetch(`/api/progress?flowCode=${encodeURIComponent(selectedFlowCode)}`, {
            cache: "no-store"
          });
          if (response.ok) {
            const data = (await response.json()) as { state: typeof loadedState };
            if (data.state) {
              loadedState = data.state;
            }
          }
        } catch {
          // fallback to local storage
        }
      }

      dispatch({ type: "HYDRATE", state: loadedState ?? initialAcademicState });
      isHydratedRef.current = true;
    };

    void hydrate();
  }, [status, userScope, selectedFlowCode]);

  useEffect(() => {
    if (!selectedFlowCode || !userScope) return;
    if (status === "loading" || !isHydratedRef.current) return;

    saveAcademicState(state, userScope);

    if (status === "authenticated") {
      void fetch("/api/progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state, flowCode: selectedFlowCode })
      });
    }
  }, [state, status, userScope, selectedFlowCode]);

  const resumo = useMemo(() => {
    let concluidas = 0;
    let cursando = 0;
    let bloqueadas = 0;
    let disponiveis = 0;

    disciplinas.forEach((disciplina) => {
      const status = calcularStatus(disciplina, state);

      if (status === "concluida") concluidas += 1;
      if (status === "cursando") cursando += 1;
      if (status === "bloqueada") bloqueadas += 1;
      if (status === "disponivel") disponiveis += 1;
    });

    return {
      concluidas,
      cursando,
      bloqueadas,
      pendentes: disponiveis + bloqueadas
    };
  }, [state, disciplinas]);

  const flowOptions = useMemo(
    () => availableFlowCodes.map((code) => ({ code, label: flowLabels[code] ?? formatFlowLabel(code) })),
    [availableFlowCodes, flowLabels]
  );

  const pendentesDisponiveis = useMemo(
    () =>
      disciplinas
        .filter((disciplina) => calcularStatus(disciplina, state) === "disponivel")
        .sort((a, b) => a.id - b.id)
        .map((disciplina) => disciplina.nome),
    [disciplinas, state]
  );

  const slotDialog = openSlot && (
    <OptionalSlotDialog
      slot={openSlot}
      label={buildSlotLabels(disciplinas).get(openSlot.id) ?? openSlot.nome}
      catalog={catalog}
      takenIds={collectTakenIds(disciplinas, openSlot.id)}
      state={state}
      dispatch={dispatch}
      onClose={() => setOpenSlotId(null)}
    />
  );

  return (
    <AppLayout
      main={
        selectedFlowCode ? (
          <>
          {slotDialog}
          <CourseDiagram
            state={state}
            dispatch={dispatch}
            disciplinas={disciplinas}
            onOpenSlot={setOpenSlotId}
          />
          </>
        ) : (
          <div className="theme-bg h-full w-full flex items-center justify-center p-6">
            <div className="theme-panel max-w-xl w-full rounded-xl p-6">
              <div className="text-lg font-semibold text-slate-100">
                Nenhuma matriz selecionada
              </div>
              <div className="mt-2 text-sm text-slate-300">
                Selecione uma matriz na barra lateral para carregar o diagrama.
              </div>
            </div>
          </div>
        )
      }
      sidebar={
          <Sidebar
            selectedFlowCode={selectedFlowCode}
            flowOptions={flowOptions}
            isLoadingCatalog={isLoadingCatalog}
            isLoadingDisciplinas={isLoadingDisciplinas}
            onSelectFlow={setSelectedFlowCode}
          periodo={periodoEfetivo}
          offset={state.periodoOffset}
          concluidas={resumo.concluidas}
          cursando={resumo.cursando}
          pendentes={resumo.pendentes}
          bloqueadas={resumo.bloqueadas}
          pendentesDisponiveis={pendentesDisponiveis}
          total={disciplinas.length}
          disciplinas={disciplinas}
          state={state}
          optionalSlots={optionalSlots}
          canEditOptionalSlots={status === "authenticated"}
          onSavedOptionalSlots={setOptionalSlots}
          onChangeOffset={(value) =>
            dispatch({
              type: "SET_PERIODO_OFFSET",
              value
            })
          }
        />
      }
    />
  );
}

export default App;
