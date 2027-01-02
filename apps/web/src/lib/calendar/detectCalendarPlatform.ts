export type CalendarPlatform = 'ios' | 'android' | 'desktop';

/** Which calendar choices to offer first. iPadOS in desktop mode says "Mac" but has touch points. */
export function detectCalendarPlatform(userAgent: string, maxTouchPoints = 0): CalendarPlatform {
  if (/iPad|iPhone|iPod/.test(userAgent) || (userAgent.includes('Mac') && maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  return 'desktop';
}
