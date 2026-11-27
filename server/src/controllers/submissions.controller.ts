import type { Request, Response } from "express";
import { adminSubmissionCreateSchema, approveSchema, revisionSchema, submissionContentSchema, submissionListQuery } from "@shared/schemas";
import { idParam, parse } from "../lib/validate";
import * as svc from "../services/submissions.service";

export const list = async (req: Request, res: Response) => res.json(await svc.listSubmissions(parse(submissionListQuery, req.query)));
export const counts = async (_req: Request, res: Response) => res.json(await svc.statusCounts());
export const get = async (req: Request, res: Response) => res.json(await svc.getSubmission(idParam(req.params.id, "Topic submission")));
export async function create(req: Request, res: Response) {
  const { lessonId, ...content } = parse(adminSubmissionCreateSchema, req.body);
  const r = await svc.adminRecordSubmission(lessonId, content, req.user!.id);
  res.status(201).json(await svc.getSubmission(r.id));
}
export async function update(req: Request, res: Response) {
  const id = idParam(req.params.id, "Topic submission");
  await svc.adminEditSubmission(id, parse(submissionContentSchema, req.body), req.user!.id);
  res.json(await svc.getSubmission(id));
}
export async function approve(req: Request, res: Response) {
  const id = idParam(req.params.id, "Topic submission");
  await svc.approveSubmission(id, parse(approveSchema, req.body ?? {}).comment, req.user!.id);
  res.json(await svc.getSubmission(id));
}
export async function requestRevision(req: Request, res: Response) {
  const id = idParam(req.params.id, "Topic submission");
  await svc.requestRevision(id, parse(revisionSchema, req.body).comment, req.user!.id);
  res.json(await svc.getSubmission(id));
}
export async function remove(req: Request, res: Response) {
  await svc.deleteSubmission(idParam(req.params.id, "Topic submission"), req.user!.id);
  res.status(204).end();
}
