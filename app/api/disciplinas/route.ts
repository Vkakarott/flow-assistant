import { NextResponse } from "next/server";
import { getFlowItems, getFlowOptionalSlots } from "../../../src/server/flow";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const flowCode =
    searchParams.get("flow") ?? searchParams.get("curriculum") ?? "";
  const [disciplinas, optionalSlots] = await Promise.all([
    getFlowItems(flowCode),
    getFlowOptionalSlots(flowCode)
  ]);

  return NextResponse.json({
    flowCode,
    total: disciplinas.length,
    disciplinas,
    optionalSlots
  });
}
