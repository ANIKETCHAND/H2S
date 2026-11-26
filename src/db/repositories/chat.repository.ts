import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { INFRASTRUCTURE_CONFIG } from "@/config/server.config";
import {
  ChatMessageRecordSchema,
  type ChatMessageRecord,
} from "@/types/contracts";
import { ensureDbInitialized } from "../bootstrap";
import { getDb } from "../client";
import { chatMessages, type ChatMessageRow } from "../schema";

function mapChatRow(row: ChatMessageRow): ChatMessageRecord {
  return ChatMessageRecordSchema.parse({
    id: row.id,
    profileId: row.profileId,
    role: row.role,
    content: row.content,
    createdAtIso: row.createdAtIso,
    aiMode: row.aiMode ?? undefined,
    citedMetricDigest: row.citedMetricDigest ?? undefined,
  });
}

export async function listChatMessages(
  profileId: string,
  limit: number = INFRASTRUCTURE_CONFIG.defaultChatHistoryLimit
): Promise<ChatMessageRecord[]> {
  await ensureDbInitialized();
  const db = getDb();
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.profileId, profileId))
    .orderBy(desc(chatMessages.createdAtIso))
    .limit(limit);

  return rows.reverse().map(mapChatRow);
}

export async function saveChatMessage(
  input: Omit<ChatMessageRecord, "id" | "createdAtIso"> & { createdAtIso?: string }
): Promise<ChatMessageRecord> {
  await ensureDbInitialized();
  const db = getDb();
  const id = `msg-${crypto.randomUUID()}`;
  const createdAtIso = input.createdAtIso ?? new Date().toISOString();

  await db.insert(chatMessages).values({
    id,
    profileId: input.profileId,
    role: input.role,
    content: input.content,
    aiMode: input.aiMode ?? null,
    citedMetricDigest: input.citedMetricDigest ?? null,
    createdAtIso,
  });

  return ChatMessageRecordSchema.parse({
    id,
    profileId: input.profileId,
    role: input.role,
    content: input.content,
    createdAtIso,
    aiMode: input.aiMode,
    citedMetricDigest: input.citedMetricDigest,
  });
}
