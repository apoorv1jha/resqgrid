import { after } from "next/server";
import { processPendingClusters } from "@/lib/rescue/cluster-work";
import { prisma } from "@/lib/prisma";
import { apiError, dataResponse } from "@/lib/errors";
import { mutationBody } from "@/lib/request";
import { submitCitizenRescueRequest } from "@/services/rescue-demand";

export async function POST(request: Request) {
  try {
    const result = await submitCitizenRescueRequest(await mutationBody(request));
    if (result.status === "SUBMITTED") after(() => processPendingClusters(prisma));
    return dataResponse(result, 201);
  } catch (error) {
    return apiError(error);
  }
}
