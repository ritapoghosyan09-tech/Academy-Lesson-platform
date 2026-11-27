import type { Request, Response } from "express";
import { emailSchema, settingsInputSchema } from "@shared/schemas";
import { z } from "zod";
import { parse } from "../lib/validate";
import { dashboard } from "../services/dashboard.service";
import { emailStatus } from "../services/email/mailer";
import { createTestEmail } from "../services/notifications.service";
import { getSettings, updateSettings } from "../services/settings.service";

const out = (s: Awaited<ReturnType<typeof getSettings>>) => {
  const { id: _id, ...rest } = s;
  void _id;
  return { ...rest, updatedAt: s.updatedAt.toISOString() };
};

export const get = async (_req: Request, res: Response) => res.json(out(await getSettings()));
export const update = async (req: Request, res: Response) => res.json(out(await updateSettings(parse(settingsInputSchema, req.body), req.user!.id)));
export const email = (_req: Request, res: Response) => res.json(emailStatus());
export async function testEmail(req: Request, res: Response) {
  const { to } = parse(z.object({ to: emailSchema }), req.body);
  res.json(await createTestEmail(to, req.user!.id));
}
export const getDashboard = async (_req: Request, res: Response) => res.json(await dashboard());
