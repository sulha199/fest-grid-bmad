"use client"

import React from "react"
import { usePathname, useRouter } from "@/i18n/navigation"
import { Dialog, DialogContent } from "@/components/ui/dialog"

export default function ModalLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()

  // We only render the Dialog wrapper if the current pathname is an event detail path
  const isEventDetail = pathname.includes("/events/")

  if (!isEventDetail) {
    return <>{children}</>
  }

  // Layout fix L11 (Story 12.5, AC 10): the dialog is a flex column with no padding and no scrolling of its own. The event view puts its
  // scrolling region (`MODAL_SCROLL_REGION_CLASS`) and its footer here as siblings, so the footer is the last row of the dialog and sits on
  // its bottom edge at every scroll position. (Before, the footer was `sticky` inside a padded scroll box, so content could show beneath it.)
  return (
    <Dialog open={true} onOpenChange={(open) => { if (!open) router.back() }}>
      <DialogContent
        className="max-w-5xl max-h-[85vh] flex flex-col overflow-hidden gap-0 p-0 rounded-xl max-sm:h-dvh max-sm:max-h-dvh max-sm:rounded-none max-sm:border-0"
        showCloseButton={false}
      >
        {children}
      </DialogContent>
    </Dialog>
  )
}
