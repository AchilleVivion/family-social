"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePreferences } from "@/components/preferences";
import {
  isIosDevice,
  isStandaloneDisplay,
  urlBase64ToUint8Array,
} from "@/lib/push/browser";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type NoticeStatus =
  | "loading"
  | "unsupported"
  | "needs-home-screen"
  | "unconfigured"
  | "off"
  | "on"
  | "blocked"
  | "error";

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

function subscribeToDisplayMode(onStoreChange: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onStoreChange);
  window.addEventListener("appinstalled", onStoreChange);
  return () => {
    media.removeEventListener("change", onStoreChange);
    window.removeEventListener("appinstalled", onStoreChange);
  };
}

function emptySubscribe() {
  return () => undefined;
}

export function PhoneInstallSettings() {
  const { t } = usePreferences();
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);
  const [installResult, setInstallResult] = useState<string | null>(null);
  const [installedHere, setInstalledHere] = useState(false);
  const standalone = useSyncExternalStore(
    subscribeToDisplayMode,
    isStandaloneDisplay,
    () => false,
  );
  const ios = useSyncExternalStore(emptySubscribe, isIosDevice, () => false);
  const onHomeScreen = standalone || installedHere;

  useEffect(() => {
    function onPrompt(event: Event) {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    }
    function onInstalled() {
      setInstallEvent(null);
      setInstalledHere(true);
      setInstallResult(t("installAccepted"));
    }
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [t]);

  async function install() {
    if (!installEvent) return;
    setInstalling(true);
    setInstallResult(null);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      setInstallEvent(null);
      setInstallResult(choice.outcome === "accepted" ? t("installAccepted") : t("installDismissed"));
      if (choice.outcome === "accepted") setInstalledHere(true);
    } catch {
      setInstallResult(t("installFailed"));
    } finally {
      setInstalling(false);
    }
  }

  return (
    <section className="phone-settings" data-testid="phone-install">
      <h2>{t("homeScreenTitle")}</h2>
      {onHomeScreen ? (
        <p className="muted">{t("alreadyOnHomeScreen")}</p>
      ) : (
        <>
          <p className="muted">{t("homeScreenHelp")}</p>
          {ios ? <p data-testid="ios-install-help">{t("iosInstallHelp")}</p> : null}
          {installEvent ? (
            <button
              type="button"
              data-testid="install-app"
              disabled={installing}
              onClick={() => void install()}
            >
              {installing ? t("installingApp") : t("installApp")}
            </button>
          ) : !ios ? (
            <p className="muted" data-testid="android-install-help">
              {t("androidInstallHelp")}
            </p>
          ) : null}
          {installing ? (
            <p className="muted" role="status">
              {t("installingApp")}
            </p>
          ) : null}
          {installResult ? (
            <p role="status" data-testid="install-result">
              {installResult}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

export function PhoneNotificationSettings() {
  const { t } = usePreferences();
  const [status, setStatus] = useState<NoticeStatus>("loading");
  const [pending, setPending] = useState<"on" | "off" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      await Promise.resolve();
      const ios = isIosDevice();
      const standalone = isStandaloneDisplay();
      if (ios && !standalone) {
        if (!cancelled) setStatus("needs-home-screen");
        return;
      }
      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        if (!cancelled) setStatus("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setStatus("blocked");
        return;
      }
      try {
        const data = await readJson<{ configured: boolean; subscribed: boolean }>(
          await fetch("/api/push/status", { cache: "no-store" }),
        );
        if (cancelled) return;
        if (!data.configured) {
          setStatus("unconfigured");
          return;
        }
        setStatus(data.subscribed && Notification.permission === "granted" ? "on" : "off");
      } catch {
        if (!cancelled) setStatus("error");
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    setPending("on");
    setError(null);
    try {
      const vapid = await readJson<{ configured: boolean; publicKey: string | null }>(
        await fetch("/api/push/vapid", { cache: "no-store" }),
      );
      if (!vapid.configured || !vapid.publicKey) {
        setStatus("unconfigured");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "blocked" : "off");
        return;
      }
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
      });
      const json = subscription.toJSON();
      await readJson(
        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            endpoint: json.endpoint,
            keys: json.keys,
          }),
        }),
      );
      setStatus("on");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("couldNotEnableNotifications"));
      setStatus("error");
    } finally {
      setPending(null);
    }
  }

  async function disable() {
    setPending("off");
    setError(null);
    try {
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await readJson(
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ endpoint: subscription.endpoint }),
          }),
        );
        await subscription.unsubscribe();
      }
      setStatus("off");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("couldNotDisableNotifications"));
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="phone-settings" data-testid="phone-notifications">
      <h2>{t("phoneNotificationsTitle")}</h2>
      {status === "loading" ? (
        <div className="list-placeholder" data-testid="notifications-loading" aria-busy="true" aria-live="polite">
          <p className="muted">{t("checkingPhoneNotifications")}</p>
          <div className="moment-skeleton compact" />
        </div>
      ) : null}
      {status === "needs-home-screen" ? (
        <p data-testid="ios-notifications-help">{t("iosNotificationsNeedHomeScreen")}</p>
      ) : null}
      {status === "unsupported" ? <p className="muted">{t("notificationsUnsupported")}</p> : null}
      {status === "unconfigured" ? <p className="muted">{t("notificationsUnconfigured")}</p> : null}
      {status === "blocked" ? <p className="muted">{t("notificationsBlocked")}</p> : null}
      {status === "error" && !error ? <p className="muted">{t("couldNotCheckNotifications")}</p> : null}
      {status === "on" ? <p data-testid="notifications-on">{t("notificationsOn")}</p> : null}
      {status === "off" ? <p className="muted">{t("notificationsOffHelp")}</p> : null}
      {status === "off" || status === "error" ? (
        <button
          type="button"
          data-testid="enable-notifications"
          disabled={pending !== null}
          onClick={() => void enable()}
        >
          {pending === "on" ? t("turningOnNotifications") : t("enableNotifications")}
        </button>
      ) : null}
      {status === "on" ? (
        <button
          type="button"
          data-testid="disable-notifications"
          disabled={pending !== null}
          onClick={() => void disable()}
        >
          {pending === "off" ? t("turningOffNotifications") : t("disableNotifications")}
        </button>
      ) : null}
      {pending ? (
        <p className="muted" role="status" data-testid="notifications-pending">
          {pending === "on" ? t("turningOnNotifications") : t("turningOffNotifications")}
        </p>
      ) : null}
      {error ? (
        <p className="login-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
