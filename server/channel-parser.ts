import { storage } from "./storage";
import { checkSpam, isVacancyPost, extractVacancyData, detectCategory } from "./spam-filter";
import { notifyProUsers } from "./bot";
import type { InsertVacancy, Channel } from "@shared/schema";

export interface ParseResult {
  total: number;
  vacancies: number;
  spam: number;
  skipped: number;
}

export async function parseChannelMessage(
  channelId: string,
  messageId: number,
  messageText: string,
  skipNotify: boolean = false,
  messageAuthor?: string | null,
): Promise<{ created: boolean; isSpam: boolean; reason?: string }> {
  const existing = await storage.getParsedMessage(channelId, messageId);
  if (existing) {
    return { created: false, isSpam: existing.isSpam ?? false, reason: "Уже обработано" };
  }

  const spamResult = checkSpam(messageText);

  if (spamResult.isSpam) {
    await storage.createParsedMessage({
      channelId,
      messageId,
      rawText: messageText,
      isSpam: true,
      spamReason: spamResult.reason,
      vacancyId: null,
    });

    await storage.incrementChannelParsedCount(channelId);
    await storage.incrementChannelSpamCount(channelId);
    await storage.updateChannelLastMessageId(channelId, messageId);
    return { created: false, isSpam: true, reason: spamResult.reason || undefined };
  }

  if (!isVacancyPost(messageText)) {
    await storage.createParsedMessage({
      channelId,
      messageId,
      rawText: messageText,
      isSpam: false,
      spamReason: null,
      vacancyId: null,
    });
    await storage.incrementChannelParsedCount(channelId);
    await storage.updateChannelLastMessageId(channelId, messageId);
    return { created: false, isSpam: false, reason: "Не вакансия" };
  }

  const data = extractVacancyData(messageText);
  const category = detectCategory(messageText);

  const isDuplicate = await storage.checkDuplicateVacancy(data.title, data.company);
  if (isDuplicate) {
    await storage.createParsedMessage({
      channelId,
      messageId,
      rawText: messageText,
      isSpam: false,
      spamReason: null,
      vacancyId: null,
    });
    await storage.incrementChannelParsedCount(channelId);
    await storage.updateChannelLastMessageId(channelId, messageId);
    return { created: false, isSpam: false, reason: "Дубликат" };
  }

  // If no contacts found in text, use message author as contactTelegram
  let contactTelegram = data.contactTelegram;
  if (!contactTelegram && messageAuthor) {
    contactTelegram = messageAuthor.startsWith("@") ? messageAuthor : `@${messageAuthor}`;
  }

  const vacancy = await storage.createVacancy({
    title: data.title,
    company: data.company,
    location: data.location,
    salary: data.salary,
    category,
    employment: data.employment,
    experience: data.experience,
    description: data.description,
    requirements: data.requirements,
    contactEmail: data.contactEmail,
    contactTelegram,
    isRemote: data.isRemote,
    isPremium: false,
    isActive: true,
    sourceChannel: channelId,
    sourceMessageId: messageId,
  });

  await storage.createParsedMessage({
    channelId,
    messageId,
    rawText: messageText,
    isSpam: false,
    spamReason: null,
    vacancyId: vacancy.id,
  });

  await storage.incrementChannelParsedCount(channelId);
  await storage.updateChannelLastMessageId(channelId, messageId);

  if (!skipNotify) {
    notifyProUsers(vacancy).catch(e => console.error("[Parser] notifyProUsers error:", e));
  }

  return { created: true, isSpam: false };
}

export async function processIncomingMessage(
  channelId: string,
  channelName: string,
  channelUsername: string | null,
  messageId: number,
  messageText: string,
  skipNotify: boolean = false,
  messageAuthor?: string | null,
): Promise<{ created: boolean; isSpam: boolean; reason?: string }> {
  let channel = await storage.getChannelById(channelId);
  if (!channel) {
    channel = await storage.createChannel({
      channelId,
      channelName,
      channelUsername,
      category: "other",
      isActive: true,
      lastParsedMessageId: 0,
    });
  }

  if (!channel.isActive) {
    return { created: false, isSpam: false, reason: "Канал отключён" };
  }

  return parseChannelMessage(channelId, messageId, messageText, skipNotify, messageAuthor);
}

export async function getParsingStats(): Promise<{
  totalChannels: number;
  activeChannels: number;
  totalParsed: number;
  totalSpam: number;
  totalVacancies: number;
}> {
  const allChannels = await storage.getAllChannels();
  const activeChannels = allChannels.filter(c => c.isActive);
  const totalParsed = allChannels.reduce((sum, c) => sum + (c.totalParsed || 0), 0);
  const totalSpam = allChannels.reduce((sum, c) => sum + (c.totalSpamFiltered || 0), 0);

  return {
    totalChannels: allChannels.length,
    activeChannels: activeChannels.length,
    totalParsed,
    totalSpam,
    totalVacancies: totalParsed - totalSpam,
  };
}
