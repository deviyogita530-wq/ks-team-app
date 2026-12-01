import { Request, Response, NextFunction } from "express";
import { db } from "@workspace/db";
import { usersTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "./jwtConfig";

const ADMIN_USERNAMES = ["himanshu", "ashish", "aarush"];

interface JwtPayload {
  userId: number;
  role: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: {
        id: number;
        username: string;
        name: string;
        role: string;
        isAdmin: boolean;
      };
    }
  }
}

function verifyToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    if (!decoded.userId) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const token = authHeader.slice(7);
  const parsed = verifyToken(token);
  if (!parsed) {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  db.select({ id: usersTable.id, username: usersTable.username, name: usersTable.name, role: usersTable.role })
    .from(usersTable)
    .where(eq(usersTable.id, parsed.userId))
    .limit(1)
    .then(users => {
      if (!users.length) {
        res.status(401).json({ error: "User not found" });
        return;
      }
      const u = users[0];
      req.authUser = {
        id: u.id,
        username: u.username,
        name: u.name,
        role: u.role,
        isAdmin: ADMIN_USERNAMES.includes(u.username.toLowerCase()),
      };
      next();
    })
    .catch(() => {
      res.status(500).json({ error: "Auth error" });
    });
}
