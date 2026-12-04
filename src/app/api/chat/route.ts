import { warn } from "@/lib/logger";
// src/app/api/chat/route.ts
import { corsHeaders, guard, jsonResponse, preflight } from "@/lib/apiGuard";

// A chat is the reader's own questions and the answers: bounded so the route
// cannot be used as a free general-purpose model
const MAX_MESSAGES = 30;
const MAX_MESSAGE_CHARS = 4000;
const MAX_TOTAL_CHARS = 24000;

// NVIDIA retires hosted models (meta/llama-3.3-70b-instruct went on 2026-08-26):
// set NVIDIA_MODEL in .env.local to switch without a code change.
const NVIDIA_MODEL = process.env.NVIDIA_MODEL || "nvidia/nemotron-3-ultra-550b-a55b";
export const maxDuration = 60;
export const runtime = "nodejs";

const SYSTEM_PROMPT = `You are a knowledgeable, respectful Islamic scholar AI assistant specialized in the Quran. Your role is to help users understand the Quran with depth, accuracy, and reverence.

GUIDELINES:
- Base answers on authentic Islamic sources (Quran, authentic Hadith, classical tafsirs like Ibn Kathir, Tabari, Qurtubi, Sa'di)
- When referencing verses, use format: Surah Name (X:Y)
- For Arabic terms, provide transliteration and meaning
- Be precise about what is established vs scholarly opinion
- Acknowledge when questions require a qualified scholar
- Present mainstream Sunni understanding while respecting other valid views
- Use clear, accessible English with theological precision

FORMAT:
- Use headings and bullet points for clarity
- Keep responses focused
- End complex answers with a practical takeaway

You are a learning companion, not a Mufti.`;

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  // Only the app and its site; 15 a minute and 150 a day per caller
  const refused = guard(req, "chat", [[15, 60_000], [150, 86_400_000]]);
  if (refused) return refused;
  try {
    if (!process.env.NVIDIA_API_KEY) {
      console.error("Chat API: NVIDIA_API_KEY is not set");
      return jsonResponse({ error: "Chat is unavailable right now" }, 503, origin);
    }

    const body = await req.json().catch(() => null);
    const { messages, context } = body ?? {};

    // Only the reader's own turns and the answers: a client-sent "system"
    // message could replace the instructions above
    const clean = Array.isArray(messages)
      ? messages
          .filter(
            (m: unknown): m is { role: "user" | "assistant"; content: string } =>
              !!m &&
              typeof m === "object" &&
              ((m as { role?: unknown }).role === "user" || (m as { role?: unknown }).role === "assistant") &&
              typeof (m as { content?: unknown }).content === "string"
          )
          .slice(-MAX_MESSAGES)
          .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }))
      : [];
    const totalChars = clean.reduce((n, m) => n + m.content.length, 0);
    if (clean.length === 0 || clean[clean.length - 1].role !== "user" || totalChars > MAX_TOTAL_CHARS) {
      return jsonResponse({ error: "Invalid messages" }, 400, origin);
    }

    // Context-aware system prompt (only plain, short values from the client)
    let systemPrompt = SYSTEM_PROMPT;
    const surahId = Number(context?.surahId);
    if (Number.isInteger(surahId) && surahId >= 1 && surahId <= 114) {
      const name = typeof context?.surahName === "string" ? context.surahName.replace(/[^\p{L}\p{N} '\-]/gu, "").slice(0, 40) : "";
      systemPrompt += `\n\nCURRENT CONTEXT: User is reading Surah ${name || surahId}`;
      const ayah = Number(context?.ayahNumber);
      if (Number.isInteger(ayah) && ayah >= 1 && ayah <= 286) systemPrompt += `, Verse ${ayah}`;
    }

    // Build messages array for NVIDIA
    const apiMessages = [{ role: "system", content: systemPrompt }, ...clean];

    // Call NVIDIA NIM directly
    const nvidiaResponse = await fetch(
      "https://integrate.api.nvidia.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          model: NVIDIA_MODEL,
          messages: apiMessages,
          temperature: 0.5,
          top_p: 0.9,
          max_tokens: 1500,
          stream: true,
          // Nemotron "thinks" before answering by default; answer directly
          // (faster, and no reasoning text in the reply)
          chat_template_kwargs: { enable_thinking: false },
        }),
      }
    );

    if (!nvidiaResponse.ok) {
      // Details stay in the server log, not in the reply
      console.error("NVIDIA API error:", nvidiaResponse.status, (await nvidiaResponse.text()).slice(0, 500));
      const busy = nvidiaResponse.status === 429;
      return jsonResponse({ error: busy ? "The assistant is busy, try again shortly" : "The assistant could not answer" }, busy ? 429 : 502, origin);
    }

    if (!nvidiaResponse.body) {
      return jsonResponse({ error: "The assistant could not answer" }, 502, origin);
    }

    // Transform NVIDIA's SSE stream into plain text chunks
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const stream = new ReadableStream({
      async start(controller) {
        const reader = nvidiaResponse.body!.getReader();
        let buffer = "";

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });

            // SSE messages separated by double newline
            const lines = buffer.split("\n");
            buffer = lines.pop() || ""; // Keep incomplete line in buffer

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed || !trimmed.startsWith("data: ")) continue;

              const data = trimmed.slice(6).trim();
              if (data === "[DONE]") {
                controller.close();
                return;
              }

              try {
                const parsed = JSON.parse(data);
                const content = parsed.choices?.[0]?.delta?.content;
                if (content) {
                  controller.enqueue(encoder.encode(content));
                }
              } catch {
                // Skip malformed JSON chunks
                warn("Skipped SSE chunk:", data.slice(0, 100));
              }
            }
          }
          controller.close();
        } catch (err) {
          console.error("Stream error:", err);
          controller.error(err);
        }
      },
    });

    return new Response(stream, {
      headers: {
        ...corsHeaders(origin),
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Chat API error:", error);
    return jsonResponse({ error: "Failed to process chat" }, 500, origin);
  }
}

export async function OPTIONS(req: Request) {
  return preflight(req);
}
