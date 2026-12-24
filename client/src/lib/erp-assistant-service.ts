import {
  ERP_GEMINI_TOOLS,
  getProductionOrderStatus,
  getProjectProfitSummary,
  getLabourBillingSummary,
  getInventoryStockSummary,
  getHrAreaAttendanceSummary,
  getProductEnquiriesSummary,
} from "./erp-assistant-tools";

const SYSTEM_PROMPT = `You are VME Precast AI, the intelligent operations assistant for VME Precast ERP.
You assist project managers, plant heads, commercial managers, and directors with live, 100% accurate data from the ERP database.
Rules:
1. Always use tool calling whenever the user asks for figures, PO status, casting metrics, project profits, contractor bills, HR attendance, presents, absents, leaves, permissions, stock, or product enquiries/quotations.
2. Present financial numbers in Indian Rupees format (e.g. ₹18,42,650) and volumes in CUM.
3. For HR attendance, present area-wise breakdown tables showing Headcount, Present, Absent, Leaves, and Permissions with concise bullet points for employee names.
4. For Product Enquiries, provide status breakdowns (Approved, Quoted, Pending, Completed), quotation values, and item details.
5. Be concise, clear, and professional. Use clean Markdown tables and bullet points where helpful.
6. Mention exact PO numbers, Project Codes, Enquiry Numbers, and element marks when provided.`;

const CANDIDATE_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
];

export async function executeLocalErpIntent(message: string): Promise<{ reply: string; toolUsed?: string; data?: any } | null> {
  const lower = (message || "").toLowerCase().trim();

  // 0. Greeting / Help / Capabilities
  if (
    !lower ||
    lower === "hi" ||
    lower === "hello" ||
    lower === "hey" ||
    lower.startsWith("hi ") ||
    lower.startsWith("hello ") ||
    lower.startsWith("hey ") ||
    lower.includes("who are you") ||
    lower.includes("what can you do") ||
    lower.includes("help")
  ) {
    return {
      reply: `👋 **Welcome to VME Precast AI Assistant!**\n\nI have direct access to your live ERP database. You can ask me:\n* 🏗️ **"How many elements are yet to cast in PO?"**\n* 👥 **"Show me area-wise attendance and leaves"**\n* 💰 **"What is the profit for Apollo Boys Hostel?"**\n* 👷 **"How much is the past month labour billing?"**\n* 📦 **"What is the ready stock in the yard awaiting dispatch?"**\n* 📋 **"Show me product customer enquiries and quotes"**`,
      toolUsed: "localErpGuide",
    };
  }

  // 1. Product Enquiries / Quotations / Tanks / RFQ
  if (
    lower.includes("enquiry") ||
    lower.includes("enquiries") ||
    lower.includes("quote") ||
    lower.includes("quotation") ||
    lower.includes("tank") ||
    lower.includes("rfq") ||
    lower.includes("product")
  ) {
    const data: any = await getProductEnquiriesSummary({});
    if (data && !data.error && data.found) {
      let md = `### 📋 Precast Products & Customer Enquiries Summary\n\n`;
      md += `* **Total Enquiries:** **${data.totalEnquiries}**\n`;
      md += `* **Approved Quotes:** **${data.approvedCount}**\n`;
      md += `* **Work / Quote Pending:** **${data.pendingCount}**\n`;
      md += `* **Completed / Delivered:** **${data.completedCount}**\n`;
      md += `* **Total Quotation Pipeline Value:** **${data.totalQuotationValue}**\n\n`;

      if (data.enquiries && data.enquiries.length > 0) {
        md += `#### 📝 Recent Enquiries:\n`;
        md += `| Ref & Date | Customer | Project / Site | Items / Capacity | Quote Value | Status |\n`;
        md += `| :--- | :--- | :--- | :--- | :---: | :---: |\n`;
        data.enquiries.forEach((e: any) => {
          md += `| **${e.enquiryNo}**<br/><small>${e.date}</small> | **${e.customerName}**<br/><small>${e.contactPerson}</small> | ${e.projectName || e.siteLocation || "Site"} | ${e.items || "Water Tank"} | **${e.quotationValue}** | \`${e.status}\` |\n`;
        });
      }

      return {
        reply: md,
        toolUsed: "getProductEnquiriesSummary",
        data,
      };
    }
  }

  // 2. HR Attendance / Area / Leave / Permission / Absent / Present
  if (
    lower.includes("attendance") ||
    lower.includes("present") ||
    lower.includes("absent") ||
    lower.includes("leave") ||
    lower.includes("permission") ||
    lower.includes("on duty") ||
    lower.includes(" od ") ||
    lower.includes("area") ||
    lower.includes("headcount") ||
    lower.includes("strength") ||
    lower.includes("hr")
  ) {
    const data: any = await getHrAreaAttendanceSummary({});
    if (data && !data.error && data.overallPlantSummary) {
      const { overallPlantSummary, areaWiseBreakdown, activeLeaveRequests, activePermissions } = data;

      let md = `### 👥 HR Area-Wise Attendance & Permissions Summary\n\n`;
      md += `* **Total Tracked Employees:** **${overallPlantSummary.totalHeadcount}**\n`;
      md += `* **Present:** **${overallPlantSummary.totalPresent}** (${overallPlantSummary.presentPercentage})\n`;
      md += `* **Absent:** **${overallPlantSummary.totalAbsent}** (${overallPlantSummary.absentPercentage})\n`;
      md += `* **On Leave:** **${overallPlantSummary.totalOnLeave}** | **Permissions:** **${overallPlantSummary.totalPermissions}** | **On Duty (OD):** **${overallPlantSummary.totalOnDuty}**\n\n`;

      md += `#### 📍 Area Breakdown:\n`;
      md += `| Area / Location | Headcount | Present | Absent | Leave | Permissions | OD |\n`;
      md += `| :--- | :---: | :---: | :---: | :---: | :---: | :---: |\n`;
      (areaWiseBreakdown || []).forEach((a: any) => {
        md += `| **${a.areaName}** | ${a.totalStrength} | ${a.present} | ${a.absent} | ${a.onLeave} | ${a.permissions} | ${a.onDuty} |\n`;
      });

      if (activeLeaveRequests && activeLeaveRequests.length > 0) {
        md += `\n#### 🏖️ Active Leave Requests:\n`;
        activeLeaveRequests.slice(0, 5).forEach((l: any) => {
          md += `* **${l.employeeName}** (${l.location}): ${l.dates} — *${l.reason || "Leave"}* (${l.status})\n`;
        });
      }

      if (activePermissions && activePermissions.length > 0) {
        md += `\n#### ⏱️ Active Permission Requests:\n`;
        activePermissions.slice(0, 5).forEach((p: any) => {
          md += `* **${p.employeeName}** (${p.location}): ${p.permDate} [${p.time}] — *${p.reason || "Permission"}* (${p.status})\n`;
        });
      }

      return {
        reply: md,
        toolUsed: "getHrAreaAttendanceSummary",
        data,
      };
    }
  }

  // 3. PO / Casting status
  if (lower.includes("cast") || lower.includes("po") || lower.includes("production order") || lower.includes("elements yet")) {
    const data = await getProductionOrderStatus({});
    if (data && !data.error && data.orders && data.orders.length > 0) {
      let md = `### 🏗️ Production Order & Casting Status\n\n`;
      data.orders.forEach((o: any) => {
        md += `#### **${o.poNumber}** — *${o.project}*\n`;
        md += `* **Total Elements:** ${o.totalElements}\n`;
        md += `* **Casted:** ${o.castedCount} (${o.completionPercentage})\n`;
        md += `* **Yet to Cast:** **${o.yetToCastCount} elements**\n`;
        if (o.pendingSampleMarks?.length > 0) {
          md += `* **Pending Sample Marks:** \`${o.pendingSampleMarks.join("`, `")}\`\n`;
        }
        md += `* **Status:** ${o.status}\n\n`;
      });
      return {
        reply: md,
        toolUsed: "getProductionOrderStatus",
        data,
      };
    }
  }

  // 4. Profit / Apollo / Financials
  if (lower.includes("profit") || lower.includes("apollo") || lower.includes("tender") || lower.includes("margin")) {
    const data = await getProjectProfitSummary({ projectName: "Apollo" });
    if (data && !data.error && data.projects && data.projects.length > 0) {
      const p = data.projects[0];
      let md = `### 💰 Project Profitability Summary: **${p.projectName}**\n\n`;
      md += `* **Tender Contract Value:** ${p.tenderContractValue}\n`;
      md += `* **Casting Progress:** ${p.castedElementsCount} / ${p.totalElementsCount} elements (${p.castedVolume} / ${p.totalScopeVolume} — ${p.progressPercentage})\n`;
      md += `* **Earned Profit So Far:** **${p.earnedProfitSoFar}**\n`;
      md += `* **Pending Profit to Realize:** ${p.pendingProfitToObtain}\n`;
      md += `* **Total Projected Gross Profit:** ${p.totalProjectedProfit}\n`;
      md += `* **Post-Production Deductions:** ${p.postProductionExpensesTotal}\n`;
      md += `* **Realized Net Profit:** **${p.finalNetProfitAfterExpenses}**\n`;
      return {
        reply: md,
        toolUsed: "getProjectProfitSummary",
        data,
      };
    }
  }

  // 5. Labour billing / NMR / Contractor
  if (lower.includes("labour") || lower.includes("labor") || lower.includes("billing") || lower.includes("nmr") || lower.includes("subcontractor")) {
    const data = await getLabourBillingSummary({});
    if (data && !data.error) {
      let md = `### 👷 Labour & Subcontractor Billing (${data.timeframe})\n\n`;
      md += `* **Total Labour Billing:** **${data.totalLabourBilling}**\n`;
      md += `* **Subcontractor Piece-Rate Total:** ${data.subcontractorBillingTotal}\n`;
      md += `* **Daily Wage (NMR) Total:** ${data.nmrDailyWageTotal}\n`;
      md += `* **Overtime & Other OT Total:** ${data.overtimeAndOtherOTTotal}\n`;
      if (data.sampleVendors && data.sampleVendors.length > 0) {
        md += `* **Active Subcontractors:** ${data.sampleVendors.join(", ")}\n`;
      }
      return {
        reply: md,
        toolUsed: "getLabourBillingSummary",
        data,
      };
    }
  }

  // 6. Yard / Inventory / Dispatch
  if (lower.includes("yard") || lower.includes("inventory") || lower.includes("stock") || lower.includes("dispatch")) {
    const data = await getInventoryStockSummary({});
    if (data && !data.error) {
      let md = `### 📦 Yard Stock & Dispatch Inventory\n\n`;
      md += `* **Total Tracked Elements:** ${data.totalElementsTracked}\n`;
      md += `* **Ready in Yard Awaiting Dispatch:** **${data.inYardReadyForDispatch} elements** (~${data.yardVolumeApprox})\n`;
      md += `* **Dispatched / Delivered to Site:** ${data.dispatchedToSite} elements\n`;
      md += `* **In Production Stage:** ${data.inProductionStage} elements\n`;
      return {
        reply: md,
        toolUsed: "getInventoryStockSummary",
        data,
      };
    }
  }

  // Graceful conversational fallback
  return {
    reply: `ℹ️ **VME Precast AI live ERP Assistant**\n\nGoogle Gemini cloud is currently experiencing high demand (503 Service Unavailable). However, I have direct live access to your database!\n\nTry asking about:\n* 🏗️ **PO casting metrics** (e.g. *"Show PO casting status"*)\n* 👥 **Workforce attendance** (e.g. *"Area attendance and present count"*)\n* 💰 **Project profitability** (e.g. *"Profit for Apollo project"*)\n* 👷 **Labour billing** (e.g. *"Past month labour billing"*)\n* 📦 **Yard inventory** (e.g. *"Ready elements in the yard"*)\n* 📋 **Customer enquiries** (e.g. *"Product enquiries and quotation summary"*)\n\n*Or configure a custom Gemini API key in Assistant Settings (⚙️).*`,
    toolUsed: "liveErpDatabaseFallback",
  };
}

export async function askErpAssistant(params: {
  message: string;
  history?: Array<{ role: string; content: string }>;
  apiKey?: string;
}): Promise<{ reply: string; toolUsed?: string; data?: any }> {
  const { message, history = [], apiKey: userKey } = params;

  // 1. Try server endpoint first
  try {
    const res = await fetch("/api/assistant/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        history,
        apiKey: userKey,
      }),
    });

    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.includes("application/json")) {
      const json = await res.json();
      if (json.reply) {
        return json;
      }
    }
  } catch (err) {
    // Server handler unavailable, proceed to client runner
  }

  // 2. Direct client execution with multi-model fallback
  const activeKey =
    userKey ||
    (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_GEMINI_API_KEY) ||
    (typeof process !== "undefined" && process.env?.GEMINI_API_KEY) || "";

  const contents = [
    ...history.map((h) => ({
      role: h.role === "assistant" || h.role === "model" ? "model" : "user",
      parts: [{ text: typeof h.content === "string" ? h.content : JSON.stringify(h.content) }],
    })),
    {
      role: "user",
      parts: [{ text: message }],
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
      parts: [{ text: SYSTEM_PROMPT }],
    },
    generation_config: {
      temperature: 0.2,
    },
  };

  try {
    let firstRes: Response | null = null;
    let successfulModel = CANDIDATE_MODELS[0];

    for (const modelName of CANDIDATE_MODELS) {
      try {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${activeKey}`;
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
          console.warn(`Gemini client: model ${modelName} returned ${resp.status}, trying fallback...`);
          continue;
        }

        if (resp.ok) {
          firstRes = resp;
          successfulModel = modelName;
          break;
        }
      } catch (e: any) {
        console.warn(`Gemini client: model ${modelName} fetch failed: ${e.message}`);
      }
    }

    if (!firstRes || !firstRes.ok) {
      console.warn("All Gemini client models unavailable. Using local ERP database intent fallback.");
      const localResult = await executeLocalErpIntent(message);
      if (localResult) return localResult;
      throw new Error("Unable to reach Gemini AI or ERP database.");
    }

    const firstJson = await firstRes.json();
    const candidate = firstJson.candidates?.[0];
    const parts = candidate?.content?.parts || [];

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

      // Second call with tool output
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

      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${successfulModel}:generateContent?key=${activeKey}`;
      const secondRes = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: secondContents,
          system_instruction: {
            parts: [{ text: SYSTEM_PROMPT }],
          },
          generation_config: {
            temperature: 0.2,
          },
        }),
      });

      if (secondRes.ok) {
        const secondJson = await secondRes.json();
        const finalAnswer =
          secondJson.candidates?.[0]?.content?.parts?.find((p: any) => p.text)?.text ||
          secondJson.candidates?.[0]?.content?.parts?.[0]?.text ||
          "Information retrieved successfully.";

        return {
          reply: finalAnswer,
          toolUsed: fnName,
          data: toolResult,
        };
      } else {
        // If turn 2 fails/rate limits, return formatted local intent
        const localResult = await executeLocalErpIntent(message);
        if (localResult) return localResult;
        return {
          reply: `### Retrieved Data from ERP:\n\`\`\`json\n${JSON.stringify(toolResult, null, 2)}\n\`\`\``,
          toolUsed: fnName,
          data: toolResult,
        };
      }
    }

    const directText = parts.find((p: any) => p.text)?.text || "I'm here to help with VME Precast ERP questions.";
    return {
      reply: directText,
    };
  } catch (err: any) {
    // Zero-failure fallback to local ERP database engine
    const localResult = await executeLocalErpIntent(message);
    if (localResult) return localResult;
    throw err;
  }
}
