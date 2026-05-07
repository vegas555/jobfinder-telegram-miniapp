import { useState, useRef, useEffect } from "react";
import { useTelegramContext } from "@/lib/telegram-context";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Bot, Send, Sparkles, Lock, Trash2, ArrowRight, Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const SUGGESTIONS = [
  "Помоги составить резюме для Junior Frontend разработчика",
  "Как подготовиться к собеседованию?",
  "Напиши сопроводительное письмо",
  "Какая средняя зарплата у Python разработчика?",
];

export default function AIAssistant() {
  const { dbUser, isLoading: isContextLoading } = useTelegramContext();
  const [, navigate] = useLocation();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const hasProAccess = dbUser && (
    dbUser.isAdmin ||
    (dbUser.planId === "pro" && dbUser.planExpiresAt && new Date(dbUser.planExpiresAt) > new Date())
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const sendMessage = async (text?: string) => {
    const content = text || input.trim();
    if (!content || isLoading || !dbUser) return;

    const userMessage: ChatMessage = { role: "user", content };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);

    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    try {
      const res = await apiRequest("POST", "/api/ai/chat", {
        messages: newMessages,
      });

      const data = await res.json();
      let aiContent = data.message || "Не удалось получить ответ.";
      aiContent = aiContent.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      setMessages(prev => [...prev, { role: "assistant", content: aiContent }]);
    } catch (e: any) {
      const msg = String(e.message || "");
      if (msg.startsWith("403:")) {
        setMessages(prev => [...prev, {
          role: "assistant",
          content: "Доступ к ИИ-ассистенту требует активной подписки Про. Перейдите на страницу тарифов для оформления."
        }]);
      } else if (msg.startsWith("429:")) {
        const match = msg.match(/через (\d+ мин\.?)/);
        setMessages(prev => [...prev, {
          role: "assistant",
          content: match ? `Лимит запросов исчерпан. Попробуйте ${match[1]}` : "Слишком много запросов. Попробуйте позже."
        }]);
      } else {
        setMessages(prev => [...prev, {
          role: "assistant",
          content: "Произошла ошибка при обращении к ИИ. Попробуйте ещё раз."
        }]);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const clearChat = () => {
    setMessages([]);
  };

  if (isContextLoading && !dbUser) {
    return (
      <div className="flex items-center justify-center min-h-[70vh] pb-24" data-testid="ai-loading-state">
        <Loader2 size={32} className="animate-spin text-purple-500" />
      </div>
    );
  }

  if (!hasProAccess) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-6 pb-24" data-testid="ai-locked">
        <div className="w-20 h-20 rounded-full bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center mb-6">
          <Lock size={32} className="text-purple-500" />
        </div>
        <h2 className="text-xl font-bold mb-2 text-center">ИИ-ассистент</h2>
        <p className="text-zinc-500 dark:text-zinc-400 text-center mb-6 max-w-sm text-sm">
          Персональный карьерный помощник на базе ИИ доступен на тарифе Про. Поможет с резюме, подготовкой к собеседованиям и карьерными советами.
        </p>
        <Button
          onClick={() => navigate("/plans")}
          className="bg-purple-600 hover:bg-purple-700 text-white gap-2"
          data-testid="button-upgrade-pro"
        >
          <Sparkles size={16} />
          Перейти на Про
          <ArrowRight size={16} />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] pb-20" data-testid="ai-assistant-page">
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-100 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
            <Bot size={18} className="text-white" />
          </div>
          <div>
            <h1 className="text-sm font-semibold">VacaBot AI</h1>
            <p className="text-[10px] text-zinc-400">Карьерный ассистент</p>
          </div>
        </div>
        {messages.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearChat}
            className="text-zinc-400 hover:text-red-500 h-8 w-8 p-0"
            data-testid="button-clear-chat"
          >
            <Trash2 size={16} />
          </Button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 && !isLoading && (
          <div className="flex flex-col items-center justify-center h-full text-center" data-testid="ai-empty-state">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-500/20 to-blue-500/20 flex items-center justify-center mb-4">
              <Sparkles size={28} className="text-purple-500" />
            </div>
            <h2 className="text-lg font-semibold mb-1">Чем могу помочь?</h2>
            <p className="text-zinc-400 text-xs mb-6 max-w-[260px]">
              Задайте вопрос о карьере, резюме или подготовке к собеседованию
            </p>
            <div className="flex flex-col gap-2 w-full max-w-sm">
              {SUGGESTIONS.map((s, i) => (
                <button
                  key={i}
                  onClick={() => sendMessage(s)}
                  className="text-left text-xs px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors text-zinc-600 dark:text-zinc-300"
                  data-testid={`suggestion-${i}`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            data-testid={`message-${msg.role}-${i}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === "user"
                  ? "bg-purple-600 text-white rounded-br-md"
                  : "bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-bl-md"
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-start" data-testid="ai-loading">
            <div className="bg-zinc-100 dark:bg-zinc-800 rounded-2xl rounded-bl-md px-4 py-3 max-w-[85%]">
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="px-4 py-3 border-t border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div className="flex items-end gap-2">
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={e => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
            }}
            onKeyDown={handleKeyDown}
            placeholder="Задайте вопрос..."
            className="flex-1 min-h-[40px] max-h-[120px] resize-none rounded-xl text-sm border-zinc-200 dark:border-zinc-700 focus-visible:ring-purple-500"
            rows={1}
            disabled={isLoading}
            data-testid="input-ai-message"
          />
          <Button
            onClick={() => sendMessage()}
            disabled={!input.trim() || isLoading}
            size="icon"
            className="h-10 w-10 rounded-xl bg-purple-600 hover:bg-purple-700 text-white shrink-0"
            data-testid="button-send-message"
          >
            <Send size={18} />
          </Button>
        </div>
      </div>
    </div>
  );
}
