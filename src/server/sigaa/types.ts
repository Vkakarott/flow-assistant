export interface SigaaCourse {
  institution: string;
  id: string;
  name: string;
  unit: string;
  campus: string;
  modality: string;
  url: string;
}

export interface SigaaCurriculum {
  institution: string;
  courseId: string;
  courseName: string;
  id: string;
  code: string;
  label: string;
  url: string;
}

export interface SigaaRequirement {
  kind: "prerequisite" | "corequisite" | "equivalence";
  codes: string[];
  sourceText: string;
}

export interface SigaaCurriculumItem {
  code: string;
  name: string;
  period: number;
  hours: number;
  type: "obrigatoria" | "optativa";
  componentId: string;
  detailAction: string;
  detailFields: Record<string, string>;
  detailFormFields: Record<string, string>;
  requirements: SigaaRequirement[];
}

export interface SigaaCurriculumSnapshot {
  curriculum: SigaaCurriculum;
  effectiveTerm: string | null;
  minimumHours: number | null;
  minimumPeriods: number | null;
  expectedPeriods: number | null;
  maximumPeriods: number | null;
  items: SigaaCurriculumItem[];
  warnings: string[];
}
