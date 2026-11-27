import type { Request, Response } from "express";
import { instructorInputSchema, instructorListQuery } from "@shared/schemas";
import { idParam, parse } from "../lib/validate";
import * as svc from "../services/instructors.service";

export const list = async (req: Request, res: Response) => res.json(await svc.listInstructors(parse(instructorListQuery, req.query)));
export const options = async (_req: Request, res: Response) => res.json(await svc.instructorOptions());
export const get = async (req: Request, res: Response) => res.json(await svc.getInstructor(idParam(req.params.id, "Instructor")));
export async function create(req: Request, res: Response) {
  const r = await svc.createInstructor(parse(instructorInputSchema, req.body), req.user!.id);
  res.status(201).json({ ...(await svc.getInstructor(r.id)), invited: r.invited });
}
export async function update(req: Request, res: Response) {
  const id = idParam(req.params.id, "Instructor");
  await svc.updateInstructor(id, parse(instructorInputSchema, req.body), req.user!.id);
  res.json(await svc.getInstructor(id));
}
export async function remove(req: Request, res: Response) {
  res.json(await svc.deleteInstructor(idParam(req.params.id, "Instructor"), req.user!.id));
}
export async function invite(req: Request, res: Response) {
  res.json(await svc.inviteInstructor(idParam(req.params.id, "Instructor"), req.user!.id));
}
