/**
 * Dev-only cleanup: removes the throwaway users/sessions created by the
 * verification scripts and ad-hoc debugging probes.
 *
 * The match is deliberately narrow: only `@example.com` addresses that fit one
 * of the probe patterns. A broad domain match would also nuke a dev admin
 * created with an @example.com address, so `admin@example.com` is excluded
 * explicitly and the whole candidate list is printed before anything is
 * deleted.
 *
 * Phase 3 note: verify users now leave content behind (the comment checks in
 * verify-content-http.py), and Comment/AuditLog reference the author without
 * cascade, so their rows must go first or the user delete is rejected.
 *
 * Phase 4 note: verify-courses-http.py additionally leaves Enrollment rows
 * (manual grants) and DownloadEvent rows (the egress checks). DownloadEvent
 * deliberately does not cascade on user either — the audit trail is owned by
 * this script, not by the FK. The tmp/<uploadId> storage objects the suite
 * parks are removed by the suite itself; the admin promotion needs no cleanup
 * (the whole user row goes away).
 *
 * Probe email shapes seen in practice: `verify+…`, `smoke+…`, `debug+…` plus
 * variants where a counter was squeezed before the `+` (`debug2+…`, `debuga+…`,
 * `debug11+…`) and one `de.bug@example.com`. The regex below covers all of them.
 *
 * Run: npx tsx scripts/cleanup-verify-users.ts
 */
import { prisma } from "../src/core/db/prisma";

const PROBE_EMAIL = /^(?:debug[a-z0-9]*|de\.bug|verify|smoke)(?:\+.*)?@example\.com$/;
const KEPT = ["admin@example.com"];

function isProbeEmail(email: string): boolean {
  return PROBE_EMAIL.test(email) && !KEPT.includes(email);
}

async function main() {
  const candidates = await prisma.user.findMany({
    where: { email: { endsWith: "@example.com" } },
    select: { id: true, email: true },
  });
  const probes = candidates.filter((u) => isProbeEmail(u.email));
  const kept = candidates.filter((u) => !isProbeEmail(u.email));

  console.log("probe users:", JSON.stringify(probes.map((u) => u.email)));
  console.log("kept:", JSON.stringify(kept.map((u) => u.email)));

  if (probes.length === 0) {
    console.log("nothing to clean.");
  } else {
    const ids = probes.map((u) => u.id);
    // Comment/AuditLog/Post reference the author without cascade — delete the
    // dependent rows first or the user delete is rejected by the FK.
    const comments = await prisma.comment.deleteMany({ where: { authorId: { in: ids } } });
    const audit = await prisma.auditLog.deleteMany({ where: { actorId: { in: ids } } });
    const posts = await prisma.post.deleteMany({ where: { authorId: { in: ids } } });
    const downloads = await prisma.downloadEvent.deleteMany({ where: { userId: { in: ids } } });
    const enrollments = await prisma.enrollment.deleteMany({ where: { userId: { in: ids } } });
    console.log(
      `removed ${comments.count} comments, ${audit.count} audit rows, ${posts.count} posts, ` +
        `${downloads.count} download events, ${enrollments.count} enrollments from probe users.`,
    );
    const { count } = await prisma.user.deleteMany({ where: { id: { in: ids } } });
    console.log(`deleted ${count} users.`);
  }

  await prisma.session.deleteMany({});
  const after = await prisma.user.findMany({ select: { email: true, role: true } });
  console.log("after:", JSON.stringify(after));
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
