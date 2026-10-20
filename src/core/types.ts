export interface Disciplina {
    id: number;
    nome: string;
    periodoIdeal: number;
    preRequisitos: number[];
    cargaHoraria: number;
    creditos: number;
    tipo: "obrigatoria" | "optativa";
    /** SIGAA course code (e.g. "INF0416"), when known. */
    codigo?: string;
    optionalSlot?: { chosenId: number | null };
}
