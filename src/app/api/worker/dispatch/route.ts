import { cronAuthorized } from "@/lib/content/cron-auth";
import { dispatchIfWaiting } from "@/lib/content/dispatch";

// Retry only the editing queue, without running publishing or notifications.
export async function POST(request: Request) {
  if (!(await cronAuthorized(request))) return new Response(null, { status: 403 });
  return Response.json({ dispatch: await dispatchIfWaiting() });
}
