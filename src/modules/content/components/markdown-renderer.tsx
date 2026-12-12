import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import type { Element, Root } from "hast";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";

import { cn } from "@/core/lib/cn";

/**
 * Hardened markdown renderer.
 *
 * Layers, in order:
 *   1. remark-gfm — tables, task lists, strikethrough, autolinks.
 *   2. `restrictMedia` (below) — images/links are rewritten before sanitizing.
 *   3. rehype-sanitize with a schema derived from GitHub's `defaultSchema`:
 *      an allowlist, so anything not named in it is dropped, and raw HTML in
 *      the markdown source is escaped by default (no rehype-raw anywhere).
 *
 * There is no rehype-raw in the pipeline, which is the actual reason raw
 * `<script>` in a markdown body never survives: react-markdown leaves it as
 * text, and the sanitizer would strip it anyway.
 */

/** Media must come from our own storage route; anything else is rendered as
 *  its alt text so the information survives without hotlinking. */
const PUBLIC_MEDIA_PATH = /^\/api\/files\/(?:covers|avatars)\/(?!.*\.\.)[a-z0-9][a-z0-9._/-]*$/i;

/**
 * Allowlist for the sanitizer. Diffs from `defaultSchema` (GitHub's):
 *  - `a` gains `target`/`rel` so external links open in a new tab safely;
 *  - `img.src` may ONLY be a relative storage path: `protocols.src` is
 *    emptied, which makes absolute http(s) image URLs fail the check.
 */
const baseAttributes = defaultSchema.attributes ?? {};
const schema = {
  ...defaultSchema,
  attributes: {
    ...baseAttributes,
    a: [...(baseAttributes.a ?? []), "target", "rel"],
  },
  protocols: {
    ...defaultSchema.protocols,
    src: [],
  },
};

/**
 * Rewrite media before sanitizing:
 *  - an image whose src is not a storage key becomes its alt text (or is
 *    removed), so charts hosted elsewhere degrade gracefully rather than
 *    hotlinking;
 *  - absolute http(s) links get `target=_blank` + `rel=noopener noreferrer`.
 */
const restrictMedia: Plugin<[], Root> = () => {
  return (tree) => {
    visit(tree, "element", (node: Element) => {
      if (node.tagName !== "img" && node.tagName !== "a") return;

      if (node.tagName === "img") {
        const src = readAttribute(node, "src");
        if (typeof src === "string" && PUBLIC_MEDIA_PATH.test(src)) return;
        // Not a storage key: replace the image with its alt text so the
        // reader still gets the information.
        const alt = readAttribute(node, "alt");
        const text = typeof alt === "string" && alt.length > 0 ? alt : "";
        node.tagName = "em";
        node.properties = text ? {} : { className: ["sr-only"] };
        node.children = text ? [{ type: "text", value: text }] : [];
        return;
      }

      const href = readAttribute(node, "href");
      if (typeof href === "string" && /^https?:\/\//.test(href)) {
        node.properties = { ...node.properties, target: "_blank", rel: ["noopener", "noreferrer"] };
      }
    });
  };
};

function readAttribute(node: Element, name: string): unknown {
  const value = node.properties?.[name];
  if (typeof value === "string") return value;
  return undefined;
}

export interface MarkdownRendererProps {
  content: string;
  className?: string;
}

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  return (
    <div className={cn("prose max-w-none", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[restrictMedia], [rehypeSanitize, schema]]}
        components={{
          // The post title is the single <h1> of the page; anything the
          // author types as a top-level heading is demoted to h2.
          h1: "h2",
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
