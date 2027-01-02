'use client'

import { useId } from 'react'
import { useTranslations } from 'next-intl'
import { Checkbox } from '@festgrid/ui'

interface AdultConfirmationCheckboxProps {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  /** Optional id so a test or a described-by can point at it. */
  id?: string
}

/**
 * Story 17.1a (AC 3, 13): the 18+ confirmation of the Settings confirmation dialog (`Consent.adultConfirmLabel`). The consent screen asks it as
 * part of its order question (`PersonalOrderChoice`). Nothing is stored here: the caller owns the value.
 */
export function AdultConfirmationCheckbox({ checked, onChange, disabled, id }: AdultConfirmationCheckboxProps) {
  const t = useTranslations('Consent')
  const generatedId = useId()
  return (
    <Checkbox
      id={id ?? generatedId}
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      className="min-h-11 w-full !items-start py-2"
      label={t('adultConfirmLabel')}
    />
  )
}
