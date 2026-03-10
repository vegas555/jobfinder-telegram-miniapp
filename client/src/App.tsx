import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TelegramProvider } from "@/lib/telegram-context";
import { BottomNav } from "@/components/BottomNav";
import Home from "@/pages/Home";
import Vacancies from "@/pages/Vacancies";
import VacancyDetail from "@/pages/VacancyDetail";
import Plans from "@/pages/Plans";
import Profile from "@/pages/Profile";
import Saved from "@/pages/Saved";
import NotFound from "@/pages/not-found";

function Router() {
  return (
    <div className="relative min-h-screen">
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/vacancies" component={Vacancies} />
        <Route path="/vacancy/:id" component={VacancyDetail} />
        <Route path="/plans" component={Plans} />
        <Route path="/profile" component={Profile} />
        <Route path="/saved" component={Saved} />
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
