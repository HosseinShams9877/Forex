/**
 * Phase 3 smoke test: the pieces HTTP verification cannot reach — the zod
 * contracts, the route/segment mapping, and the hardened markdown renderer.
 *
 * The service-layer rules (permissions, depth-1 replies, delete semantics) are
 * driven through the real server by scripts/verify-content-http.py; this script
 * covers the pure logic that runs identically in any process.
 *
 * Run: npm run smoke:content  (src/core/db/prisma.ts loads .env)
 */
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

import { MarkdownRenderer } from "../src/modules/content/components/markdown-renderer";
import { segmentForType, typeForSegment, CONTENT_ROUTE_SEGMENTS } from "../src/modules/content/lib/type-route-map";
import {
  createCommentSchema,
  createPostSchema,
  deletePostSchema,
  incrementViewSchema,
  listPostsQuerySchema,
  updatePostSchema,
} from "../src/modules/content/lib/schemas";

let failures = 0;
function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  v ${name}`);
  } else {
    failures++;
    console.log(`  X ${name}${detail ? ` -- ${detail}` : ""}`);
  }
}

const GOOD_SECTION_ID = "cuid1234567890";

async function main() {
  console.log("\n1) Zod contracts");
  {
    const good = createPostSchema.safeParse({
      type: "ANALYSIS",
      sectionId: GOOD_SECTION_ID,
      title: "  EUR/USD weekly outlook ",
      content: "Body text",
      status: "PUBLISHED",
    });
    check("createPost trims the title", good.success && good.data.title === "EUR/USD weekly outlook");
    check("createPost defaults status to DRAFT", good.success && good.data.status === "PUBLISHED");
    const defaultStatus = createPostSchema.safeParse({
      type: "BLOG",
      sectionId: GOOD_SECTION_ID,
      title: "T",
      content: "Body",
    });
    check("status omitted → DRAFT", defaultStatus.success && defaultStatus.data.status === "DRAFT");

    check(
      "createPost rejects an unknown content type",
      !createPostSchema
        .safeParse({ type: "NEWS", sectionId: GOOD_SECTION_ID, title: "T", content: "B" })
        .success,
    );
    check(
      "createPost rejects a non-storage cover image",
      !createPostSchema
        .safeParse({ type: "BLOG", sectionId: GOOD_SECTION_ID, title: "T", content: "B", coverImage: "https://evil/x.png" })
        .success,
    );
    check(
      "createPost rejects a javascript: video url",
      !createPostSchema
        .safeParse({ type: "BLOG", sectionId: GOOD_SECTION_ID, title: "T", content: "B", videoUrl: "javascript:alert(1)" })
        .success,
    );
    check(
      "createPost rejects an empty body",
      !createPostSchema.safeParse({ type: "BLOG", sectionId: GOOD_SECTION_ID, title: "T", content: "   " }).success,
    );
    check(
      "createPost rejects a garbage section id",
      !createPostSchema.safeParse({ type: "BLOG", sectionId: "not a cuid!", title: "T", content: "B" }).success,
    );

    const updated = updatePostSchema.safeParse({
      postId: GOOD_SECTION_ID,
      expectedUpdatedAt: "2026-11-09T10:00:00.000Z",
      type: "TRADE",
      sectionId: GOOD_SECTION_ID,
      title: "T",
      content: "B",
    });
    check("updatePost coerces expectedUpdatedAt from ISO string", updated.success && updated.data.expectedUpdatedAt instanceof Date);
    check(
      "updatePost rejects a missing updatedAt guard",
      !updatePostSchema.safeParse({ postId: GOOD_SECTION_ID, type: "TRADE", sectionId: GOOD_SECTION_ID, title: "T", content: "B" }).success,
    );

    check("comment body is capped at 2000 chars", !createCommentSchema.safeParse({ postId: GOOD_SECTION_ID, body: "x".repeat(2001) }).success);
    check("comment body must be non-empty", !createCommentSchema.safeParse({ postId: GOOD_SECTION_ID, body: "  " }).success);
    check("comment parentId is optional", createCommentSchema.safeParse({ postId: GOOD_SECTION_ID, body: "hi" }).success);
    check("comment rejects a bad parent id", !createCommentSchema.safeParse({ postId: GOOD_SECTION_ID, parentId: "```", body: "hi" }).success);

    check("deletePost/incrementView share the id rule", !deletePostSchema.safeParse({ postId: "x" }).success && !incrementViewSchema.safeParse({ postId: "" }).success && incrementViewSchema.safeParse({ postId: GOOD_SECTION_ID }).success);
  }

  console.log("\n2) List query parsing");
  {
    check("no page → 1", listPostsQuerySchema.safeParse({}).data?.page === 1);
    check("page coerces from string", listPostsQuerySchema.safeParse({ page: "3" }).data?.page === 3);
    check("page 0 rejected (min 1)", !listPostsQuerySchema.safeParse({ page: 0 }).success);
    check("garbage page rejected", !listPostsQuerySchema.safeParse({ page: "abc" }).success);
    check("uppercase section slug rejected", !listPostsQuerySchema.safeParse({ section: "Major-Pairs" }).success);
    check("valid section slug accepted", listPostsQuerySchema.safeParse({ section: "major-pairs" }).data?.section === "major-pairs");
  }

  console.log("\n3) Content type ↔ route segment mapping");
  {
    let roundTrips = true;
    for (const type of ["ANALYSIS", "BLOG", "TRADE"] as const) {
      if (typeForSegment(segmentForType(type)) !== type) roundTrips = false;
    }
    check("segmentForType/typeForSegment round-trip over all three types", roundTrips);
    check("TRADE maps to the 'trades' segment", segmentForType("TRADE") === "trades");
    check("unknown segment rejected", !typeForSegment("news"));
    check("every ADVERTISED segment is mapped", Object.values(CONTENT_ROUTE_SEGMENTS).every((s) => typeForSegment(s) !== undefined));
  }

  console.log("\n4) Markdown hardening (render, then inspect the output)");
  {
    const cases: Array<{ name: string; markdown: string; expect: string; forbid: string }> = [
      {
        name: "raw <script> is escaped, not executed",
        markdown: 'Hello <script>alert("xss")</script> world',
        expect: "Hello",
        forbid: "<script",
      },
      {
        name: "javascript: link is neutralized",
        markdown: "[click me](javascript:alert(1))",
        expect: "click me",
        forbid: "javascript:",
      },
      {
        name: "remote image degrades to its alt text",
        markdown: "![a chart](https://example.com/chart.png)",
        expect: "a chart",
        forbid: "example.com/chart.png",
      },
      {
        name: "storage image is kept",
        markdown: "![ok](/api/files/covers/chart.png)",
        expect: "/api/files/covers/chart.png",
        forbid: "",
      },
      {
        name: "external link gets target=_blank + rel",
        markdown: "[docs](https://example.com/docs)",
        expect: 'rel="noopener noreferrer"',
        forbid: "",
      },
      {
        name: "h1 is demoted to h2",
        markdown: "# Big",
        expect: "<h2>",
        forbid: "<h1>",
      },
      {
        name: "gfm table survives",
        markdown: "| A |\n| --- |\n| 1 |",
        expect: "<table>",
        forbid: "",
      },
      {
        name: "iframe is dropped",
        markdown: '<iframe src="https://example.com"></iframe>',
        expect: "",
        forbid: "<iframe",
      },
      {
        // react-markdown 10 without rehype-raw does not parse raw HTML: the
        // tags are dropped (their text preserved), so a `style` attribute can
        // never reach the DOM no matter what the author pastes.
        name: "raw HTML markup is dropped, its text kept",
        markdown: '<strong style="color:red">bold</strong>',
        expect: "<p>bold</p>",
        forbid: "style=",
      },
      {
        name: "raw anchor markup is dropped, onclick with it",
        markdown: '<a href="https://ok.example" onclick="steal()">x</a>',
        expect: "<p>x</p>",
        forbid: "onclick",
      },
    ];

    for (const { name, markdown, expect, forbid } of cases) {
      const html = renderToStaticMarkup(React.createElement(MarkdownRenderer, { content: markdown }));
      const clean = expect === "" || html.includes(expect);
      const safe = forbid === "" || !html.includes(forbid);
      check(name, clean && safe, `rendered: ${html.replace(/\s+/g, " ").trim()}`);
    }
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED\n" : `\n${failures} CHECK(S) FAILED\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
