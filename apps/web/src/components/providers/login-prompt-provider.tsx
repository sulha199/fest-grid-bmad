"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "@/i18n/navigation";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuthSession } from "@/components/providers/auth-session-provider";
import { LoginContent } from "@/app/[locale]/login/login-content";
import { waitUntilConsentSettled } from "@/lib/state/consent-gate-store";

interface LoginPromptContextType {
  /**
   * Asks a signed-out visitor to sign in without leaving the page (Google in a popup window). Resolves `true` once there is a session
   * (without a prompt when there already is one), `false` when the visitor closes the prompt, leaves the page or sign-in fails. Never resolves
   * while the prompt is open. Callers asking while it is open share that prompt and its answer. After a sign-in the active queries are
   * refetched before it resolves, so what the caller shows next already belongs to the signed-in user. It also waits until the consent screen
   * (Story 17.1a) is answered, and resolves `false` when the visitor signs out from that screen.
   */
  requestLogin: () => Promise<boolean>;
}

/** Outside a provider (a unit test of one page) a request is simply refused. */
const LoginPromptContext = createContext<LoginPromptContextType>({ requestLogin: async () => false });

export function LoginPromptProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Auth");
  const { session } = useAuthSession();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const pending = useRef<{ promise: Promise<boolean>; resolve: (signedIn: boolean) => void; pathname: string | null } | null>(null);
  // The path of the render that is on screen: a page that asks from its own mount effect already sees the new one.
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  // The element that asked (the location button, a heart) and whether the prompt ended in a sign-in: Radix would hand focus back to
  // whatever it remembers, which after a click on a button inside a drawer is often `body`.
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const signedInRef = useRef(false);

  const settle = useCallback(
    (signedIn: boolean) => {
      const request = pending.current;
      pending.current = null;
      setOpen(false);
      if (!request) return;
      signedInRef.current = signedIn;
      if (!signedIn) {
        request.resolve(false);
        return;
      }
      // A visitor who left the page during the refetch gets `false`: what they asked for belonged to that page.
      // Story 17.1a (AC 10a): the follow-up of the prompt (the location popup, the add-to-calendar dialog) opens only after the consent screen is
      // answered, never behind it. A failed or idle gate does not wait; "Sign out" on the screen resolves `false`. The wait is on a signal, not a
      // timer: the gate reads `idle` until it has seen the new session, so `afterSignIn` does not end before the gate has asserted a phase for it.
      void queryClient
        .invalidateQueries()
        .then(() => waitUntilConsentSettled({ afterSignIn: true }))
        .then(
          (settled) => request.resolve(settled && pathnameRef.current === request.pathname),
          () => request.resolve(false),
        );
    },
    [queryClient],
  );

  const requestLogin = useCallback(() => {
    // Signed in already: the follow-up still never opens behind the consent screen (Story 17.1a, AC 10a).
    if (session) {
      const askedOn = pathnameRef.current;
      return waitUntilConsentSettled().then((settled) => settled && pathnameRef.current === askedOn);
    }
    if (pending.current) {
      if (pending.current.pathname === pathnameRef.current) return pending.current.promise;
      // The next page's effects run before the one below: end the old page's request here, or the new page would share its `false`.
      settle(false);
    }
    returnFocusTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    signedInRef.current = false;
    let resolve: (signedIn: boolean) => void = () => undefined;
    const promise = new Promise<boolean>((done) => {
      resolve = done;
    });
    pending.current = { promise, resolve, pathname: pathnameRef.current };
    setOpen(true);
    return promise;
  }, [session, settle]);

  // A session that appears while the prompt is open (a sign-in finished in another tab) closes it as a success.
  useEffect(() => {
    if (open && session) settle(true);
  }, [open, session, settle]);

  // Leaving the page (browser back) closes the prompt: it belonged to the page that asked.
  useEffect(() => {
    if (pending.current && pending.current.pathname !== pathname) settle(false);
  }, [pathname, settle]);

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
