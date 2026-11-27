import { requireUser } from "@/server/auth/session";
import { withApiHandler } from "@/server/http/errors";
import { exportAccountData } from "@/server/services/account-data-service";

export const runtime = "nodejs";

export async function GET() {
  return withApiHandler(async () => {
    const { user } = await requireUser();
    const data = await exportAccountData(user._id);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="formup-export-${new Date().toISOString().slice(0, 10)}.json"`,
        "cache-control": "private, no-store",
      },
    });
  });
}
