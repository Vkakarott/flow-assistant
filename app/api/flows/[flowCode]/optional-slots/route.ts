import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../../../src/auth/options";
import { prisma } from "../../../../../src/lib/prisma";

const MAX_OPTIONAL_SLOTS = 20;
const INVALID_COUNT_MESSAGE = "Informe um número de optativas entre 0 e 20.";

function isValidSlotCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_OPTIONAL_SLOTS;
}

async function readOptionalSlots(request: Request): Promise<unknown> {
  try {
    const body = (await request.json()) as { optionalSlots?: unknown };
    return body?.optionalSlots;
  } catch {
    return undefined;
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ flowCode: string }> }
): Promise<NextResponse> {
  if (!(await getServerSession(authOptions))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const optionalSlots = await readOptionalSlots(request);
  if (!isValidSlotCount(optionalSlots)) {
    return NextResponse.json({ error: INVALID_COUNT_MESSAGE }, { status: 400 });
  }

  const { flowCode } = await params;
  const result = await prisma.flowCatalog.updateMany({
    where: { flowCode },
    data: { optionalSlots }
  });
  if (result.count === 0) {
    return NextResponse.json({ error: "Matriz não encontrada." }, { status: 404 });
  }

  return NextResponse.json({ optionalSlots });
}
