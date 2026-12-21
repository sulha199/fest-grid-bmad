import type {
  RegistrationContactLabels,
  RegistrationContactOption,
  RegistrationContactOptionType,
  RevealResult,
} from './RegistrationContactTile.types';

export type RegistrationContactSectionProps = {
  options: RegistrationContactOption[];
  labels: RegistrationContactLabels & { sectionHeading: string };
  reveal: (optionId: string) => Promise<RevealResult>;
  onRevealed: (optionType: RegistrationContactOptionType) => void;
  goHref: (optionId: string) => string;
  isCoarsePointer: boolean;
  onUnavailable: () => void;
  messageLang: string;
};
