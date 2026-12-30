// ==========================================================
// SERVICE WORKER
// ==========================================================

const DB_NAME = "push-notification-db";
const DB_VERSION = 2;
const STORE_NAME = "chat-notifications";

// Used by the Web Share Target handler below: when PhonePe/GPay/WhatsApp/
// Gallery shares a screenshot or text into this installed PWA, the browser
// POSTs it here as a page navigation (no Authorization header possible —
// this app's auth is a Bearer token in localStorage, not a cookie). We
// stash the shared payload in IndexedDB and redirect to an authenticated
// page that reads it back and lets the user review/save it normally.
const SHARE_DRAFT_STORE = "payment-share-drafts";
const SHARE_DRAFT_KEY = "latest";

// ==========================================================
// INDEXED DB
// Used to remember grouped chat messages
// ==========================================================

const openDB = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(
      DB_NAME,
      DB_VERSION
    );

    request.onupgradeneeded = () => {
      const db = request.result;

      if (
        !db.objectStoreNames.contains(
          STORE_NAME
        )
      ) {
        db.createObjectStore(STORE_NAME, {
          keyPath: "taskId",
        });
      }

      if (
        !db.objectStoreNames.contains(
          SHARE_DRAFT_STORE
        )
      ) {
        db.createObjectStore(SHARE_DRAFT_STORE, {
          keyPath: "id",
        });
      }
    };

    request.onsuccess = () =>
      resolve(request.result);

    request.onerror = () =>
      reject(request.error);
  });

const getChatNotification = async (taskId) => {
  if (!taskId) return null;

  try {
    const db = await openDB();

    return await new Promise(
      (resolve, reject) => {
        const transaction = db.transaction(
          STORE_NAME,
          "readonly"
        );

        const store =
          transaction.objectStore(
            STORE_NAME
          );

        const request = store.get(
          String(taskId)
        );

        request.onsuccess = () =>
          resolve(request.result || null);

        request.onerror = () =>
          reject(request.error);
      }
    );
  } catch (error) {
    console.error(
      "[SW] IndexedDB read failed:",
      error
    );

    return null;
  }
};

const saveChatNotification = async (data) => {
  try {
    const db = await openDB();

    await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        "readwrite"
      );

      const store =
        transaction.objectStore(
          STORE_NAME
        );

      store.put(data);

      transaction.oncomplete = () =>
        resolve();

      transaction.onerror = () =>
        reject(transaction.error);
    });
  } catch (error) {
    console.error(
      "[SW] IndexedDB save failed:",
      error
    );
  }
};

const deleteChatNotification = async (
  taskId
) => {
  if (!taskId) return;

  try {
    const db = await openDB();

    await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        "readwrite"
      );

      const store =
        transaction.objectStore(
          STORE_NAME
        );

      store.delete(String(taskId));

      transaction.oncomplete = () =>
        resolve();

      transaction.onerror = () =>
        reject(transaction.error);
    });
  } catch (error) {
    console.error(
      "[SW] IndexedDB delete failed:",
      error
    );
  }
};

const saveShareDraft = async (draft) => {
  try {
    const db = await openDB();

    await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        SHARE_DRAFT_STORE,
        "readwrite"
      );

      const store = transaction.objectStore(
        SHARE_DRAFT_STORE
      );

      store.put({ id: SHARE_DRAFT_KEY, ...draft });

      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } catch (error) {
    console.error(
      "[SW] Failed to save shared payment draft:",
      error
    );
  }
};

// ==========================================================
// WEB SHARE TARGET
// Android's share sheet (PhonePe / Google Pay / WhatsApp / Gallery /
// etc.) POSTs the shared image and/or text here because this installed
// PWA's manifest.json declares a share_target pointing at this URL.
// This fetch handler intercepts that POST before it ever reaches the
// network, stores the payload locally, and redirects to the review page.
// Everything else falls through untouched (no event.respondWith call),
// so this can't affect any other request the app makes.
// ==========================================================

const SHARE_TARGET_PATH = "/transactions/share-target";

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (
    event.request.method !== "POST" ||
    url.pathname !== SHARE_TARGET_PATH
  ) {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const formData = await event.request.formData();

        const text = String(formData.get("text") || "").trim();
        const title = String(formData.get("title") || "").trim();
        const sharedUrl = String(formData.get("url") || "").trim();
        const file = formData.get("screenshot");

        const hasFile =
          file &&
          typeof file === "object" &&
          "size" in file &&
          file.size > 0;

        await saveShareDraft({
          text,
          title,
          url: sharedUrl,
          file: hasFile ? file : null,
          fileName: hasFile ? file.name || "" : "",
          fileType: hasFile ? file.type || "" : "",
          createdAt: Date.now(),
        });

        return Response.redirect(
          "/transactions/import?shared=1",
          303
        );
      } catch (error) {
        console.error(
          "[SW] Share target handling failed:",
          error
        );

        return Response.redirect(
          "/transactions/import?shared=error",
          303
        );
      }
    })()
  );
});

// ==========================================================
// PUSH EVENT
// ==========================================================

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let data = {};

      try {
        data = event.data
          ? event.data.json()
          : {};
      } catch {
        data = {
          title: "Reminder",
          body: event.data
            ? event.data.text()
            : "",
        };
      }

      console.log(
        "🔔 PUSH DATA RECEIVED:",
        data
      );

      // ======================================================
      // MEDICINE REMINDER (own branch — separate from chat/task/random)
      // ======================================================
      if (
        data.notificationType === "medicine" ||
        data.notificationType === "medicine-alarm" ||
        data.notificationType === "medicine-congrats"
      ) {
        const isAlarm = data.notificationType === "medicine-alarm";
        const isCongrats = data.notificationType === "medicine-congrats";
        const photoUrl =
          typeof data.avatarUrl === "string" && data.avatarUrl.trim()
            ? data.avatarUrl.trim()
            : "/icon-192.png";

        await self.registration.showNotification(
          isCongrats ? (data.title || "🎉 All Done for Today!") : (data.title || "💊 Medicine Time!"),
          {
            body: data.body || "",
            icon: photoUrl,
            image: isCongrats ? undefined : photoUrl,
            badge: "/icon-192.png",
            tag: isCongrats ? (data.tag || "medicine-congrats") : (data.tag || `medicine-${data.logId || Date.now()}`),
            renotify: isAlarm,
            // Alarm mode stays on screen (with a stronger vibrate) until
            // the user actually taps Taken/Snooze/Skip — the closest a
            // web push notification can get to "ringing like an alarm".
            requireInteraction: isAlarm,
            vibrate: isAlarm ? [400, 200, 400, 200, 400, 200, 400] : isCongrats ? [100, 50, 100] : [200],
            actions: isCongrats
              ? []
              : [
                  { action: "medicine-taken", title: "Taken ✅" },
                  { action: "medicine-snooze", title: "Snooze 10m" },
                  { action: "medicine-skip", title: "Skip" },
                ],
            data: {
              url: data.url || "/medicine-reminders",
              notificationType: data.notificationType,
              logId: data.logId || "",
            },
          }
        );

        return;
      }

      // ======================================================
      // RANDOM / GENERAL NOTIFICATION
      // ======================================================

      if (
        data.notificationType !== "chat" &&
        data.notificationType !== "task"
      ) {
        const title = String(
          data.title || "❤️ A Reminder"
        ).trim();

        const body = String(
          data.body || ""
        ).trim();

        const avatarUrl =
          typeof data.avatarUrl ===
            "string" &&
          data.avatarUrl.trim()
            ? data.avatarUrl.trim()
            : "/icon-192.png";

        const notificationOptions = {
          body,

          icon: avatarUrl,

          image: avatarUrl,

          badge: "/icon-192.png",

          // Every random notification is separate
          tag:
            data.tag ||
            `random-${Date.now()}`,

          renotify: false,

          requireInteraction: false,

          data: {
            url: data.url || "/",

            avatarUrl,

            notificationType:
              data.notificationType ||
              "random",
          },
        };

        console.log(
          "📢 RANDOM NOTIFICATION:",
          notificationOptions
        );

        await self.registration.showNotification(
          title,
          notificationOptions
        );

        return;
      }

      // ======================================================
      // CHAT / TASK NOTIFICATION
      // ======================================================

     // ======================================================
// CHAT / TASK NOTIFICATION
// ======================================================

const taskId = String(
  data.taskId || ""
).trim();

if (!taskId) {
  await self.registration.showNotification(
    data.title || "New notification",
    {
      body: data.body || "",

      icon:
        data.avatarUrl ||
        "/icon-192.png",

      image:
        data.avatarUrl ||
        "/icon-192.png",

      badge: "/icon-192.png",

      tag:
        data.tag ||
        `notification-${Date.now()}`,

      renotify: true,

      requireInteraction: false,

      data: {
        url: data.url || "/",
      },
    }
  );

  return;
}

// ======================================================
// GROUP CHAT NOTIFICATIONS
// ======================================================

// IMPORTANT:
// Do NOT suppress native notification when app is open.
// Notification will always be visible.

const existing =
  await getChatNotification(taskId);

const incomingMessage = String(
  data.body || ""
).trim();

let messages = Array.isArray(
  existing?.messages
)
  ? existing.messages
  : [];

// ======================================================
// ADD LATEST MESSAGE
// ======================================================

if (incomingMessage) {
  messages.push({
    text: incomingMessage,

    createdAt:
      new Date().toISOString(),
  });
}

// Keep only latest 5 messages
messages = messages.slice(-5);

// ======================================================
// SENDER
// ======================================================

const senderName =
  data.senderName ||
  existing?.senderName ||
  data.title ||
  "New Message";

// ======================================================
// AVATAR
// ======================================================

const avatarUrl =
  typeof data.avatarUrl === "string" &&
  data.avatarUrl.trim()
    ? data.avatarUrl.trim()
    : existing?.avatarUrl ||
      "/icon-192.png";

// ======================================================
// SAVE GROUP
// ======================================================

const notificationData = {
  taskId,

  senderName,

  avatarUrl,

  messages,

  url:
    data.url ||
    `/tasks?open=${taskId}`,

  senderId:
    data.senderId ||
    existing?.senderId ||
    "",

  updatedAt:
    new Date().toISOString(),
};

await saveChatNotification(
  notificationData
);

// ======================================================
// BODY
// ======================================================

const messageCount =
  messages.length;

let body = "";

if (messageCount === 1) {
  body =
    messages[0]?.text ||
    "New message";
} else {
  body =
    `${messageCount} new messages\n` +
    messages
      .slice(-3)
      .map(
        (item) =>
          `• ${item.text}`
      )
      .join("\n");
}

// ======================================================
// NATIVE NOTIFICATION
// ======================================================

const notificationOptions = {
  body,

  icon: avatarUrl,

  image: avatarUrl,

  badge: "/icon-192.png",

  // Same task = same notification
  tag: `chat-${taskId}`,

  // Update existing notification
  renotify: true,

  requireInteraction: false,

  data: {
    url:
      data.url ||
      `/tasks?open=${taskId}`,

    taskId,

    notificationType:
      "chat",

    senderId:
      data.senderId ||
      existing?.senderId ||
      "",

    senderName,

    avatarUrl,
  },

  actions: [
    {
      action: "reply",
      title: "Reply",
    },
    {
      action: "show",
      title: "Show",
    },
    {
      action: "block",
      title: "Block",
    },
  ],
};

console.log(
  "📢 GROUPED CHAT NOTIFICATION:",
  notificationOptions
);

await self.registration.showNotification(
  senderName,
  notificationOptions
);
    })()
  );
});

// ==========================================================
// NOTIFICATION CLICK
// ==========================================================

self.addEventListener(
  "notificationclick",
  (event) => {
    event.notification.close();

    event.waitUntil(
      (async () => {
        const notification =
          event.notification;

        const data =
          notification.data || {};

        const action =
          event.action || "show";

        const taskId =
          data.taskId || "";

        let url =
          data.url || "/";

        // ====================================================
        // MEDICINE ACTIONS — can't call the API directly from here
        // (auth is a Bearer token in localStorage, not reachable from
        // a service worker), so navigate to the page with the intended
        // action in the query string; the page performs the real call
        // on load, same pattern as the chat "block" action below.
        // ====================================================

        if (
          action === "medicine-taken" ||
          action === "medicine-snooze" ||
          action === "medicine-skip"
        ) {
          const doseAction = action.replace(
            "medicine-",
            ""
          );

          url = `/medicine-reminders?action=${doseAction}&log=${encodeURIComponent(
            data.logId || ""
          )}`;
        } else if (
          (data.notificationType === "medicine" ||
            data.notificationType === "medicine-alarm") &&
          data.logId
        ) {
          // Plain tap on the notification body (no action button) —
          // reopen the full-screen alarm for this exact dose instead of
          // just landing on the plain Today list.
          url = `/medicine-reminders?openAlarm=${encodeURIComponent(
            data.logId
          )}`;
        }

        // ====================================================
        // REPLY
        // ====================================================

        if (action === "reply") {
          if (taskId) {
            url =
              `/tasks?open=${encodeURIComponent(
                taskId
              )}&reply=1`;
          }
        }

        // ====================================================
        // SHOW
        // ====================================================

        else if (action === "show") {
          if (taskId) {
            url =
              `/tasks?open=${encodeURIComponent(
                taskId
              )}`;
          }
        }

        // ====================================================
        // BLOCK
        // ====================================================

        else if (action === "block") {
          if (taskId) {
            url =
              `/tasks?open=${encodeURIComponent(
                taskId
              )}&block=1`;
          }
        }

        // ====================================================
        // OPEN / FOCUS APP
        // ====================================================

        const clientList =
          await clients.matchAll({
            type: "window",
            includeUncontrolled: true,
          });

        for (const client of clientList) {
          if ("focus" in client) {
            await client.focus();

            if (
              "navigate" in client
            ) {
              return client.navigate(
                url
              );
            }

            return client;
          }
        }

        // ====================================================
        // NO OPEN WINDOW
        // ====================================================

        if (clients.openWindow) {
          return clients.openWindow(
            url
          );
        }

        return undefined;
      })()
    );
  }
);

// ==========================================================
// NOTIFICATION CLOSE
// ==========================================================

self.addEventListener(
  "notificationclose",
  (event) => {
    const data =
      event.notification?.data || {};

    // We intentionally DO NOT delete
    // grouped chat history here.
    //
    // Next message will continue the
    // same grouped notification.
  }
);