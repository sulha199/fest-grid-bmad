"use client"

import { useEffect, useRef } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export type KeepHistoryOffChoice = "delete" | "keep"

interface KeepHistoryOffDialogProps {
  open: boolean
  onChoose: (choice: KeepHistoryOffChoice) => void
  /** "Batal" and Escape: the switch stays on. */
  onCancel: () => void
}

/**
 * Story 15.3 (AC 10): the question asked when the user turns "Keep viewing history" off: "Also delete the saved history?" with
 * "Matikan dan hapus", "Matikan, simpan riwayat" and "Batal". Settings-local on the shared Radix dialog (the focus trap, Escape and the
 * focus return to the switch come from it); one use, so it is not a shared component (Gate 2 of the story).
 */
export function KeepHistoryOffDialog({ open, onChoose, onCancel }: KeepHistoryOffDialogProps) {
  const t = useTranslations("PrivacySettings")
  // The dialog has no `Dialog.Trigger` (the switch lives outside it), so Radix has nothing to give the focus back to: remember the opener.
  const openerRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (open) openerRef.current = document.activeElement as HTMLElement | null
  }, [open])
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel() }}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          openerRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("turnOffDialogTitle")}</DialogTitle>
          <DialogDescription>{t("turnOffDialogBody")}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2 sm:space-x-0">
          <Button variant="outline" onClick={onCancel}>{t("turnOffCancel")}</Button>
          <Button variant="outline" onClick={() => onChoose("keep")}>{t("turnOffKeep")}</Button>
          <Button variant="destructive" onClick={() => onChoose("delete")}>{t("turnOffAndDelete")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
