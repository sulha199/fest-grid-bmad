'use client'

import { useId } from 'react'
import { useTranslations } from 'next-intl'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'

export type PersonalOrderAnswer = 'personal' | 'date'

const OPTIONS = [
  { value: 'personal', title: 'orderByInterestsTitle', text: 'orderByInterestsText' },
  { value: 'date', title: 'orderByDateTitle', text: 'orderByDateText' },
] as const

interface PersonalOrderChoiceProps {
  /** `null` until the user picks: nothing is preselected. */
  value: PersonalOrderAnswer | null
  onChange: (value: PersonalOrderAnswer) => void
  disabled?: boolean
  labelledBy?: string
  describedBy?: string
}

/**
 * The question of the consent screen (owner decision of 2026-12-29): two options that look the same, neither preselected, one of them needed
 * before "Continue". "General order" is a real no; "By my interests" carries the 18+ confirmation and says what is used, health included.
 */
export function PersonalOrderChoice({ value, onChange, disabled, labelledBy, describedBy }: PersonalOrderChoiceProps) {
  const t = useTranslations('Consent')
  const id = useId()
  return (
    <RadioGroup
      value={value ?? ''}
      onValueChange={(next) => onChange(next as PersonalOrderAnswer)}
      disabled={disabled}
      required
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
    >
      {OPTIONS.map((option) => (
        <div key={option.value} className="flex items-start gap-3">
          <RadioGroupItem value={option.value} id={`${id}-${option.value}`} className="mt-3.5 shrink-0" />
          <label htmlFor={`${id}-${option.value}`} className="flex min-h-11 flex-1 cursor-pointer flex-col py-3 text-sm">
            <span className="font-semibold">{t(option.title)}</span>
            <span>{t(option.text)}</span>
          </label>
        </div>
      ))}
    </RadioGroup>
  )
}
