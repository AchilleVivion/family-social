"use client";

import { useEffect } from "react";
import { restorePhonePush } from "@/lib/push/restore";

export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker
      .register("/sw.js")
      .then(() => restorePhonePush())
      .catch(() => {
        // The site still works in a normal tab if the worker cannot register.
      });
  }, []);
  return null;
}
