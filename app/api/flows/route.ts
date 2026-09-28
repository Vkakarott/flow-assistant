import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../src/auth/options";
import { getSystemFlowCodes, getSystemFlowLabels, getUserFlowCodes } from "../../../src/server/flow";

export async function GET() {
  const session = await getServerSession(authOptions);
  const userIdentifier = session?.user?.email ?? session?.user?.name ?? "";

  const [systemFlowCodes, systemFlowLabels, userFlowCodes] = await Promise.all([
    getSystemFlowCodes(),
    getSystemFlowLabels(),
    getUserFlowCodes(userIdentifier)
  ]);

  return NextResponse.json({
    systemFlowCodes,
    systemFlowLabels,
    userFlowCodes
  });
}
