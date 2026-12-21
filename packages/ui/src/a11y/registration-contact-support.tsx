import React from 'react';
import { RegistrationContactSection } from '../features/events/RegistrationContactSection';
import type { RegistrationContactLabels, RegistrationContactOption, RevealResult } from '../features/events/RegistrationContactTile.types';

/** Fictional fixtures only (Story 12.10 part B): a number that cannot be real, an event that does not exist. */
export const FIXTURE_NUMBER = '+62800000001';
export const FIXTURE_MESSAGE = 'Hello, I would like to register for "Sample Night Market". Could you share the details? Thank you.';

export const contactLabelsEn: RegistrationContactLabels & { sectionHeading: string } = {
  sectionHeading: 'Contact the organizer',
  labelRegister: 'Register',
  labelContact: 'Contact',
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

export const contactLabelsId: RegistrationContactLabels & { sectionHeading: string } = {
  ...contactLabelsEn,
  sectionHeading: 'Hubungi penyelenggara',
  labelRegister: 'Daftar',
  labelContact: 'Hubungi',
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
}: Partial<React.ComponentProps<typeof RegistrationContactSection>>) {
  return (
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
  );
}
