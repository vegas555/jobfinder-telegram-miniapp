import { Switch, Route } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TelegramProvider, useTelegramContext } from "@/lib/telegram-context";
import { isAdminTelegramUser } from "@/lib/telegram-context";
import { Header } from "@/components/Header";
import { BottomNav } from "@/components/BottomNav";
import Home from "@/pages/Home";
import Vacancies from "@/pages/Vacancies";
import VacancyDetail from "@/pages/VacancyDetail";
import Plans from "@/pages/Plans";
import Profile from "@/pages/Profile";
import Saved from "@/pages/Saved";
import Admin from "@/pages/Admin";
import AIAssistant from "@/pages/AIAssistant";
import NotFound from "@/pages/not-found";

function MaintenanceOverlay() {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-zinc-950 text-white px-6 text-center">
      <div className="text-6xl mb-6">🔧</div>
      <h1 className="text-2xl font-bold mb-3">Технические работы</h1>
      <p className="text-zinc-300 text-base leading-relaxed max-w-sm">
        The bot is temporarily undergoing maintenance
      </p>
      <p className="text-zinc-400 text-sm mt-2 max-w-sm">
        Бот временно на технических работах
      </p>
      <p className="text-zinc-600 text-xs mt-8">
        Пожалуйста, попробуйте позже
      </p>
    </div>
  );
}

function Router() {
  const { dbUser } = useTelegramContext();
  const { data: maintenance } = useQuery<{ enabled: boolean; message: string }>({
    queryKey: ["/api/maintenance"],
    queryFn: () => fetch("/api/maintenance").then(r => r.json()),
    refetchInterval: 90000,
    staleTime: 60000,
  });

  const isAdmin = isAdminTelegramUser(undefined, dbUser);
  const maintenanceActive = maintenance?.enabled && !isAdmin;

  if (maintenanceActive) {
    return <MaintenanceOverlay />;
  }

  return (
    <div className="relative min-h-screen">
      <Header />
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/vacancies" component={Vacancies} />
        <Route path="/vacancy/:id" component={VacancyDetail} />
        <Route path="/plans" component={Plans} />
        <Route path="/profile" component={Profile} />
        <Route path="/saved" component={Saved} />
        <Route path="/ai" component={AIAssistant} />
        <Route path="/admin" component={Admin} />
        <Route component={NotFound} />
      </Switch>
      <BottomNav />
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <TelegramProvider>
          <Toaster />
          <Router />
        </TelegramProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
