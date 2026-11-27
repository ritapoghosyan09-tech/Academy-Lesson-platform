import type { Request, Response } from "express";
import { notificationCreateSchema, notificationListQuery, notificationUpdateSchema } from "@shared/schemas";
import { idParam, parse } from "../lib/validate";
import * as svc from "../services/notifications.service";

export async function list(req: Request, res: Response) {
  const [page, counts] = await Promise.all([svc.listNotifications(parse(notificationListQuery, req.query)), svc.notificationCounts()]);
  res.json({ ...page, counts });
}
export const get = async (req: Request, res: Response) => res.json(await svc.getNotification(idParam(req.params.id, "Notification")));
export async function create(req: Request, res: Response) {
  const row = await svc.createCustomNotification(parse(notificationCreateSchema, req.body), req.user!.id);
  res.status(201).json(await svc.getNotification(row.id));
}
export async function update(req: Request, res: Response) {
  const id = idParam(req.params.id, "Notification");
  await svc.updateNotification(id, parse(notificationUpdateSchema, req.body), req.user!.id);
  res.json(await svc.getNotification(id));
}
export async function cancel(req: Request, res: Response) {
  const id = idParam(req.params.id, "Notification");
  await svc.cancelNotification(id, req.user!.id);
  res.json(await svc.getNotification(id));
}
export async function retry(req: Request, res: Response) {
  const id = idParam(req.params.id, "Notification");
  await svc.retryNotification(id, req.user!.id);
  res.json(await svc.getNotification(id));
}
export async function remove(req: Request, res: Response) {
  await svc.deleteNotification(idParam(req.params.id, "Notification"), req.user!.id);
  res.status(204).end();
}
