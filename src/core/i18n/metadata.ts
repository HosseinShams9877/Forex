import type { Metadata } from "next";
import { getTranslator } from "./server";

export async function localizedMetadata(metadata: Metadata): Promise<Metadata> {
  const t = await getTranslator();
  return { ...metadata,
    title: typeof metadata.title === "string" ? t(metadata.title) : metadata.title,
    description: typeof metadata.description === "string" ? t(metadata.description) : metadata.description,
  };
}
