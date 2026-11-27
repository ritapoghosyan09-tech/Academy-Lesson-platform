import type { Request, Response } from "express";
import { submissionContentSchema } from "@shared/schemas";
import { idParam, parse } from "../lib/validate";
import * as svc from "../services/submissions.service";

export const lessons = async (req: Request, res: Response) => res.json(await svc.portalLessons(req.user!.instructorId!));
export const lesson = async (req: Request, res: Response) => res.json(await svc.portalLessonDetail(req.user!.instructorId!, idParam(req.params.lessonId, "Lesson")));
export async function submit(req: Request, res: Response) {
  const lessonId = idParam(req.params.lessonId, "Lesson");
  await svc.portalSubmit(req.user!.instructorId!, req.user!.id, lessonId, parse(submissionContentSchema, req.body));
  res.json(await svc.portalLessonDetail(req.user!.instructorId!, lessonId));
}
