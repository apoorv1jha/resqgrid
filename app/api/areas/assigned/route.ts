import { requirePermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { dataResponse, apiError } from "@/lib/errors";
export async function GET() {
  try {
    const user = await requirePermission("areas:assigned");
    const assignments = await prisma.fieldAssignment.findMany({
      where: { officerId: user.id },
      select: {
        id: true,
        createdAt: true,
        area: true,
        assignedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return dataResponse(assignments);
  } catch (e) {
    return apiError(e);
  }
}
