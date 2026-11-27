import { apiError, dataResponse } from "@/lib/errors";
import { mutationBody } from "@/lib/request";
import { submitCitizenRescueRequest } from "@/services/rescue-demand";

export async function POST(request: Request) {
  try {
    const result = await submitCitizenRescueRequest(await mutationBody(request));
    return dataResponse(result, 201);
  } catch (error) {
    return apiError(error);
  }
}
