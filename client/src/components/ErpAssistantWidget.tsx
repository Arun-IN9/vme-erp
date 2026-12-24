import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Send,
  Bot,
  User,
  Users,
  X,
  Maximize2,
  Minimize2,
  RotateCcw,
  Settings,
  Check,
  Copy,
  TrendingUp,
  Layers,
  Receipt,
  Truck,
  Loader2,
  HelpCircle,
  ChevronDown,
  Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { askErpAssistant } from "@/lib/erp-assistant-service";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  toolUsed?: string;
  data?: any;
}

const QUICK_PROMPTS = [
  {
    icon: Users,
    label: "Area Attendance & Leaves",
    prompt: "Show me present, absent, leave and permission requests by area wise from the HR module.",
  },
  {
    icon: Layers,
    label: "PO Casting Status",
    prompt: "How many elements are yet to cast in the latest Production Orders?",
  },
  {
    icon: TrendingUp,
    label: "Project Profit",
    prompt: "What is the profit obtained so far for Apollo Boys Hostel?",
  },
  {
    icon: Receipt,
    label: "Labour Billing",
    prompt: "How much is the past month labour billing?",
  },
  {
    icon: Truck,
    label: "Yard Inventory",
    prompt: "What is the total count and volume of ready elements in the yard?",
  },
];

export function ErpAssistantWidget() {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [inputMessage, setInputMessage] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [customApiKey, setCustomApiKey] = useState<string>("");

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "msg-welcome",
      role: "assistant",
      content: `👋 **Welcome to VME Precast AI Assistant!**

I have direct access to your live ERP database. You can ask me questions like:
* **"How many elements are yet to cast in PO?"**
* **"What is the profit obtained so far for Apollo Boys Hostel?"**
* **"How much is the past month labour billing?"**
* **"Show me ready elements in the yard awaiting dispatch"**`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        inputRef.current?.focus();
      }, 150);
    }
  }, [isOpen, messages]);

  // Listen for global open/toggle events from Topbar or anywhere in the app
  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    const handleClose = () => setIsOpen(false);
    const handleToggle = () => setIsOpen((prev) => !prev);

    window.addEventListener("open-erp-assistant", handleOpen);
    window.addEventListener("close-erp-assistant", handleClose);
    window.addEventListener("toggle-erp-assistant", handleToggle);

    return () => {
      window.removeEventListener("open-erp-assistant", handleOpen);
      window.removeEventListener("close-erp-assistant", handleClose);
      window.removeEventListener("toggle-erp-assistant", handleToggle);
    };
  }, []);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputMessage("");
    setIsLoading(true);

    try {
      // Build history
      const historyPayload = messages
        .filter((m) => m.id !== "msg-welcome")
        .slice(-6)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const res = await askErpAssistant({
        message: text,
        history: historyPayload,
        apiKey: customApiKey || undefined,
      });

      const botMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        role: "assistant",
        content: res.reply || "Information retrieved.",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        toolUsed: res.toolUsed,
        data: res.data,
      };

      setMessages((prev) => [...prev, botMsg]);
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: `bot-err-${Date.now()}`,
        role: "assistant",
        content: `⚠️ **Error retrieving data**: ${err.message}\n\n*Tip: Check that your Gemini API key is configured in settings or \`.env\`.*`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearChat = () => {
    const welcomeMsg: ChatMessage = {
      id: `welcome-${Date.now()}`,
      role: "assistant",
      content: `👋 **Chat cleared.** How can I assist you with your precast projects, PO casting, or labour billing today?`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setMessages([welcomeMsg]);
    toast.info("Chat conversation cleared.");
  };

  const handleCopyText = (content: string) => {
    navigator.clipboard.writeText(content);
    toast.success("Copied to clipboard!");
  };

  // Helper to format basic markdown (bold, bullet points, headers)
  const renderFormattedContent = (content: string) => {
    const lines = content.split("\n");
    return (
      <div className="space-y-1.5 text-xs leading-relaxed font-sans">
        {lines.map((line, idx) => {
          if (line.startsWith("### ")) {
            return (
              <h5 key={idx} className="font-bold text-xs uppercase tracking-wider text-primary pt-1">
                {line.replace("### ", "")}
              </h5>
            );
          }
          if (line.startsWith("## ")) {
            return (
              <h4 key={idx} className="font-bold text-sm text-foreground pt-1">
                {line.replace("## ", "")}
              </h4>
            );
          }
          if (line.startsWith("* ") || line.startsWith("- ")) {
            const itemText = line.substring(2);
            return (
              <div key={idx} className="flex items-start gap-2 pl-1">
                <span className="text-primary font-bold">•</span>
                <span>{renderInlineFormatting(itemText)}</span>
              </div>
            );
          }
          if (!line.trim()) {
            return <div key={idx} className="h-1" />;
          }
          return <p key={idx}>{renderInlineFormatting(line)}</p>;
        })}
      </div>
    );
  };

  const renderInlineFormatting = (text: string) => {
    const parts = text.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={i} className="font-bold text-foreground">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return part;
    });
  };

  return (
    <>
      {/* Floating Trigger Button (Temporarily hidden as requested) */}
      {/* {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-primary via-indigo-600 to-blue-600 text-white font-mono text-xs font-bold uppercase tracking-wider shadow-2xl hover:shadow-primary/40 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-white/20 group"
          title="Ask VME Precast Gemini AI Agent"
        >
          <div className="relative">
            <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
          </div>
          <span>Gemini AI Agent</span>
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
        </button>
      )} */}

      {/* Chat Window Panel */}
      {isOpen && (
        <div
          className={`fixed z-50 bg-background/95 backdrop-blur-md border border-border shadow-2xl rounded-2xl flex flex-col overflow-hidden transition-all duration-300 ${
            isExpanded
              ? "bottom-4 right-4 left-4 top-4 md:left-auto md:w-[700px] md:h-[85vh]"
              : "bottom-6 right-6 w-[92vw] sm:w-[440px] h-[600px] max-h-[85vh]"
          }`}
        >
          {/* Header */}
          <div className="p-3.5 bg-gradient-to-r from-card via-muted/40 to-card border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-xs uppercase tracking-wider font-mono text-foreground">
                    Gemini AI Agent
                  </h3>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono font-bold border border-emerald-500/20">
                    Live ERP
                  </span>
                </div>
                <p className="text-[10px] text-muted-foreground">Connected to Supabase & PO Engines</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowSettings(!showSettings)}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                title="API Settings"
              >
                <Settings className="w-3.5 h-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleClearChat}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                title="Clear Conversation"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsExpanded(!isExpanded)}
                className="h-7 w-7 text-muted-foreground hover:text-foreground hidden sm:flex"
                title={isExpanded ? "Collapse Window" : "Expand Window"}
              >
                {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                title="Close"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Settings Overlay */}
          {showSettings && (
            <div className="p-3 bg-muted/40 border-b border-border text-xs space-y-2 font-mono">
              <div className="flex justify-between items-center">
                <span className="font-bold text-[11px] text-foreground uppercase flex items-center gap-1.5">
                  <Settings className="w-3 h-3 text-primary" /> Gemini API Key Override
                </span>
                <button
                  onClick={() => setShowSettings(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[10px] text-muted-foreground font-sans">
                Defaults to <code className="text-primary font-bold">GEMINI_API_KEY</code> in <code className="text-muted-foreground">.env</code>. You can also paste an active key here.
              </p>
              <div className="flex gap-2">
                <Input
                  type="password"
                  placeholder="Paste Gemini API Key (Optional)..."
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                  className="h-8 text-xs bg-background"
                />
                <Button
                  size="sm"
                  onClick={() => {
                    setShowSettings(false);
                    toast.success("API Key saved for current session!");
                  }}
                  className="h-8 text-xs font-mono font-bold"
                >
                  Save
                </Button>
              </div>
            </div>
          )}

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 font-sans">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 ${isUser ? "flex-row-reverse" : "flex-row"}`}
                >
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                      isUser
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card text-primary border-border shadow-2xs"
                    }`}
                  >
                    {isUser ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
                  </div>

                  <div
                    className={`relative max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                      isUser
                        ? "bg-primary text-primary-foreground rounded-tr-none font-medium text-xs"
                        : "bg-card border border-border text-foreground rounded-tl-none"
                    }`}
                  >
                    {isUser ? (
                      <p className="text-xs whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <>
                        {renderFormattedContent(msg.content)}

                        {/* Tool Execution Badge */}
                        {msg.toolUsed && (
                          <div className="mt-2 pt-2 border-t border-border/60 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                            <span className="flex items-center gap-1 text-primary font-semibold">
                              <Check className="w-3 h-3 text-emerald-500" /> Queried: {msg.toolUsed}
                            </span>
                            <button
                              onClick={() => handleCopyText(msg.content)}
                              className="hover:text-primary transition-colors flex items-center gap-1"
                              title="Copy Answer"
                            >
                              <Copy className="w-3 h-3" /> Copy
                            </button>
                          </div>
                        )}
                      </>
                    )}

                    <div
                      className={`text-[9px] mt-1 font-mono ${
                        isUser ? "text-primary-foreground/75 text-right" : "text-muted-foreground"
                      }`}
                    >
                      {msg.timestamp}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Loading Indicator */}
            {isLoading && (
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-card text-primary border border-border flex items-center justify-center shrink-0">
                  <Bot className="w-3.5 h-3.5 animate-bounce" />
                </div>
                <div className="bg-card border border-border rounded-2xl rounded-tl-none p-3 shadow-sm flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
                  <span className="text-xs font-mono text-muted-foreground">Querying ERP live database...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompt Suggestions */}
          <div className="px-3 py-2 bg-muted/20 border-t border-border/60 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {QUICK_PROMPTS.map((qp, i) => {
              const IconComp = qp.icon;
              return (
                <button
                  key={i}
                  onClick={() => handleSendMessage(qp.prompt)}
                  disabled={isLoading}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card hover:bg-primary/10 border border-border hover:border-primary/40 text-[10px] font-mono font-medium text-foreground hover:text-primary transition-all shrink-0 cursor-pointer shadow-2xs"
                >
                  <IconComp className="w-3 h-3 text-primary shrink-0" />
                  <span>{qp.label}</span>
                </button>
              );
            })}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-3 bg-card border-t border-border flex items-center gap-2"
          >
            <Input
              ref={inputRef}
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              placeholder="Ask anything about POs, project profits, or labour billing..."
              disabled={isLoading}
              className="h-10 text-xs bg-background/80 border-border focus-visible:ring-primary font-sans"
            />
            <Button
              type="submit"
              disabled={!inputMessage.trim() || isLoading}
              className="h-10 px-3.5 bg-primary hover:bg-primary/90 text-primary-foreground shrink-0 shadow-sm"
            >
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </div>
      )}
    </>
  );
}
