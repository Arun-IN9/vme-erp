import { createFileRoute } from "@tanstack/react-router";
import {
  ERP_GEMINI_TOOLS,
  getProductionOrderStatus,
  getProjectProfitSummary,
  getLabourBillingSummary,
  getInventoryStockSummary,
  getHrAreaAttendanceSummary,
  getProductEnquiriesSummary,
} from "@/lib/erp-assistant-tools";
import { executeLocalErpIntent } from "@/lib/erp-assistant-service";


const CANDIDATE_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
];

export const Route = createFileRoute("/api/assistant/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await request.json();
          const userMessage = body.message || body.prompt || "";
          const history = body.history || [];
          const userProvidedKey = body.apiKey;

          const apiKey =
            userProvidedKey ||
            process.env.GEMINI_API_KEY ||
            process.env.VITE_GEMINI_API_KEY;

          if (!userMessage) {
            return new Response(JSON.stringify({ error: "Message is required" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          if (!apiKey) {
            // If no API key, seamlessly fallback to local database engine
            const fallback = await executeLocalErpIntent(userMessage);
            return new Response(JSON.stringify(fallback), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }

          const systemPrompt = `You are VME Precast AI, the intelligent operations assistant for VME Precast ERP.
You assist project managers, plant heads, commercial managers, HR managers, and directors with live, 100% accurate data from the ERP database.
Rules:
1. Always use tool calling whenever the user asks for figures, PO status, casting metrics, project profits, contractor bills, HR attendance, presents, absents, leaves, permissions, or stock.
2. Present financial numbers in Indian Rupees format (e.g. ₹18,42,650) and volumes in CUM.
3. For HR attendance questions, provide area-wise breakdown tables showing Headcount, Present, Absent, Leaves, and Permissions with concise bullet points for employee names and timings.
4. Be concise, clear, and professional. Use clean Markdown tables and bullet points where helpful.
5. Mention exact PO numbers, Project Codes, and element marks when provided.`;

          // Format contents
          const contents = [
            ...history.map((h: any) => ({
              role: h.role === "assistant" || h.role === "model" ? "model" : "user",
              parts: [{ text: typeof h.content === "string" ? h.content : JSON.stringify(h.content) }],
            })),
            {
              role: "user",
              parts: [{ text: userMessage }],
            },
          ];

          const firstReqBody = {
            contents,
            tools: [
              {
                function_declarations: ERP_GEMINI_TOOLS,
              },
            ],
            system_instruction: {
              parts: [{ text: systemPrompt }],
            },
            generation_config: {
              temperature: 0.2,
            },
          };

          // Try models with resilient fallback
          let firstResponse: Response | null = null;
          let usedModel = CANDIDATE_MODELS[0];

          for (const modelName of CANDIDATE_MODELS) {
            try {
              const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
              const controller = new AbortController();
              const timeoutId = setTimeout(() => controller.abort(), 6000);

              const resp = await fetch(geminiUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(firstReqBody),
                signal: controller.signal,
              });
              clearTimeout(timeoutId);

              if (resp.status === 503 || resp.status === 429 || resp.status === 500) {
                console.warn(`Gemini model ${modelName} returned status ${resp.status}, trying fallback model...`);
                continue;
              }

              if (resp.ok) {
                firstResponse = resp;
                usedModel = modelName;
                break;
              } else {
                const errText = await resp.text();
                console.warn(`Gemini model ${modelName} returned error: ${errText}`);
              }
            } catch (err: any) {
              console.warn(`Gemini model ${modelName} request failed: ${err.message}`);
            }
          }

          // If all Gemini cloud models are unavailable (503/429/timeout), trigger local database intent fallback
          if (!firstResponse || !firstResponse.ok) {
            console.warn("All Gemini models unavailable or high demand. Executing local ERP database intent fallback.");
            const localFallback = await executeLocalErpIntent(userMessage);
            return new Response(JSON.stringify(localFallback), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }

          const firstJson = await firstResponse.json();
          const candidate = firstJson.candidates?.[0];
          const parts = candidate?.content?.parts || [];

          // Check if Gemini invoked a tool call
          const functionCallPart = parts.find((p: any) => p.functionCall);

          if (functionCallPart && functionCallPart.functionCall) {
            const fnCall = functionCallPart.functionCall;
            const fnName = fnCall.name;
            const fnArgs = fnCall.args || {};

            let toolResult: any = {};
            if (fnName === "getProductionOrderStatus") {
              toolResult = await getProductionOrderStatus(fnArgs);
            } else if (fnName === "getProjectProfitSummary") {
              toolResult = await getProjectProfitSummary(fnArgs);
            } else if (fnName === "getLabourBillingSummary") {
              toolResult = await getLabourBillingSummary(fnArgs);
            } else if (fnName === "getInventoryStockSummary") {
              toolResult = await getInventoryStockSummary(fnArgs);
            } else if (fnName === "getHrAreaAttendanceSummary") {
              toolResult = await getHrAreaAttendanceSummary(fnArgs);
            } else if (fnName === "getProductEnquiriesSummary") {
              toolResult = await getProductEnquiriesSummary(fnArgs);
            } else {
              toolResult = { error: `Unknown tool ${fnName}` };
            }

            // Second request to Gemini containing the tool output
            const secondContents = [
              ...contents,
              {
                role: "model",
                parts: parts,
              },
              {
                role: "user",
                parts: [
                  {
                    functionResponse: {
                      name: fnName,
                      response: toolResult,
                    },
                  },
                ],
              },
            ];

            const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${usedModel}:generateContent?key=${apiKey}`;
            const secondResponse = await fetch(geminiUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: secondContents,
                system_instruction: {
                  parts: [{ text: systemPrompt }],
                },
                generation_config: {
                  temperature: 0.2,
                },
              }),
            });

            if (secondResponse.ok) {
              const secondJson = await secondResponse.json();
              const finalAnswer =
                secondJson.candidates?.[0]?.content?.parts?.find((p: any) => p.text)?.text ||
                secondJson.candidates?.[0]?.content?.parts?.[0]?.text ||
                "Information retrieved successfully.";

              return new Response(
                JSON.stringify({
                  reply: finalAnswer,
                  toolUsed: fnName,
                  data: toolResult,
                }),
                {
                  status: 200,
                  headers: { "Content-Type": "application/json" },
                }
              );
            } else {
              // If turn 2 fails, still return the retrieved database data
              const localFallback = await executeLocalErpIntent(userMessage);
              if (localFallback) {
                return new Response(JSON.stringify(localFallback), {
                  status: 200,
                  headers: { "Content-Type": "application/json" },
                });
              }
              return new Response(
                JSON.stringify({
                  reply: `### Retrieved Data from ERP:\n\`\`\`json\n${JSON.stringify(toolResult, null, 2)}\n\`\`\``,
                  toolUsed: fnName,
                  data: toolResult,
                }),
                {
                  status: 200,
                  headers: { "Content-Type": "application/json" },
                }
              );
            }
          }

          // Direct text answer without tool
          const directText =
            parts.find((p: any) => p.text)?.text ||
            "I'm here to help with VME Precast ERP questions.";

          return new Response(
            JSON.stringify({
              reply: directText,
            }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }
          );
        } catch (error: any) {
          console.error("Assistant chat route error:", error);
          const fallback = await executeLocalErpIntent(
            typeof request !== "undefined" ? "help" : ""
          );
          return new Response(
            JSON.stringify(fallback || { reply: "I am ready to help with ERP queries." }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }
          );
        }
      },
    },
  },
});
