// Story 12.5a (epic AC 2). Pure: the domain returns a KEY NAME only; `apps/web` applies `t(key)`. An option's own label is never the
// button text (a label can be anything an organizer typed).

export type RegisterButtonLabelKey =
  | 'registerButtonLabel'
  | 'registerButtonLabelCompetition'
  | 'registerButtonLabelWorkshop'
  | 'registerButtonLabelSeminar';

export const DEFAULT_REGISTER_BUTTON_LABEL_KEY: RegisterButtonLabelKey = 'registerButtonLabel';

/** The local map per event type. Types with no entry use the default ("Register" / "Daftar Sekarang"). */
const KEY_BY_EVENT_TYPE: Readonly<Record<string, RegisterButtonLabelKey>> = {
  COMPETITION: 'registerButtonLabelCompetition',
  WORKSHOP: 'registerButtonLabelWorkshop',
  SEMINAR: 'registerButtonLabelSeminar',
};

/** The first listed type that has an entry wins; an unknown or empty list gives the default key. */
export function getRegisterButtonLabelKey(types: readonly string[] | null | undefined): RegisterButtonLabelKey {
  for (const type of types ?? []) {
    if (Object.hasOwn(KEY_BY_EVENT_TYPE, type)) {
      return KEY_BY_EVENT_TYPE[type];
    }
  }
  return DEFAULT_REGISTER_BUTTON_LABEL_KEY;
}
