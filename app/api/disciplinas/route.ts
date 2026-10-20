import { NextResponse } from "next/server";
import { getFlowItems, getFlowOptionalSlotsOrThrow } from "../../../src/server/flow";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const flowCode =
    searchParams.get("flow") ?? searchParams.get("curriculum") ?? "";
  let optionalSlots: number | null;
  try {
    optionalSlots = await getFlowOptionalSlotsOrThrow(flowCode);
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar a matriz." }, { status: 500 });
  }
  const disciplinas = await getFlowItems(flowCode);

  return NextResponse.json({
    flowCode,
    total: disciplinas.length,
    disciplinas,
    optionalSlots
  });
}
