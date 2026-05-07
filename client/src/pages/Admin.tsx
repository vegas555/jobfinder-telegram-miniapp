import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTelegramContext } from "@/lib/telegram-context";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiRequest } from "@/lib/queryClient";
import { CATEGORIES } from "@shared/schema";
import { isAdminTelegramUser } from "@/lib/telegram-context";

const vacancySchema = z.object({
  title: z.string().min(3, "Title required"),
  company: z.string().min(2, "Company required"),
  category: z.string().min(1, "Category required"),
  location: z.string().min(2, "Location required"),
  salary: z.string().optional(),
  experience: z.string().optional(),
  description: z.string().optional(),
  requirements: z.string().optional(),
  contactEmail: z.string().email().optional().or(z.literal("")),
  contactTelegram: z.string().optional(),
  isRemote: z.boolean().default(false),
  isPremium: z.boolean().default(false),
});

type VacancyFormData = z.infer<typeof vacancySchema>;

export default function Admin() {
  const { dbUser } = useTelegramContext();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<VacancyFormData>({
    resolver: zodResolver(vacancySchema),
    defaultValues: {
      isRemote: false,
      isPremium: true,
    },
  });

  const createVacancy = useMutation({
    mutationFn: async (data: VacancyFormData) => {
      return apiRequest("POST", "/api/vacancies", {
        telegramId: dbUser?.telegramId,
        ...data,
        salary: data.salary || null,
        experience: data.experience || "не указан",
        description: data.description || "",
        requirements: data.requirements || "",
        contactEmail: data.contactEmail || null,
        contactTelegram: data.contactTelegram || null,
      });
    },
    onSuccess: () => {
      toast({
        title: "✅ Вакансия создана!",
        description: "Новая вакансия добавлена в базу.",
      });
      form.reset();
    },
    onError: (error: any) => {
      toast({
        title: "❌ Ошибка",
        description: error.message || "Не удалось создать вакансию",
        variant: "destructive",
      });
    },
  });

  if (!isAdminTelegramUser(undefined, dbUser)) {
    return (
      <div className="p-6 text-center">
        <p className="text-red-500 font-semibold">❌ Доступ запрещён</p>
        <p className="text-sm text-gray-600 mt-2">Только администраторы могут добавлять вакансии</p>
      </div>
    );
  }

  return (
    <div className="p-4 pb-24 max-w-2xl mx-auto">
      <Card>
        <CardHeader>
          <CardTitle>➕ Добавить вакансию</CardTitle>
          <CardDescription>Заполните форму для создания новой вакансии</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit((data) => createVacancy.mutate(data))} className="space-y-4">
              {/* Title */}
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Должность *</FormLabel>
                    <FormControl>
                      <Input placeholder="Senior React Developer" {...field} data-testid="input-title" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Company */}
              <FormField
                control={form.control}
                name="company"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Компания *</FormLabel>
                    <FormControl>
                      <Input placeholder="TechCorp Global" {...field} data-testid="input-company" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Category */}
              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Категория *</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger data-testid="select-category">
                          <SelectValue placeholder="Выберите категорию" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CATEGORIES.map(({ id, label }) => (
                          <SelectItem key={id} value={id}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Location */}
              <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Локация *</FormLabel>
                    <FormControl>
                      <Input placeholder="Москва" {...field} data-testid="input-location" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Is Remote */}
              <FormField
                control={form.control}
                name="isRemote"
                render={({ field }) => (
                  <FormItem className="flex items-center space-x-2">
                    <input
                      type="checkbox"
                      checked={field.value}
                      onChange={field.onChange}
                      data-testid="checkbox-remote"
                      className="w-4 h-4"
                    />
                    <FormLabel className="m-0 cursor-pointer">Удалённо</FormLabel>
                  </FormItem>
                )}
              />

              {/* Salary */}
              <FormField
                control={form.control}
                name="salary"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Зарплата</FormLabel>
                    <FormControl>
                      <Input placeholder="250 000 – 350 000 ₽" {...field} data-testid="input-salary" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Experience */}
              <FormField
                control={form.control}
                name="experience"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Опыт</FormLabel>
                    <FormControl>
                      <Input placeholder="3–5 лет" {...field} data-testid="input-experience" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Description */}
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Описание</FormLabel>
                    <FormControl>
                      <Textarea placeholder="Описание должности..." {...field} data-testid="textarea-description" rows={3} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Requirements */}
              <FormField
                control={form.control}
                name="requirements"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Требования</FormLabel>
                    <FormControl>
                      <Textarea placeholder="React, TypeScript, опыт..." {...field} data-testid="textarea-requirements" rows={3} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Contact Email */}
              <FormField
                control={form.control}
                name="contactEmail"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email контакт</FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="hr@company.com" {...field} data-testid="input-email" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Contact Telegram */}
              <FormField
                control={form.control}
                name="contactTelegram"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Telegram контакт</FormLabel>
                    <FormControl>
                      <Input placeholder="@company_hr" {...field} data-testid="input-telegram" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Is Premium */}
              <FormField
                control={form.control}
                name="isPremium"
                render={({ field }) => (
                  <FormItem className="flex items-center space-x-2">
                    <input
                      type="checkbox"
                      checked={field.value}
                      onChange={field.onChange}
                      data-testid="checkbox-premium"
                      className="w-4 h-4"
                    />
                    <FormLabel className="m-0 cursor-pointer">Платная вакансия (видна только на платных тарифах)</FormLabel>
                  </FormItem>
                )}
              />

              <Button
                type="submit"
                disabled={createVacancy.isPending}
                className="w-full"
                data-testid="button-submit"
              >
                {createVacancy.isPending ? "⏳ Сохранение..." : "✅ Добавить вакансию"}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
