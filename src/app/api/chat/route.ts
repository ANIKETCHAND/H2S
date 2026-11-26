import { handleChatTurn } from "@/lib/services/chat-service";
import { createApiHandler, jsonOk, parseJsonBody } from "@/server/http";
import { chatRateLimiter } from "@/server/security";
import { ChatRequestSchema } from "@/types/contracts";

export const POST = createApiHandler<Request>(
  {
    routeName: "api-chat",
    fallbackErrorMessage: "Failed to process chat message.",
    rateLimiter: chatRateLimiter,
  },
  async (request) => {
    const parsed = await parseJsonBody(request, ChatRequestSchema);
    const result = await handleChatTurn(parsed);
    return jsonOk(result);
  }
);
