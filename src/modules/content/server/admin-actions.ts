"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { ActionResult } from "@/core/lib/result";
import type { ContentType } from "@/core/db/generated/client";
import { segmentForType } from "../lib/type-route-map";
import {
  createPostAction, updatePostAction, publishPostAction, unpublishPostAction, deletePostAction,
  createSectionAction, updateSectionAction, deleteSectionAction, moderateCommentAction,
} from "./actions";

type State = ActionResult<unknown> | undefined;

function refresh<T extends ActionResult<unknown>>(result: T) {
  if (result.ok) {
    revalidatePath("/admin", "layout");
    revalidatePath("/analyst", "layout");
    revalidatePath("/news");
  }
  return result;
}

export async function saveEditorialPost(type: ContentType, id: string | null, own: boolean, _: State, form: FormData) {
  form.set("type", type);
  if (id) {
    form.set("postId", id);
    return refresh(await updatePostAction(undefined, form));
  }
  const result = refresh(await createPostAction(undefined, form));
  if (!result.ok) return result;
  redirect(`${own ? "/analyst" : "/admin/content"}/${segmentForType(type)}/${result.data}/edit`);
}

export async function publishEditorialPost(publish: boolean, _: State, form: FormData) {
  return refresh(await (publish ? publishPostAction : unpublishPostAction)(undefined, form));
}

export async function removeEditorialPost(type: ContentType, own: boolean, _: State, form: FormData) {
  const result = refresh(await deletePostAction(undefined, form));
  if (!result.ok) return result;
  redirect(`${own ? "/analyst" : "/admin/content"}/${segmentForType(type)}`);
}

export async function saveEditorialSection(create: boolean, _: State, form: FormData) {
  return refresh(await (create ? createSectionAction : updateSectionAction)(undefined, form));
}

export async function removeEditorialSection(_: State, form: FormData) {
  return refresh(await deleteSectionAction(undefined, form));
}

export async function moderateComment(_: State, form: FormData) {
  return refresh(await moderateCommentAction(form));
}
