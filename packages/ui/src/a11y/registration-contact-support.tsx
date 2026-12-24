import React from 'react';
import type { RegistrationContactSectionLabels } from '../features/events/RegistrationContactSection.types';
import { RegistrationContactSection } from '../features/events/RegistrationContactSection';
import type { RegistrationContactOption, RevealResult } from '../features/events/RegistrationContactTile.types';

/** Fictional fixtures only (Story 12.10 part B): a number that cannot be real, an event that does not exist. */
export const FIXTURE_NUMBER = '+62800000001';
export const FIXTURE_MESSAGE = 'Hello, I would like to register for "Sample Night Market". Could you share the details? Thank you.';

export const contactLabelsEn: RegistrationContactSectionLabels = {
  sectionHeading: 'Contact the organizer',
  contactsButton: (count) => `Contacts (${count})`,
  sheetSubtitle: (count) => `${count} contacts available`,
  sheetDescription: 'Phone and WhatsApp contacts of the organizer. A number is shown only when you press Show number.',
  sheetClose: 'Close',
  closeDialog: 'Close',
  primaryMark: 'Main',
  primaryWhatsApp: 'Registration via WhatsApp',
  primaryPhone: 'Registration by phone',
  numbered: (n) => `Contact ${n}`,
  trustLine: "Numbers come from the organizer's public post. Removed from FestDaily at most 30 days after the event.",
  typeWhatsApp: 'WhatsApp',
  typePhone: 'Phone',
  numberHidden: 'Number hidden',
  whatsAppAction: 'Message on WhatsApp',
  showNumber: 'Show number',
  revealing: 'Loading number...',
  retry: 'Try again',
  rateLimited: 'Too many requests. Please try again in a while.',
  rateLimitedIn: (seconds) => `Too many requests. Please try again in ${seconds} seconds.`,
  unavailable: 'This contact is no longer available.',
  revealError: 'Could not load the number. Try again.',
  phoneNumberLabel: 'Phone number',
  copyNumber: 'Copy number',
  copied: 'Number copied',
  copyFailed: 'Could not copy. Select the number and copy it by hand.',
  callAction: 'Call',
  hideNumber: 'Hide number',
  invalidNumber: 'Could not load the number. Try again.',
  previewTitle: 'Preview your message',
  previewDescription: 'WhatsApp opens with this message already typed. You can change it before you send it.',
  previewMessageLabel: 'Message',
  openWhatsApp: 'Open WhatsApp',
  opensInNewTab: 'Opens in a new tab',
  cancel: 'Cancel',
};

export const contactLabelsId: RegistrationContactSectionLabels = {
  ...contactLabelsEn,
  sectionHeading: 'Hubungi penyelenggara',
  contactsButton: (count) => `Kontak (${count})`,
  sheetSubtitle: (count) => `${count} kontak tersedia`,
  sheetDescription: 'Kontak telepon dan WhatsApp penyelenggara. Nomor baru tampil setelah kamu menekan Tampilkan nomor.',
  sheetClose: 'Tutup',
  closeDialog: 'Tutup',
  primaryMark: 'Utama',
  primaryWhatsApp: 'Pendaftaran via WhatsApp',
  primaryPhone: 'Pendaftaran via telepon',
  numbered: (n) => `Kontak ${n}`,
  trustLine: 'Nomor dari postingan publik penyelenggara. Dihapus dari FestDaily paling lambat 30 hari setelah acara.',
  typePhone: 'Telepon',
  numberHidden: 'Nomor disembunyikan',
  whatsAppAction: 'Kirim pesan WhatsApp',
  showNumber: 'Tampilkan nomor',
  revealing: 'Memuat nomor...',
  retry: 'Coba lagi',
  rateLimited: 'Terlalu banyak permintaan. Coba lagi beberapa saat lagi.',
  rateLimitedIn: (seconds) => `Terlalu banyak permintaan. Coba lagi dalam ${seconds} detik.`,
  unavailable: 'Kontak ini sudah tidak tersedia.',
  revealError: 'Nomor tidak bisa dimuat. Coba lagi.',
  phoneNumberLabel: 'Nomor telepon',
  copyNumber: 'Salin nomor',
  copied: 'Nomor tersalin',
  callAction: 'Telepon',
  hideNumber: 'Sembunyikan nomor',
  previewTitle: 'Pratinjau pesanmu',
  previewDescription: 'WhatsApp terbuka dengan pesan ini sudah terisi. Kamu bisa mengubahnya sebelum mengirim.',
  previewMessageLabel: 'Pesan',
  openWhatsApp: 'Buka WhatsApp',
  opensInNewTab: 'Terbuka di tab baru',
  cancel: 'Batal',
};

export const phoneOption: RegistrationContactOption = {
  id: 'ro_00000000-0000-4000-8000-000000000001',
  type: 'PHONE',
  label: 'Register',
  maskedPhone: '+62 8** **** 01',
  whatsAppMessage: null,
};

export const whatsAppOption: RegistrationContactOption = {
  id: 'ro_00000000-0000-4000-8000-000000000002',
  type: 'WHATSAPP',
  label: 'Contact',
  maskedPhone: '+62 8** **** 01',
  whatsAppMessage: FIXTURE_MESSAGE,
};

export const revealed: RevealResult = { outcome: 'REVEALED', phoneE164: FIXTURE_NUMBER };

export function ContactSectionHarness({
  options = [phoneOption, whatsAppOption],
  reveal = async () => revealed,
  isCoarsePointer = false,
  labels = contactLabelsEn,
  onRevealed = () => undefined,
  onUnavailable = () => undefined,
  messageLang = 'en',
  open = true,
}: Partial<React.ComponentProps<typeof RegistrationContactSection>> & {
  /**
   * Press "Contacts (N)" once after the first render, so a test starts with the sheet open (the real path: a click on the button).
   * Pass `open={false}` to start closed and open it with a real click in the test. The press is scoped to this harness's own root.
   */
  open?: boolean;
}) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (open) rootRef.current?.querySelector<HTMLButtonElement>('section[aria-labelledby] > button[aria-haspopup="dialog"][aria-expanded="false"]')?.click();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the first render opens the sheet
  }, []);
  return (
    <div ref={rootRef}>
      <RegistrationContactSection
        options={options}
        labels={labels}
        reveal={reveal}
        onRevealed={onRevealed}
        onUnavailable={onUnavailable}
        goHref={(id) => `/go/${id}?lang=${messageLang}`}
        isCoarsePointer={isCoarsePointer}
        messageLang={messageLang}
      />
    </div>
  );
}
