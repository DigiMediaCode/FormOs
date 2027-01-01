// Liveness probe for the Docker healthcheck. Deliberately touches no database:
// it runs every 30 seconds, and rendering the homepage for it cost Supabase
// egress on every check.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true });
}
