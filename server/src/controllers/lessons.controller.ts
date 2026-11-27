import type { Request, Response } from "express";
import { assignInstructorSchema, lessonInputSchema, lessonListQuery } from "@shared/schemas";
import { idParam, parse } from "../lib/validate";
import * as svc from "../services/lessons.service";

export const list = async (req: Request, res: Response) => res.json(await svc.listLessons(parse(lessonListQuery, req.query)));
export const options = async (_req: Request, res: Response) => res.json(await svc.lessonOptions());
export const get = async (req: Request, res: Response) => res.json(await svc.getLesson(idParam(req.params.id, "Lesson")));
export async function create(req: Request, res: Response) {
  const row = await svc.createLesson(parse(lessonInputSchema, req.body), req.user!.id);
  res.status(201).json(await svc.getLesson(row.id));
}
export async function update(req: Request, res: Response) {
  const id = idParam(req.params.id, "Lesson");
  await svc.updateLesson(id, parse(lessonInputSchema, req.body), req.user!.id);
  res.json(await svc.getLesson(id));
}
export async function remove(req: Request, res: Response) {
  await svc.deleteLesson(idParam(req.params.id, "Lesson"), req.user!.id);
  res.status(204).end();
}
export async function assign(req: Request, res: Response) {
  const id = idParam(req.params.id, "Lesson");
  await svc.assignInstructor(id, parse(assignInstructorSchema, req.body).instructorId, req.user!.id);
  res.json(await svc.getLesson(id));
}
