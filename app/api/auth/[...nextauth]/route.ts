import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";
function handler(
  request: Request,
  context: { params: Promise<{ nextauth: string[] }> },
) {
  return context.params.then((params) =>
    NextAuth(authOptions())(request, { params }),
  );
}
export { handler as GET, handler as POST };
