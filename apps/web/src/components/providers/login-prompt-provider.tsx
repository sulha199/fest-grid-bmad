"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuthSession } from "@/components/providers/auth-session-provider";
import { LoginContent } from "@/app/[locale]/login/login-content";

interface LoginPromptContextType {
  /**
   * Asks a signed-out visitor to sign in without leaving the page (Google in a popup window). Resolves `true` once there is a session
   * (at once when there already is one), `false` when the visitor closes the prompt or sign-in fails. Never resolves while the prompt is open.
   */
  requestLogin: () => Promise<boolean>;
}

/** Outside a provider (a unit test of one page) a request is simply refused. */
const LoginPromptContext = createContext<LoginPromptContextType>({ requestLogin: async () => false });

export function LoginPromptProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Auth");
  const { session } = useAuthSession();
  const [open, setOpen] = useState(false);
  const resolver = useRef<((signedIn: boolean) => void) | null>(null);
  // The element that asked (the location button, a heart) and whether the prompt ended in a sign-in: Radix would hand focus back to
  // whatever it remembers, which after a click on a button inside a drawer is often `body`.
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const signedInRef = useRef(false);

  const settle = useCallback((signedIn: boolean) => {
    signedInRef.current = signedIn;
    resolver.current?.(signedIn);
    resolver.current = null;
    setOpen(false);
  }, []);

  const requestLogin = useCallback(() => {
    if (session) return Promise.resolve(true);
    resolver.current?.(false);
    returnFocusTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    signedInRef.current = false;
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, [session]);

  // A session that appears while the prompt is open (a sign-in finished in another tab) closes it as a success.
  useEffect(() => {
    if (open && session) settle(true);
  }, [open, session, settle]);

  const value = useMemo(() => ({ requestLogin }), [requestLogin]);

  return (
    <LoginPromptContext.Provider value={value}>
      {children}
      <Dialog open={open} onOpenChange={(next) => !next && settle(false)}>
        <DialogContent
          className="sm:max-w-md p-0 overflow-hidden"
          data-testid="login-prompt"
          onCloseAutoFocus={(event) => {
            // After a sign-in the caller moves on (the location popup opens and takes focus); otherwise focus goes back to who asked.
            event.preventDefault();
            const target = returnFocusTo.current;
            if (!signedInRef.current && target?.isConnected) target.focus();
          }}
        >
          <DialogTitle className="sr-only">{t("heading")}</DialogTitle>
          <DialogDescription className="sr-only">{t("copy")}</DialogDescription>
          <LoginContent variant="dialog" onSignedIn={() => settle(true)} />
        </DialogContent>
      </Dialog>
    </LoginPromptContext.Provider>
  );
}

export function useLoginPrompt(): LoginPromptContextType {
  return useContext(LoginPromptContext);
}
