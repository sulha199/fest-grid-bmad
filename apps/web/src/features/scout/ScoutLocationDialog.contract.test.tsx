import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { ScoutLocationDialog, type ScoutLocationDialogLabels } from '@festgrid/ui'
import { buildPickedPlaceLabel, validateScoutFilterParts } from '@festgrid/domain/scout'
import { validateRadiusKm, validateRadiusMeters } from '@festgrid/domain'
import type { ScoutFilterLocation } from '@festgrid/shared-types'

// Cross-story contract (16.7 output into the 16.4 validator): `packages/ui` cannot import `packages/domain`, so this
// app test is the one place that feeds what the dialog confirms through the one validator.

afterEach(cleanup)

// Every label is its own key; the three that are functions return a string too.
const labels = new Proxy(
  { radiusValue: (km: number) => `${km} km`, savedRowName: (n: string, km: number) => `${n} ${km}`, savedRowHint: (km: number) => `${km}` },
  { get: (target, key: string) => (key in target ? (target as Record<string, unknown>)[key] : key) }
) as unknown as ScoutLocationDialogLabels

const saved = [{ id: 'loc-home', name: 'Home', radiusMeters: 8000 }]
const pickedCoordinates = { latitude: -6.25, longitude: 106.85 }

function confirmThrough(value: ScoutFilterLocation | null, pickedLabel?: string): ScoutFilterLocation | null {
  const onConfirm = vi.fn()
  render(
    <ScoutLocationDialog
      open
      onOpenChange={vi.fn()}
      value={value}
      onConfirm={onConfirm}
      savedLocations={saved}
      savedLocationsStatus="ready"
      devicePositionStatus="ready"
      onRequestDevicePosition={vi.fn()}
      placePicker={<div />}
      pickedPlace={pickedLabel ? { label: pickedLabel, coordinates: pickedCoordinates } : null}
      labels={labels}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: 'confirm' }))
  expect(onConfirm).toHaveBeenCalledTimes(1)
  return onConfirm.mock.calls[0][0]
}

const issuesOf = (location: ScoutFilterLocation | null) =>
  validateScoutFilterParts({ types: [], categories: [], keyword: 'music', time: null, location })

describe('what ScoutLocationDialog confirms passes validateScoutFilterParts', () => {
  const label = buildPickedPlaceLabel({ formattedAddress: '  Example Hall, Exampletown  ', coordinates: pickedCoordinates })
  const coordinatesOnlyLabel = buildPickedPlaceLabel({ coordinates: pickedCoordinates })
  const longLabel = buildPickedPlaceLabel({ formattedAddress: 'A'.repeat(500) + '😀', coordinates: pickedCoordinates })

  const cases: Array<[string, ScoutFilterLocation, string | undefined]> = [
    ['the device position, stored whole-km radius', { kind: 'CURRENT_POSITION', radiusMeters: 3000 }, undefined],
    ['a saved location', { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 }, undefined],
    ['a picked place, radius sent as stored', { kind: 'PICKED_PLACE', label, coordinates: pickedCoordinates, radiusMeters: 8000 }, label],
    ['a picked place, coordinates label', { kind: 'PICKED_PLACE', label: coordinatesOnlyLabel, coordinates: pickedCoordinates, radiusMeters: 5000 }, coordinatesOnlyLabel],
    ['a picked place, cut label', { kind: 'PICKED_PLACE', label: longLabel, coordinates: pickedCoordinates, radiusMeters: 5000 }, longLabel],
    ['a stored radius over the range (clamped)', { kind: 'CURRENT_POSITION', radiusMeters: 80000 }, undefined],
    ['a stored radius under the range (clamped)', { kind: 'CURRENT_POSITION', radiusMeters: 500 }, undefined],
    ['a stored radius that is not an integer (clamped)', { kind: 'CURRENT_POSITION', radiusMeters: 1500.5 }, undefined],
    ['a stored radius that is NaN (clamped)', { kind: 'CURRENT_POSITION', radiusMeters: Number.NaN }, undefined],
  ]

  it.each(cases)('%s', (_name, value, pickedLabel) => {
    const result = confirmThrough(value, pickedLabel)
    expect(result).not.toBeNull()
    expect(issuesOf(result)).toEqual([])
  })

  it('the radius of a clamped stored value is a whole km inside the range', () => {
    expect(confirmThrough({ kind: 'CURRENT_POSITION', radiusMeters: 80000 }, undefined)?.radiusMeters).toBe(50000)
    expect(confirmThrough({ kind: 'CURRENT_POSITION', radiusMeters: 500 }, undefined)?.radiusMeters).toBe(1000)
  })

  it('a picked point the validator refuses is flagged by it (the Connected wrapper test drives the disabled confirm)', () => {
    const outOfRange: ScoutFilterLocation = {
      kind: 'PICKED_PLACE',
      label,
      coordinates: { latitude: 0, longitude: 190 },
      radiusMeters: 5000,
    }
    expect(issuesOf(outOfRange)).toContain('PLACE_INVALID')
  })
})

describe('the slider range is the contract range', () => {
  it('its min and max are exactly what validateRadiusKm and validateRadiusMeters accept', () => {
    render(
      <ScoutLocationDialog
        open
        onOpenChange={vi.fn()}
        value={{ kind: 'CURRENT_POSITION', radiusMeters: 3000 }}
        onConfirm={vi.fn()}
        savedLocations={saved}
        savedLocationsStatus="ready"
        devicePositionStatus="ready"
        onRequestDevicePosition={vi.fn()}
        placePicker={<div />}
        pickedPlace={null}
        labels={labels}
      />
    )
    const slider = screen.getByRole('slider') as HTMLInputElement
    const min = Number(slider.min)
    const max = Number(slider.max)
    expect(() => validateRadiusKm(min)).not.toThrow()
    expect(() => validateRadiusKm(max)).not.toThrow()
    expect(() => validateRadiusKm(min - 1)).toThrow()
    expect(() => validateRadiusKm(max + 1)).toThrow()
    expect(() => validateRadiusMeters(min * 1000)).not.toThrow()
    expect(() => validateRadiusMeters(max * 1000)).not.toThrow()
    expect(() => validateRadiusMeters(min * 1000 - 1000)).toThrow()
    expect(() => validateRadiusMeters(max * 1000 + 1000)).toThrow()
    expect(slider.step).toBe('1')
  })
})
