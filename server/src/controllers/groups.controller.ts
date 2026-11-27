import type { Request, Response } from "express";
import { groupInputSchema } from "@shared/schemas";
import { idParam, parse } from "../lib/validate";
import * as svc from "../services/groups.service";

export const list = async (_req: Request, res: Response) => res.json(await svc.listGroups());
export const options = async (_req: Request, res: Response) => res.json(await svc.groupOptions());
export const get = async (req: Request, res: Response) => res.json(await svc.getGroup(idParam(req.params.id, "Group")));
export async function create(req: Request, res: Response) {
  const row = await svc.createGroup(parse(groupInputSchema, req.body), req.user!.id);
  res.status(201).json(await svc.getGroup(row.id));
}
export async function update(req: Request, res: Response) {
  const id = idParam(req.params.id, "Group");
  await svc.updateGroup(id, parse(groupInputSchema, req.body), req.user!.id);
  res.json(await svc.getGroup(id));
}
export const remove = async (req: Request, res: Response) => res.json(await svc.deleteGroup(idParam(req.params.id, "Group"), req.user!.id));
