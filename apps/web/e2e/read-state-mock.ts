import type { Page } from "@playwright/test";

type Notice = { id: string; kind: string; title: string; preview: string; createdAt: string };
type InboxItem = {
  chatId: string;
  conversationName: string;
  messageId: string;
  author: string;
  preview: string;
  createdAt: string;
  mine: boolean;
};

export type ReadStateMock = {
  delayMs: number;
  fail: boolean;
  baselineAt: string;
  notificationsOpenedAt: string;
  chats: Record<string, string>;
};

function isGroupNotice(kind: string) {
  return kind === "invite" || kind === "moment";
}

export async function mockReadState(
  page: Page,
  sources: {
    notices?: () => Notice[];
    inbox?: () => InboxItem[];
  } = {},
): Promise<ReadStateMock> {
  const now = new Date().toISOString();
  const mock: ReadStateMock = {
    delayMs: 0,
    fail: false,
    baselineAt: now,
    notificationsOpenedAt: now,
    chats: {},
  };

  function openedAt(chatId: string) {
    return mock.chats[chatId] || mock.baselineAt;
  }

  function unread() {
    const notices = sources.notices?.() ?? [];
    const inbox = sources.inbox?.() ?? [];
    const chats: Record<string, number> = {};
    for (const item of inbox) {
      if (!item.mine && item.createdAt > openedAt(item.chatId)) chats[item.chatId] = 1;
    }
    const messages = Object.values(chats).reduce((sum, count) => sum + count, 0);
    const groupMessages = Object.entries(chats)
      .filter(([chatId]) => chatId.startsWith("group:"))
      .reduce((sum, [, count]) => sum + count, 0);
    const notifications = notices.filter(
      (notice) => notice.createdAt > mock.notificationsOpenedAt,
    ).length;
    const groupNotices = notices.filter(
      (notice) => isGroupNotice(notice.kind) && notice.createdAt > mock.notificationsOpenedAt,
    ).length;
    return {
      notifications,
      messages,
      groups: groupNotices + groupMessages,
      chats,
    };
  }

  await page.route("**/api/family/read-state", async (route) => {
    if (mock.delayMs) await new Promise((resolve) => setTimeout(resolve, mock.delayMs));
    if (mock.fail && route.request().method() === "POST") {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "Could not save read state." }),
      });
      return;
    }
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as {
        target?: string;
        chat?: string;
        openedAt?: string;
      };
      const opened = body.openedAt || new Date().toISOString();
      if (body.target === "notifications") mock.notificationsOpenedAt = opened;
      if (body.target === "chat" && body.chat) mock.chats[body.chat] = opened;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        cursors: {
          baselineAt: mock.baselineAt,
          notificationsOpenedAt: mock.notificationsOpenedAt,
          chats: mock.chats,
        },
        unread: unread(),
        blockers: [],
      }),
    });
  });

  return mock;
}
