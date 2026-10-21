import { load } from "cheerio";
import {
  parseComponentCode,
  parseComponentRequirements,
  parseCourses,
  parseCurricula,
  parseCurriculum
} from "./parser";
import { isAllRequired } from "./flow-rows";
import { withRetry } from "./retry";
import type {
  SigaaCourse,
  SigaaCurriculum,
  SigaaCurriculumItem,
  SigaaCurriculumSnapshot
} from "./types";

const ORIGIN = "https://sigaa.sistemas.ufg.br";
const BASE_URL = `${ORIGIN}/sigaa`;
const INSTITUTION_CODE = "ufg";
const MAX_RESPONSE_BYTES = 6 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 25_000;
const DETAIL_RETRY = { attempts: 4, baseDelayMs: 500 };

function decodeHtml(bytes: ArrayBuffer, contentType: string): string {
  const charset = contentType.match(/charset\s*=\s*["']?([^;"']+)/i)?.[1]?.trim() ?? "utf-8";
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset);
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  return decoder.decode(bytes);
}

async function requestHtml(url: string, init: RequestInit = {}, redirects = 0): Promise<string> {
  const parsed = new URL(url);
  if (parsed.origin !== ORIGIN || !parsed.pathname.startsWith("/sigaa/")) {
    throw new Error("A fonte solicitada não pertence à instância SIGAA configurada.");
  }

  const response = await fetch(parsed, {
    ...init,
    redirect: "manual",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      "User-Agent": "FlowAssistant curriculum importer/1.0",
      Accept: "text/html,application/xhtml+xml",
      ...init.headers
    },
    cache: "no-store"
  });

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (!location) throw new Error("O SIGAA retornou um redirecionamento inválido.");
    if (redirects >= 3) throw new Error("O SIGAA excedeu o limite de redirecionamentos.");
    const redirectUrl = new URL(location, parsed);
    if (redirectUrl.origin !== ORIGIN || !redirectUrl.pathname.startsWith("/sigaa/")) {
      throw new Error("O SIGAA redirecionou para um endereço fora da instância configurada.");
    }
    return requestHtml(redirectUrl.toString(), init, redirects + 1);
  }

  if (!response.ok) {
    throw new Error(`O SIGAA respondeu com status ${response.status}.`);
  }

  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > MAX_RESPONSE_BYTES) {
    throw new Error("A página pública excede o limite de tamanho aceito.");
  }

  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > MAX_RESPONSE_BYTES) {
    throw new Error("A página pública excede o limite de tamanho aceito.");
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLocaleLowerCase("en-US").includes("text/html")) {
    throw new Error("A resposta do SIGAA não está em formato HTML.");
  }
  return decodeHtml(bytes, contentType);
}

async function getHtml(path: string): Promise<string> {
  return requestHtml(new URL(`/sigaa${path}`, ORIGIN).toString());
}

export async function getUfgCourses(): Promise<SigaaCourse[]> {
  const html = await getHtml("/public/curso/lista.jsf?aba=p-graduacao&nivel=G");
  return parseCourses(html, INSTITUTION_CODE, BASE_URL);
}

export async function getUfgCurricula(courseId: string): Promise<SigaaCurriculum[]> {
  if (!/^\d+$/.test(courseId)) throw new Error("ID de curso SIGAA inválido.");
  const html = await getHtml(
    `/public/curso/curriculo.jsf?id=${encodeURIComponent(courseId)}&lc=pt_BR`
  );
  const courseHtml = load(html);
  const courseName = courseHtml(".nome_curso").first().text().replace(/\s+/g, " ").trim()
    || courseHtml("h1").first().text().replace(/\s+/g, " ").trim();
  return parseCurricula(html, INSTITUTION_CODE, courseId, courseName, ORIGIN);
}

async function requestComponentDetail(
  item: SigaaCurriculumItem,
  referer: string
): Promise<string> {
  const html = await requestHtml(item.detailAction, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      Referer: referer
    },
    body: new URLSearchParams({ ...item.detailFormFields, ...item.detailFields })
  });
  const pageCode = parseComponentCode(html);
  if (pageCode !== item.code) {
    throw new Error(`o SIGAA devolveu o detalhe de ${pageCode ?? "outro componente"}`);
  }
  return html;
}

// Detail postbacks share one JSF session, whose selected component is
// server-side state: concurrent requests get each other's pages, so they run
// one at a time.
async function loadRequirementDetails(
  snapshot: SigaaCurriculumSnapshot
): Promise<void> {
  const items = snapshot.items;
  for (const item of items) {
    try {
      const detailHtml = await withRetry(
        () => requestComponentDetail(item, snapshot.curriculum.url),
        DETAIL_RETRY
      );
      item.requirements = parseComponentRequirements(detailHtml, snapshot.curriculum.code);
    } catch (error) {
      snapshot.warnings.push(
        `${item.code}: não foi possível ler os requisitos públicos (${error instanceof Error ? error.message : "erro de rede"}).`
      );
    }
  }

  const codes = new Set(items.map((item) => item.code));
  for (const item of items) {
    for (const requirement of item.requirements) {
      const outside = requirement.codes.filter((code) => !codes.has(code));
      if (outside.length) {
        snapshot.warnings.push(
          `${item.code}: requisito(s) fora desta matriz: ${outside.join(", ")}.`
        );
      }
      if (requirement.codes.length > 1 && !isAllRequired(requirement)) {
        snapshot.warnings.push(
          `${item.code}: a expressão com vários códigos precisa de revisão antes de virar arestas do grafo.`
        );
      }
    }
  }

  snapshot.warnings = Array.from(new Set(snapshot.warnings));
}

export async function getUfgCurriculumSnapshot(
  curriculum: SigaaCurriculum,
  includeRequirements = true
): Promise<SigaaCurriculumSnapshot> {
  const html = await requestHtml(curriculum.url);
  const snapshot = parseCurriculum(html, curriculum, ORIGIN);
  if (includeRequirements && snapshot.items.length) {
    await loadRequirementDetails(snapshot);
  }
  return snapshot;
}
