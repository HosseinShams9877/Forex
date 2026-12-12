"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fail, type ActionResult } from "@/core/lib/result";
import {
  addCourseFileAction, createCourseAction, deleteCourseAction, deleteCourseFileAction,
  toggleCourseActiveAction, updateCourseAction,
} from "./actions";

type State = ActionResult<unknown> | undefined;

function refresh<T extends ActionResult<unknown>>(result: T) {
  if (result.ok) revalidatePath("/admin", "layout");
  return result;
}

export async function saveManagedCourse(courseId: string | null, _: State, form: FormData) {
  const lines = form.get("includedLines");
  const persianLines = form.get("includedLinesFa");
  if (typeof lines !== "string" || lines.length > 5000 ||
    (persianLines !== null && (typeof persianLines !== "string" || persianLines.length > 5000))) {
    return fail("Enter up to 30 course inclusions.");
  }
  form.delete("includeItems");
  form.set("replaceIncludeItems", "true");
  for (const line of lines.split(/\r?\n/)) {
    if (line.trim()) form.append("includeItems", line);
  }
  form.delete("includeItemsFa");
  const translated = typeof persianLines === "string" ? persianLines.trimEnd().split(/\r?\n/) : [];
  const count = form.getAll("includeItems").length;
  if (translated.slice(count).some((label) => label.trim())) return fail("Match the Persian course items to the original list.");
  for (const line of translated.slice(0, count)) form.append("includeItemsFa", line);

  if (courseId) {
    form.set("courseId", courseId);
    return refresh(await updateCourseAction(undefined, form));
  }
  if (!form.has("isActive")) form.set("isActive", "false");
  const result = refresh(await createCourseAction(undefined, form));
  if (!result.ok) return result;
  redirect(`/admin/courses/${result.data}/edit`);
}

export async function changeCourseVisibility(_: State, form: FormData) {
  return refresh(await toggleCourseActiveAction(undefined, form));
}

export async function removeManagedCourse(_: State, form: FormData) {
  const result = refresh(await deleteCourseAction(undefined, form));
  if (!result.ok) return result;
  redirect("/admin/courses");
}

export async function attachManagedCourseFile(form: FormData) {
  return refresh(await addCourseFileAction(undefined, form));
}

export async function removeManagedCourseFile(_: State, form: FormData) {
  return refresh(await deleteCourseFileAction(undefined, form));
}
