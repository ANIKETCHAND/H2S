import { INFRASTRUCTURE_CONFIG } from "@/config/server.config";
import {
  getProfileById,
  listChatMessages,
  saveChatMessage,
} from "@/db/repositories";
import { answerQuestionDeterministically } from "@/domain";
import { NotFoundError } from "@/errors";
import { resolveProfileOrViewedAirQuality } from "@/lib/services/air-quality";
import {
  generateChatReplyWithGemini,
  type GenAiGenerateContentClient,
} from "@/lib/services/gemini";
import { sanitizeUserPromptInput } from "@/server/security";
import {
  ChatResponseSchema,
  type AqiStandard,
  type ChatResponse,
} from "@/types/contracts";

export interface HandleChatParams {
  profileId: string;
  message: string;
  aqiStandard?: AqiStandard;
  standard?: AqiStandard;
  city?: string;
  lat?: number;
  lon?: number;
  genAiClient?: GenAiGenerateContentClient;
}

export async function handleChatTurn(
  params: HandleChatParams
): Promise<ChatResponse> {
  const profile = await getProfileById(params.profileId);
  if (!profile) {
    throw new NotFoundError(`Household profile "${params.profileId}" was not found.`);
  }

  const airQuality = await resolveProfileOrViewedAirQuality({
    profile,
    standard: params.standard ?? params.aqiStandard,
    city: params.city,
    lat: params.lat,
    lon: params.lon,
  });

  const history = await listChatMessages(
    profile.id,
    INFRASTRUCTURE_CONFIG.defaultChatServiceHistoryLimit
  );
  const sanitized = sanitizeUserPromptInput(params.message);

  const deterministicFallback = answerQuestionDeterministically({
    profile,
    airQuality,
    question: sanitized.cleaned,
  });

  const reply = await generateChatReplyWithGemini({
    profile,
    airQuality,
    question: sanitized.cleaned,
    history,
    deterministicFallback,
    genAiClient: params.genAiClient,
  });

  const userCreatedMs = Date.now();
  const userMessage = await saveChatMessage({
    profileId: profile.id,
    role: "user",
    content: sanitized.cleaned,
    createdAtIso: new Date(userCreatedMs).toISOString(),
  });

  const assistantMessage = await saveChatMessage({
    profileId: profile.id,
    role: "assistant",
    content: reply.answer,
    aiMode: reply.telemetry.aiMode,
    citedMetricDigest: reply.citedMetricDigest,
    createdAtIso: new Date(userCreatedMs + 1).toISOString(),
  });

  return ChatResponseSchema.parse({
    userMessage,
    assistantMessage,
    suggestedFollowUps: reply.suggestedFollowUps,
    telemetry: reply.telemetry,
  });
}
