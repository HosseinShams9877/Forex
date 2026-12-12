/**
 * Phase 3 content seed — demo sections, posts and one comment thread.
 *
 * Idempotent: sections are upserted on (type, slug), posts on (type, slug),
 * comments are skipped when an identical row already exists, so reruns only
 * fill gaps. Run after `npm run create-admin`; content is attributed to the
 * first ADMIN found (the seed writes rows directly — the service layer lives
 * behind an HTTP request, so it cannot be driven from a script).
 *
 * Run: npm run seed:content
 */
import { prisma } from "../src/core/db/prisma";
import { slugify } from "../src/core/lib/slugify";
import type { ContentType, PostStatus } from "../src/core/db/generated/client";

interface SeedSection {
  type: ContentType;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
}

interface SeedPost {
  type: ContentType;
  sectionSlug: string;
  title: string;
  excerpt: string;
  content: string;
  /** Default PUBLISHED; only posts explicitly marked DRAFT stay out of the listings. */
  status?: PostStatus;
  videoUrl?: string;
}

const SECTIONS: SeedSection[] = [
  // Analysis
  { type: "ANALYSIS", name: "Major Pairs", slug: "major-pairs", description: "EUR/USD, GBP/USD, USD/JPY and USD/CHF.", sortOrder: 10 },
  { type: "ANALYSIS", name: "Commodity Currencies", slug: "commodity-currencies", description: "AUD, CAD and NZD against the majors.", sortOrder: 20 },
  { type: "ANALYSIS", name: "Macro Outlook", slug: "macro-outlook", description: "Central banks, rates, and the week's data calendar.", sortOrder: 30 },
  // Trades
  { type: "TRADE", name: "Intraday Setups", slug: "intraday-setups", description: "Same-day setups with defined invalidation.", sortOrder: 10 },
  { type: "TRADE", name: "Swing Setups", slug: "swing-setups", description: "Multi-day positions riding the higher-timeframe trend.", sortOrder: 20 },
  // Blog
  { type: "BLOG", name: "Risk Management", slug: "risk-management", description: "Position sizing, stops, and drawdown control.", sortOrder: 10 },
  { type: "BLOG", name: "Trading Psychology", slug: "trading-psychology", description: "Discipline, journaling, and handling tilt.", sortOrder: 20 },
];

const POSTS: SeedPost[] = [
  {
    type: "ANALYSIS",
    sectionSlug: "major-pairs",
    title: "EUR/USD weekly outlook: the range holds above 1.0850",
    excerpt: "Bullish-below, bearish-above: the pair is coiling inside a three-week range and the data calendar gives it a reason to pick a side.",
    content: [
      "EUR/USD spent a third consecutive week inside the 1.0850–1.0980 range. Until one side claims the level, the only honest forecast is *more range* — so this outlook is a plan for both breakouts, not a bet on one.",
      "",
      "## Key levels",
      "",
      "| Level | Significance |",
      "| --- | --- |",
      "| 1.0980 | Range high; weekly resistance |",
      "| 1.0850 | Range low; the line in the sand |",
      "| 1.0780 | Measured target if the floor gives way |",
      "",
      "## What would break the range",
      "",
      "- **Above 1.0980:** the weekly close above resistance targets 1.1060 first.",
      "- **Below 1.0850:** a sustained 4H breakdown targets 1.0780 — roughly the measured move of the range height.",
      "",
      "## The calendar",
      "",
      "Next week's CPI is the obvious catalyst. Our standing rule: **no new positional risk in the 24 hours before a tier-one print** — the volatility is real, but the directional edge is not.",
      "",
      "> The range is not a waiting room. It is the trade. Size for it.",
    ].join("\n"),
  },
  {
    type: "ANALYSIS",
    sectionSlug: "macro-outlook",
    title: "What the next Fed decision means for the dollar",
    excerpt: "A rate path is priced before the meeting, not decided at it — the dollar moves on the gap between the dot plot and the market.",
    content: [
      "Markets price the path, then the committee confirms or disappoints it. The dollar's reaction to next week's decision is therefore a question about **expectations**, not about whether rates go up or down.",
      "",
      "## Two scenarios",
      "",
      "1. A hawkish hold — dots unchanged, rhetoric firm. Front-end yields rise; the dollar catches a bid against the funding currencies first.",
      "2. Any softening of the median dot. The market reprices cuts earlier, and the dollar's recent premium unwinds.",
      "",
      "## How we trade around it",
      "",
      "We do not. Central-bank decisions are announcement risk, not analysis: the spread of outcomes is wide enough that no position sized for it survives the variance. Our rule is to flatten speculative risk before the print and let the dust settle.",
      "",
      "Chart referenced in this write-up: `euro-dollar-weekly.png` (attached once [phase 4 storage](/courses) is live).",
    ].join("\n"),
    status: "DRAFT",
  },
  {
    type: "TRADE",
    sectionSlug: "intraday-setups",
    title: "GBP/USD long at demand — 40-pip target, 25-pip invalidation",
    excerpt: "A clean demand tap on the 1H frame with the higher timeframe still pointing up. Includes entry, invalidation, and target logic.",
    videoUrl: "https://player.vimeo.com/video/000000000",
    content: [
      "**Setup:** GBP/USD pulled into the 1.2680 demand zone on the 1H chart while the 4H trend stayed bullish. This is the textbook continuation entry — we are buying the pullback, not chasing the breakout.",
      "",
      "## The plan",
      "",
      "| | Price |",
      "| --- | --- |",
      "| Entry | 1.2685 (limit at the zone edge) |",
      "| Stop | 1.2660 (below the zone, 25 pips) |",
      "| Target | 1.2725 (prior session high, 40 pips) |",
      "",
      "**Risk:reward ≈ 1:1.6.** Not spectacular, but the location is the edge — a demand tap in an uptrend wins more often than it loses.",
      "",
      "## Invalidation, honestly",
      "",
      "A close below 1.2660 says the zone failed and the 4H trend is rolling over. That is the only stop condition. Moving the stop because the trade is uncomfortable is how a 25-pip loss becomes a 100-pip one.",
      "",
      "![Chart annotation](/api/files/trades-gbpusd-2026-11.png)",
      "",
      "Note: this is an educational example, not a signal. By the time you read it, the levels have moved.",
    ].join("\n"),
  },
  {
    type: "BLOG",
    sectionSlug: "risk-management",
    title: "The 1% rule: position sizing without the math anxiety",
    excerpt: "Risking 1% per trade is not a superstition — it is the number that keeps a losing streak survivable. Here is how to compute it in one line.",
    content: [
      "The 1% rule gets repeated until it becomes background noise, so let's re-derive it. The point is not that 1% is magic. The point is that **a losing streak must not end your account**, and the math of streaks is brutal.",
      "",
      "## The math that matters",
      "",
      "Risk 1% per trade and a 15-trade losing streak — a bad month, but a real one — costs you roughly 14% of the account. You are still trading. Risk 10% per trade and the same streak is a 79% drawdown, and the account never comes back from that one psychologically, even if the math technically allows it.",
      "",
      "## The one-line calculation",
      "",
      "```",
      "position size = (account x risk%) / (entry - stop)",
      "```",
      "",
      "Account of 10,000, risk 1%, entry 1.2685, stop 1.2660:",
      "",
      "```",
      "(10,000 x 0.01) / 0.0025 = 40,000 units",
      "```",
      "",
      "## What the rule is really for",
      "",
      "The 1% rule is not there to protect you from a losing trade. One loss never hurts anyone. It is there so that you can take trade #16 with a clear head after losing fifteen in a row — because that is where the recovery actually starts.",
      "",
      "Related: [How to journal your trades](/blog/trading-psychology) walks through the review habit that catches a bad streak while it is still short.",
    ].join("\n"),
  },
];

interface SeedComment {
  postType: ContentType;
  postSlug: string;
  body: string;
  // Null means a top-level comment; otherwise a reply to the *previous* root.
  replyToRoot: boolean;
}

const COMMENTS: SeedComment[] = [
  {
    postType: "ANALYSIS",
    // Slug of the post above: slugify("EUR/USD weekly outlook: the range holds above 1.0850").
    postSlug: "eur-usd-weekly-outlook-the-range-holds-above-1-0850",
    body: "The 1.0850 level has been tested four times now — each tap shallower than the last. To me that reads as buyers stepping in earlier each time, which leans bullish inside the range.",
    replyToRoot: false,
  },
  {
    postType: "ANALYSIS",
    postSlug: "eur-usd-weekly-outlook-the-range-holds-above-1-0850",
    body: "Counting taps is exactly the kind of pattern-finding that gets punished in a range. I agree with the plan though: trade the boundaries, or wait for the break.",
    replyToRoot: true,
  },
];

async function main() {
  const author = await prisma.user.findFirst({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });
  if (!author) {
    console.error("No ADMIN user found. Create one first:  npm run create-admin -- --email admin@example.com --password '…'");
    process.exit(1);
  }

  console.log(`seeding content as ${author.email} …\n`);

  for (const section of SECTIONS) {
    const row = await prisma.section.upsert({
      where: { type_slug: { type: section.type, slug: section.slug } },
      create: section,
      update: { name: section.name, description: section.description, sortOrder: section.sortOrder },
    });
    console.log(`  section  [${row.type}] ${row.slug}`);
  }

  const sectionsBySlug = new Map(
    (await prisma.section.findMany()).map((s) => [`${s.type}:${s.slug}`, s]),
  );

  for (const post of POSTS) {
    const section = sectionsBySlug.get(`${post.type}:${post.sectionSlug}`);
    if (!section) {
      console.error(`  !! missing section ${post.type}/${post.sectionSlug} for post "${post.title}"`);
      continue;
    }

    const slug = slugify(post.title);
    const now = new Date();
    const status: PostStatus = post.status ?? "PUBLISHED";
    const row = await prisma.post.upsert({
      where: { type_slug: { type: post.type, slug } },
      create: {
        type: post.type,
        sectionId: section.id,
        authorId: author.id,
        title: post.title,
        slug,
        excerpt: post.excerpt,
        content: post.content,
        videoUrl: post.videoUrl,
        status,
        publishedAt: status === "PUBLISHED" ? now : null,
      },
      update: {
        sectionId: section.id,
        title: post.title,
        excerpt: post.excerpt,
        content: post.content,
        videoUrl: post.videoUrl,
        status,
      },
    });
    console.log(`  post     [${row.status}] ${row.slug}`);
  }

  for (const comment of COMMENTS) {
    const post = await prisma.post.findUnique({
      where: { type_slug: { type: comment.postType, slug: comment.postSlug } },
      select: { id: true },
    });
    if (!post) {
      console.error(`  !! missing post ${comment.postType}/${comment.postSlug} for a seeded comment`);
      continue;
    }

    const existing = await prisma.comment.findFirst({
      where: { postId: post.id, authorId: author.id, body: comment.body },
      select: { id: true },
    });
    if (existing) {
      console.log(`  comment  (exists) ${comment.body.slice(0, 40)}…`);
      continue;
    }

    if (comment.replyToRoot) {
      const root = await prisma.comment.findFirst({
        where: { postId: post.id, parentId: null },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (!root) {
        console.error("  !! reply seeded before its root comment — skipping");
        continue;
      }
      await prisma.comment.create({ data: { postId: post.id, authorId: author.id, parentId: root.id, body: comment.body } });
    } else {
      await prisma.comment.create({ data: { postId: post.id, authorId: author.id, parentId: null, body: comment.body } });
    }
    console.log(`  comment  ${comment.body.slice(0, 40)}…`);
  }

  const counts = {
    sections: await prisma.section.count(),
    posts: await prisma.post.count(),
    comments: await prisma.comment.count(),
  };
  console.log(`\ndone: ${counts.sections} sections, ${counts.posts} posts, ${counts.comments} comments.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
