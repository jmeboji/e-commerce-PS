import type { NextFunction, Request, Response } from "express";
import * as sessionsService from "../services/sessions.service.js";
import { createSessionSchema } from "../schemas/session.schema.js";
import { HttpError } from "../middleware/error-handler.js";

// The session token travels as "Authorization: Bearer <token>", never in
// the URL, where it would end up in access logs.
function bearerToken(req: Request): string {
  const match = /^Bearer ([A-Za-z0-9_-]+)$/.exec(req.get("authorization") ?? "");
  if (!match) {
    throw new HttpError(401, "Not logged in");
  }
  return match[1];
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createSessionSchema.parse(req.body);
    const session = await sessionsService.createSession(input, input.clientIp ?? req.ip ?? "unknown");
    res.status(201).json(session);
  } catch (err) {
    next(err);
  }
}

export async function current(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await sessionsService.getSessionUser(bearerToken(req));
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

export async function destroyCurrent(req: Request, res: Response, next: NextFunction) {
  try {
    await sessionsService.deleteSession(bearerToken(req));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
