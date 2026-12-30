import React from 'react';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { EventDetailView } from './EventDetailView';
import { formatShortEventDateTime } from './format-event-date';
import type { ComponentProps } from 'react';
import { bodyTestLabels } from './test-body-labels';

describe('EventDetailView', () => {
  afterEach(() => {
    cleanup();
  });
  const minimalProps = {
    eventName: 'Test Event',
    location: 'Test Location',
    schedules: [
      {
        id: 'sched-1',
        eventStartDate: '2026-08-10T10:00:00Z',
      },
    ],
    labels: {
      ...bodyTestLabels,
      loadingText: 'Loading event details...',
      errorText: 'Failed to load event.',
      locationLabel: 'Location',
      performersLabel: 'Performers',
      ticketPriceLabel: 'Ticket Price',
      noSchedulesLabel: 'No schedules available.',
      defaultScheduleTitle: 'Schedule',
      addToCalendarButtonLabel: 'Add to Calendar',
      viewOriginalPostLabel: 'View original post',
      viewSourceLabel: 'View source',
      addToCalendarDialogTitle: 'Select Schedules',
      addToCalendarConfirmLabel: 'Confirm',
      addToCalendarCancelLabel: 'Cancel',
      privateContactMessageLabel: "Contact info isn't shown to protect the poster's privacy — see the original post for details.",
      publishedLabel: 'Published',
      categoriesAndTypesAriaLabel: 'Event categories and types',
      hashtagsListAriaLabel: 'Hashtags',
    },
  };

  const fullProps = {
    ...minimalProps,
    description: 'A great event description.',
    schedules: [
      {
        id: 'sched-1',
        eventStartDate: '2026-08-10T10:00:00Z',
        eventEndDate: '2026-08-10T12:00:00Z',
        eventStartTime: '10:00 AM',
        eventEndTime: '12:00 PM',
        title: 'Morning Session',
        performers: 'Band A, DJ B',
        location: 'Stage 1',
        locationKeywords: ['Stage 1', 'Navy Pier', 'Chicago'],
        ticketPrice: '$10',
        locationDetails: {
          coordinates: { lat: 41.8758, lng: -87.6245 },
          confidence: 0.9,
          matchType: 'full_match',
        },
      },
      {
        id: 'sched-2',
        eventStartDate: '2026-08-11T14:00:00Z',
        title: 'Afternoon Session',
        // omitting location to test fallback
      },
    ],
    types: [{ value: 'FESTIVAL', label: 'Festival' }, { value: 'WORKSHOP', label: 'Workshop' }],
    categories: [{ value: 'MUSIC', label: 'Music' }, { value: 'ART', label: 'Art' }],
    imageUrl: 'https://example.com/image.jpg',
    imageAlt: 'Custom Alt Text',
    originalPostUrl: 'https://instagram.com/p/123',
    sourcePostUrl: 'https://imginn.com/p/123',
    accountName: 'FestOrganizer',
    accountPlatformIconUrl: 'https://example.com/ig-icon.png',
    accountHref: '/instagram/festorganizer',
    accountUsername: 'festorganizer',
    accountPlatform: 'instagram',
    accountId: '123',
    isSubscribedToAccount: false,
    onSubscribeToAccount: vi.fn(),
  };

  // Story 11.25 (PB7): the schedule card shows the stored stage and a time badge; opening the poster is the one place an image appears.
  const expandPoster = () => {
    fireEvent.click(screen.getByRole('button', { name: 'View poster' }));
  };

  it('renders minimal guaranteed fields correctly', () => {
    const { container } = render(<EventDetailView {...minimalProps} />);
    
    expect(screen.getByRole('heading', { name: 'Test Event' })).toBeInTheDocument();
    expect(screen.getByText('Mon, Aug 10, 2026')).toBeInTheDocument(); // fallback header when single schedule
    // The place shows in the place line and at the right of the schedule heading; a schedule at the event's own place gets no chip (prototype).
    expect(screen.getAllByText('Test Location')).toHaveLength(2);
    expect(container.querySelector('address')).toBeNull();
  });

  it('renders full data including multiple schedules and fallback location', () => {
    render(<EventDetailView {...fullProps} />);
    
    expect(screen.getByRole('heading', { name: 'Test Event' })).toBeInTheDocument();
    expect(screen.getByText('A great event description.')).toBeInTheDocument();
    
    // Schedules
    expect(screen.getByText('Morning Session')).toBeInTheDocument();
    expect(screen.getByText('Afternoon Session')).toBeInTheDocument();
    
    // Schedule 1 specific details
    expect(screen.getByText('Stage 1')).toBeInTheDocument();
    expect(screen.getByText('Band A, DJ B')).toBeInTheDocument();
    expect(screen.getByText('$10')).toBeInTheDocument();
    // Slice 2b: the map link is always a text search (here the schedule's keywords), never
    // coordinates, even though this location is a confident geocode.
    expect(screen.getByRole('link', { name: /Stage 1/i })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=Stage%201%20Navy%20Pier%20Chicago'
    );

    // Schedule 2 fallback location (no map link)
    // Note: Test Location will be present for schedule 2 because it falls back to event level location
    const locations = screen.getAllByText('Test Location');
    expect(locations.length).toBeGreaterThan(0);
  });

  // Story 1.6e AC1: schedule title no longer competes visually with the event's own title.
  it('the schedule title is a bold text-base heading, never text-lg (owner prototype 2026-12-20, replaces the text-sm of Story 11.25 PB7)', () => {
    render(<EventDetailView {...fullProps} />);
    const title = screen.getByText('Morning Session').closest('h3')!;
    expect(title).toHaveClass('font-bold');
    expect(title).toHaveClass('text-base');
    expect(title).not.toHaveClass('text-lg');
  });

  // Story 1.6e AC2/AC3: decorative CalendarDays icon becomes a functional per-schedule
  // add-to-calendar button when onAddToCalendar is provided; falls back to the
  // non-interactive icon when it is absent (no functional regression for that caller).
  describe('per-schedule add-to-calendar button (Story 1.6e, AC2/AC3)', () => {
    it('renders a clickable CalendarPlus button per schedule when onAddToCalendar is provided, calling it with just that schedule id', () => {
      const onAddToCalendar = vi.fn();
      render(<EventDetailView {...fullProps} onAddToCalendar={onAddToCalendar} />);

      const buttons = screen.getAllByRole('button', { name: 'Remind me: Add to Calendar' });
      expect(buttons).toHaveLength(2); // one per schedule in fullProps

      fireEvent.click(buttons[0]);
      expect(onAddToCalendar).toHaveBeenCalledWith(['sched-1']);

      fireEvent.click(buttons[1]);
      expect(onAddToCalendar).toHaveBeenCalledWith(['sched-2']);
    });

    it('with the "Remind me" label wired, the toggle shows the word and its name is "Remind me: Add to Calendar" through the full view (rule A-11)', () => {
      const onAddToCalendar = vi.fn();
      const props = { ...fullProps, labels: { ...fullProps.labels, scheduleRemindLabel: 'Remind me' } };
      render(<EventDetailView {...props} onAddToCalendar={onAddToCalendar} />);

      const buttons = screen.getAllByRole('button', { name: 'Remind me: Add to Calendar' });
      expect(buttons).toHaveLength(2);
      buttons.forEach((button) => expect(button).toHaveTextContent('Remind me'));
      expect(screen.queryByRole('button', { name: 'Add to Calendar' })).not.toBeInTheDocument();
      fireEvent.click(buttons[0]);
      expect(onAddToCalendar).toHaveBeenCalledWith(['sched-1']);
    });

    it('sends the FULL intended selection: toggling one schedule on keeps the already-added ones, toggling an added one off removes only it', () => {
      const onAddToCalendar = vi.fn();
      const testProps = {
        ...fullProps,
        schedules: [
          { ...fullProps.schedules[0], isAddedToCalendar: false },
          { ...fullProps.schedules[1], isAddedToCalendar: true },
        ],
      };
      render(<EventDetailView {...testProps} onAddToCalendar={onAddToCalendar} />);

      const buttons = screen.getAllByRole('button', { name: 'Remind me: Add to Calendar' });

      // sched-2 already added: turning sched-1 on must not drop sched-2 (the old call passed just ['sched-1'])
      fireEvent.click(buttons[0]);
      expect(onAddToCalendar).toHaveBeenLastCalledWith(['sched-2', 'sched-1']);

      // turning the added sched-2 off leaves nothing else selected
      fireEvent.click(buttons[1]);
      expect(onAddToCalendar).toHaveBeenLastCalledWith([]);
    });

    it('reflects isAddedToCalendar via aria-pressed and fill styling', () => {
      const onAddToCalendar = vi.fn();
      const testProps = {
        ...fullProps,
        schedules: [
          { ...fullProps.schedules[0], isAddedToCalendar: true },
          { ...fullProps.schedules[1], isAddedToCalendar: false },
        ],
      };
      render(<EventDetailView {...testProps} onAddToCalendar={onAddToCalendar} />);

      const buttons = screen.getAllByRole('button', { name: 'Remind me: Add to Calendar' });
      expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
      expect(buttons[1]).toHaveAttribute('aria-pressed', 'false');
    });

    it('renders no per-schedule calendar control when onAddToCalendar is absent (no regression)', () => {
      const { container } = render(<EventDetailView {...fullProps} />);
      expect(screen.queryByRole('button', { name: 'Remind me: Add to Calendar' })).not.toBeInTheDocument();
      const titles = container.querySelectorAll('h3');
      expect(titles.length).toBeGreaterThan(0);
      titles.forEach((title) => {
        expect(title.querySelector('button')).toBeNull();
        expect(title.parentElement!.querySelector('button')).toBeNull();
      });
    });

    // AC3: calling onAddToCalendar([schedule.id]) directly is safe unauthenticated --
    // handleAddToCalendar's own !session check (in the caller, EventDetailWrapper.tsx)
    // precedes any use of selectedIds, so no isAuthenticated branch is needed here.
    it('calls onAddToCalendar unconditionally, with no isAuthenticated gating, even when isAuthenticated is false', () => {
      const onAddToCalendar = vi.fn();
      render(<EventDetailView {...fullProps} onAddToCalendar={onAddToCalendar} isAuthenticated={false} />);

      const buttons = screen.getAllByRole('button', { name: 'Remind me: Add to Calendar' });
      fireEvent.click(buttons[0]);
      expect(onAddToCalendar).toHaveBeenCalledWith(['sched-1']);
    });
  });

  // Story 1.6e AC4: LocationLink adoption with the three-way scheduleLocation fallback.
  describe('schedule location via LocationLink (Story 1.6e, AC4)', () => {
    it('renders LocationLink with the schedule\'s own name and keyword query when schedule.location is non-blank', () => {
      render(<EventDetailView {...fullProps} />);
      const link = screen.getByRole('link', { name: /Stage 1/i });
      expect(link).toHaveAttribute(
        'href',
        'https://www.google.com/maps/search/?api=1&query=Stage%201%20Navy%20Pier%20Chicago'
      );
      // LocationLink renders exactly its own two icons (pin + trailing ExternalLink) --
      // the standalone MapPin this story removes is not duplicated alongside it.
      const row = link.closest('address')!;
      expect(row.querySelectorAll('svg').length).toBe(2);
    });

    it('uses the event-level keywords when the schedule has none, else the display name', () => {
      const props = {
        ...fullProps,
        locationKeywords: ['Test Venue', 'Test City'],
        schedules: [{ id: 'sched-2', eventStartDate: '2026-08-11T14:00:00Z', title: 'Afternoon Session', location: 'Stage 9' }],
      };
      render(<EventDetailView {...props} />);
      expect(screen.getByRole('link', { name: /Stage 9/i })).toHaveAttribute(
        'href',
        'https://www.google.com/maps/search/?api=1&query=Test%20Venue%20Test%20City'
      );
    });

    it('renders no place chip when schedule.location is blank (the event-level place is not repeated on the card)', () => {
      const testProps = {
        ...fullProps,
        schedules: [
          {
            id: 'sched-2',
            eventStartDate: '2026-08-11T14:00:00Z',
            title: 'Afternoon Session',
            // location omitted -- the event-level `location` ("Test Location") stays in the heading row only
          },
        ],
      };
      const { container } = render(<EventDetailView {...testProps} />);
      expect(container.querySelector('address')).toBeNull();
    });

    it('renders no location block at all when both schedule.location and event-level location are blank', () => {
      const testProps = {
        ...fullProps,
        location: '',
        schedules: [
          {
            id: 'sched-2',
            eventStartDate: '2026-08-11T14:00:00Z',
            title: 'Afternoon Session',
          },
        ],
      };
      const { container } = render(<EventDetailView {...testProps} />);
      expect(container.querySelector('address')).toBeNull();
    });
  });

  // Story 11.19 (AC8): the stored placeholder is not a place.
  describe('the "Location not specified" placeholder (Story 11.19, AC8)', () => {
    const textless = [{ id: 'sched-ph', eventStartDate: '2026-08-11T14:00:00Z', title: 'Afternoon Session' }];

    it('renders no address, no link, no icon and no sr-only label for the placeholder with a text-less schedule', () => {
      const { container } = render(<EventDetailView {...fullProps} location="Location not specified" schedules={textless} />);
      expect(container.querySelector('address')).toBeNull();
      expect(screen.queryByRole('link', { name: /Location not specified/i })).toBeNull();
      expect(screen.queryByText(/Location not specified/i)).toBeNull();
      expect(screen.queryByText('Location:')).toBeNull();
    });

    it('treats a padded placeholder like the placeholder', () => {
      const { container } = render(<EventDetailView {...fullProps} location="  Location not specified " schedules={textless} />);
      expect(container.querySelector('address')).toBeNull();
    });

    it('still renders the schedule line when the schedule has its own text; the event-level one stays hidden', () => {
      const schedules = [{ ...textless[0], location: 'Gedung Z' }];
      const { container } = render(<EventDetailView {...fullProps} location="Location not specified" schedules={schedules} />);
      expect(container.querySelectorAll('address')).toHaveLength(1);
      expect(screen.getByRole('link', { name: /Gedung Z/i })).toBeInTheDocument();
      expect(screen.queryByText(/Location not specified/i)).toBeNull();
    });

    it('a normal event-level place is unchanged', () => {
      const { container } = render(<EventDetailView {...fullProps} location="Gedung Y" schedules={textless} />);
      // Shown in the place line and the schedule heading row; the cards do not repeat it as a chip.
      expect(screen.getAllByText('Gedung Y').length).toBeGreaterThanOrEqual(1);
      expect(container.querySelector('address')).toBeNull();
    });

    it('a blank event-level location is unchanged (no address)', () => {
      const { container } = render(<EventDetailView {...fullProps} location="" schedules={textless} />);
      expect(container.querySelector('address')).toBeNull();
    });
  });

  // Story 11.9 (AC6): an online-only location is plain text, never a map link.
  describe('online-only location (Story 11.9, AC6)', () => {
    const scheduleWith = (location?: string) => [
      { id: 'sched-online', eventStartDate: '2026-08-11T14:00:00Z', title: 'Online Session', ...(location ? { location } : {}) },
    ];

    it('renders an online-only schedule location as plain text: no link, no icon, sr-only prefix kept', () => {
      render(<EventDetailView {...fullProps} schedules={scheduleWith('Zoom Meeting')} />);
      const address = screen.getByText('Zoom Meeting').closest('address')!;
      expect(address.querySelector('a')).toBeNull();
      expect(address.querySelector('svg')).toBeNull();
      expect(address.querySelector('.sr-only')).toHaveTextContent('Location:');
      expect(address).toHaveTextContent('Location:Zoom Meeting');
    });

    it('shows an online-only event-level location as plain text, never a map link, when the schedule has none', () => {
      const { container } = render(<EventDetailView {...fullProps} location="Online" schedules={scheduleWith()} />);
      expect(container.querySelector('address')).toBeNull();
      expect(container.querySelector('a[href*="google.com/maps"]')).toBeNull();
    });

    it('keeps the map link for a hybrid text', () => {
      render(<EventDetailView {...fullProps} schedules={scheduleWith('Online di Hotel X')} />);
      const link = screen.getByRole('link', { name: /Online di Hotel X/i });
      expect(link).toHaveAttribute('href', expect.stringContaining('https://www.google.com/maps/search/?api=1&query='));
      expect(link.querySelectorAll('svg').length).toBe(2);
    });

    it('does not fall through to a place event-level location when the schedule location is online-only', () => {
      render(<EventDetailView {...fullProps} location="Gedung Y" schedules={scheduleWith('Instagram Live')} />);
      expect(screen.getByText('Instagram Live').closest('address')!.querySelector('a')).toBeNull();
      // The event-level place stays in the place line and the schedule heading, but never becomes this schedule's location line.
      expect(screen.queryByText('Gedung Y', { selector: 'address *' })).not.toBeInTheDocument();
    });

    it('renders plain text when the keywords of that location are all online-only', () => {
      const schedules = [{ ...scheduleWith('YouTube Channel Contoh')[0], locationKeywords: ['YouTube'] }];
      render(<EventDetailView {...fullProps} schedules={schedules} />);
      expect(screen.getByText('YouTube Channel Contoh').closest('address')!.querySelector('a')).toBeNull();
    });

    it('keeps the map link for a schedule place when only the event keywords are online-only', () => {
      render(<EventDetailView {...fullProps} locationKeywords={['Zoom']} schedules={scheduleWith('Gedung Y')} />);
      expect(screen.getByRole('link', { name: /Gedung Y/i })).toBeInTheDocument();
    });

    it('leaves a normal place unchanged', () => {
      render(<EventDetailView {...fullProps} schedules={scheduleWith('Gedung Y')} />);
      expect(screen.getByRole('link', { name: /Gedung Y/i })).toBeInTheDocument();
    });
  });

  // Story 11.25 (PB1): the body is one column; there is no media/details grid and no poster above the title.
  it('renders one column: no media/details grid and no order-* reordering classes', () => {
    const { container } = render(<EventDetailView {...fullProps} />);
    expect(container.querySelector('.grid-cols-1.lg\\:grid-cols-5')).toBeNull();
    expect(container.querySelector('.lg\\:order-1')).toBeNull();
    expect(container.querySelector('.lg\\:order-2')).toBeNull();
  });

  it('renders tags when provided', () => {
    render(<EventDetailView {...fullProps} />);
    expect(screen.getByText('Music')).toBeInTheDocument();
    expect(screen.getByText('Art')).toBeInTheDocument();
    expect(screen.getByText('Festival')).toBeInTheDocument();
    expect(screen.getByText('Workshop')).toBeInTheDocument();
  });

  // Story 1.6f Task 4 (AC3, AC7): clickable category/type badges
  describe('category/type badge click-through (Story 1.6f, AC3)', () => {
    it('renders badges as plain, non-interactive text when no click handler is passed', () => {
      render(<EventDetailView {...fullProps} />);
      expect(screen.queryByRole('button', { name: 'Music' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Festival' })).not.toBeInTheDocument();
      expect(screen.getByText('Music')).toBeInTheDocument();
      expect(screen.getByText('Festival')).toBeInTheDocument();
    });

    it('renders a category badge as a button and fires onCategoryClick with the raw value', () => {
      const onCategoryClick = vi.fn();
      render(<EventDetailView {...fullProps} onCategoryClick={onCategoryClick} />);
      const musicBtn = screen.getByRole('button', { name: 'Music' });
      fireEvent.click(musicBtn);
      expect(onCategoryClick).toHaveBeenCalledWith('MUSIC');
    });

    it('renders a type badge as a button and fires onTypeClick with the raw value', () => {
      const onTypeClick = vi.fn();
      render(<EventDetailView {...fullProps} onTypeClick={onTypeClick} />);
      const festivalBtn = screen.getByRole('button', { name: 'Festival' });
      fireEvent.click(festivalBtn);
      expect(onTypeClick).toHaveBeenCalledWith('FESTIVAL');
    });

    it('uses the categoriesAndTypesAriaLabel from labels for the badge list', () => {
      render(
        <EventDetailView
          {...fullProps}
          labels={{ ...fullProps.labels, categoriesAndTypesAriaLabel: 'Custom badges label' }}
        />
      );
      expect(screen.getByRole('list', { name: 'Custom badges label' })).toBeInTheDocument();
    });
  });

  describe('hashtags block (Story 1.6g, AC2/AC3/AC4/AC6)', () => {
    it('renders the hashtags block when hashtags is a non-empty array', () => {
      render(<EventDetailView {...fullProps} hashtags={['frcc2026', 'jakartaevents']} />);
      expect(screen.getByRole('list', { name: 'Hashtags' })).toBeInTheDocument();
      expect(screen.getByText('#frcc2026')).toBeInTheDocument();
      expect(screen.getByText('#jakartaevents')).toBeInTheDocument();
    });

    it('does not render the hashtags block when hashtags is null', () => {
      render(<EventDetailView {...fullProps} hashtags={null} />);
      expect(screen.queryByRole('list', { name: 'Hashtags' })).not.toBeInTheDocument();
    });

    it('does not render the hashtags block when hashtags is undefined', () => {
      render(<EventDetailView {...fullProps} />);
      expect(screen.queryByRole('list', { name: 'Hashtags' })).not.toBeInTheDocument();
    });

    it('does not render the hashtags block when hashtags is an empty array', () => {
      render(<EventDetailView {...fullProps} hashtags={[]} />);
      expect(screen.queryByRole('list', { name: 'Hashtags' })).not.toBeInTheDocument();
    });

    it('renders a hashtag pill as a button and fires onHashtagClick with the raw, un-prefixed tag value', () => {
      const onHashtagClick = vi.fn();
      render(<EventDetailView {...fullProps} hashtags={['frcc2026']} onHashtagClick={onHashtagClick} />);
      const pill = screen.getByRole('button', { name: '#frcc2026' });
      fireEvent.click(pill);
      expect(onHashtagClick).toHaveBeenCalledWith('frcc2026');
    });

    it('renders a hashtag pill as plain, non-interactive text when no onHashtagClick handler is passed', () => {
      render(<EventDetailView {...fullProps} hashtags={['frcc2026']} />);
      expect(screen.queryByRole('button', { name: '#frcc2026' })).not.toBeInTheDocument();
      expect(screen.getByText('#frcc2026')).toBeInTheDocument();
    });

    it('uses the hashtagsListAriaLabel from labels for the hashtags list', () => {
      render(
        <EventDetailView
          {...fullProps}
          hashtags={['frcc2026']}
          labels={{ ...fullProps.labels, hashtagsListAriaLabel: 'Custom hashtags label' }}
        />
      );
      expect(screen.getByRole('list', { name: 'Custom hashtags label' })).toBeInTheDocument();
    });
  });

  it('does not render tag lists if absent', () => {
    render(<EventDetailView {...minimalProps} />);
    expect(screen.queryByRole('list', { name: /Event categories and types/i })).not.toBeInTheDocument();
  });

  it('renders image success (inside the expanded primary source row)', () => {
    render(<EventDetailView {...fullProps} />);
    expect(screen.queryByRole('img', { name: 'Custom Alt Text' })).not.toBeInTheDocument();
    expandPoster();
    const img = screen.getByRole('img', { name: 'Custom Alt Text' });
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', 'https://example.com/image.jpg');
  });

  it('renders image fallback on error', () => {
    render(<EventDetailView {...fullProps} />);
    expandPoster();
    const img = screen.getByRole('img', { name: 'Custom Alt Text' });
    fireEvent.error(img);
    // Should remove the img element and render the fallback icon
    expect(screen.queryByRole('img', { name: 'Custom Alt Text' })).not.toBeInTheDocument();
  });

  it('renders no-imageUrl fallback', () => {
    render(<EventDetailView {...minimalProps} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('renders InstagramEmbed (not EventImage) when instagramEmbedStatus is set (AC1)', () => {
    const props = {
      ...fullProps,
      instagramEmbedStatus: 'AVAILABLE' as const,
      instagramEmbedHtml: '<blockquote class="instagram-media">post</blockquote>',
    };
    render(<EventDetailView {...props} />);
    expandPoster();

    // The InstagramEmbed's labeled region replaces EventImage's plain <img>.
    expect(screen.getByRole('region', { name: 'Embedded post' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Custom Alt Text' })).not.toBeInTheDocument();
  });

  it('renders the unchanged EventImage path when instagramEmbedStatus is absent (AC2 regression guard)', () => {
    render(<EventDetailView {...fullProps} />);
    expandPoster();

    expect(screen.queryByRole('region', { name: 'Embedded post' })).not.toBeInTheDocument();
    const img = screen.getByRole('img', { name: 'Custom Alt Text' });
    expect(img).toHaveAttribute('src', 'https://example.com/image.jpg');
  });

  it('renders the InstagramEmbed durableImageUrl fallback when instagramEmbedStatus is UNAVAILABLE with a durableImageUrl', () => {
    const props = {
      ...fullProps,
      instagramEmbedStatus: 'UNAVAILABLE' as const,
      instagramEmbedHtml: null,
      instagramEmbedDurableImageUrl: 'https://example.com/durable.jpg',
    };
    render(<EventDetailView {...props} />);
    expandPoster();

    const img = screen.getByRole('img', { name: 'Custom Alt Text' });
    expect(img).toHaveAttribute('src', 'https://example.com/durable.jpg');
  });

  it('renders video when videoUrl is present', () => {
    const props = {
      ...fullProps,
      videoUrl: 'https://example.com/video.mp4',
      videoAlt: 'Test Video Alt',
    };
    render(<EventDetailView {...props} />);
    expandPoster();

    // Assert video element exists
    const video = screen.getByTestId('event-video');
    expect(video).toBeInTheDocument();
    expect(video).toHaveAttribute('src', 'https://example.com/video.mp4');
    expect((video as HTMLVideoElement).autoplay).toBe(true);
    expect((video as HTMLVideoElement).muted).toBe(true);
    expect((video as HTMLVideoElement).loop).toBe(true);
    expect((video as HTMLVideoElement).playsInline || video.getAttribute('playsinline')).toBeTruthy();
  });

  it('falls back to poster image and shows unavailable note on video error', () => {
    const props = {
      ...fullProps,
      videoUrl: 'https://example.com/video.mp4',
      videoAlt: 'Test Video Alt',
      labels: {
        ...fullProps.labels,
        videoUnavailableLabel: 'Custom Video Unavailable Label',
      },
    };
    render(<EventDetailView {...props} />);
    expandPoster();

    const video = screen.getByTestId('event-video');
    expect(video).toBeInTheDocument();

    // Trigger video load error
    fireEvent.error(video);

    // It should fall back to showing the poster image
    const img = screen.getByRole('img', { name: 'Custom Alt Text' });
    expect(img).toBeInTheDocument();

    // And since originalPostUrl / sourcePostUrl are present in fullProps, the video-unavailable note+link appears
    const note = screen.getByTestId('video-unavailable-note');
    expect(note).toBeInTheDocument();
    expect(screen.getByText('Custom Video Unavailable Label')).toBeInTheDocument();
    
    const link = within(note).getByRole('link');
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute('href', 'https://instagram.com/p/123'); // prioritized originalPostUrl from fullProps
  });

  it('image fallback URL retry on image load failure', () => {
    const props = {
      ...fullProps,
      imageFallbackUrl: 'https://example.com/fallback.jpg',
    };
    render(<EventDetailView {...props} />);
    expandPoster();

    const img = screen.getByRole('img', { name: 'Custom Alt Text' });
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', 'https://example.com/image.jpg');

    // First error: should swap to imageFallbackUrl
    fireEvent.error(img);
    expect(img).toHaveAttribute('src', 'https://example.com/fallback.jpg');

    // Second error: should render placeholder icon and remove the img element
    fireEvent.error(img);
    expect(screen.queryByRole('img', { name: 'Custom Alt Text' })).not.toBeInTheDocument();
  });

  it('renders loading skeleton with aria-busy', () => {
    render(<EventDetailView {...minimalProps} loading={true} />);
    const skeleton = screen.getByLabelText('Loading event details...');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('heading', { name: 'Test Event' })).not.toBeInTheDocument();
  });

  it('renders error state', () => {
    render(<EventDetailView {...minimalProps} error={{ message: 'Network Error' }} />);
    expect(screen.getByText('Failed to load event.')).toBeInTheDocument();
    expect(screen.getByText('Network Error')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Test Event' })).not.toBeInTheDocument();
  });

  it('does not render a favorite heart or a calendar control in the header (Story 12.5: they live in the action panel)', () => {
    render(<EventDetailView {...minimalProps} onAddToCalendar={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Favorite/i })).not.toBeInTheDocument();
    const heading = screen.getByRole('heading', { name: 'Test Event' });
    expect(within(heading.parentElement!).queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders underTitle right under the heading and the ended notice above the title block', () => {
    render(<EventDetailView {...minimalProps} endedNotice="This event has ended." underTitle={<div data-testid="under">row</div>} />);
    const heading = screen.getByRole('heading', { name: 'Test Event' });
    expect(heading.closest('header')).toContainElement(screen.getByTestId('under'));
    const notice = screen.getByText('This event has ended.');
    expect(notice.closest('p')).toHaveClass('bg-muted', 'text-foreground', 'border-ink', 'ph-no-capture');
    expect(notice.closest('p')).not.toHaveAttribute('role');
    expect(notice.closest('p')!.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders no calendar dialog when no controlled dialog prop is given', () => {
    render(<EventDetailView {...fullProps} onAddToCalendar={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  // Story 12.5: the dialog is controlled from the action panel, which lives outside the view.
  const openAddToCalendarFromMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Open calendar dialog' }));
  };

  it('opens the controlled dialog and returns focus to the control that opened it', async () => {
    render(<DialogHarness {...fullProps} onAddToCalendar={vi.fn()} />);
    const opener = screen.getByRole('button', { name: 'Open calendar dialog' });
    opener.focus();
    openAddToCalendarFromMenu();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('returns focus to the fallback (the header kebab) when the control that opened the dialog is gone on close', async () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      const [openerGone, setOpenerGone] = React.useState(false);
      const ref = React.useRef<HTMLButtonElement>(null);
      return (
        <>
          <button type="button" data-event-actions-menu="" aria-label="List card dots behind the modal" />
          <button type="button" data-event-detail-menu="" aria-label="Kebab" />
          {!openerGone && (
            <button ref={ref} type="button" onClick={() => setOpen(true)}>
              Open calendar dialog
            </button>
          )}
          <button type="button" onClick={() => setOpenerGone(true)}>
            Remove opener
          </button>
          <EventDetailView
            {...fullProps}
            onAddToCalendar={vi.fn()}
            addToCalendarDialog={{
              open,
              onOpenChange: setOpen,
              triggerRef: ref,
              getFallbackFocus: () => document.querySelector<HTMLElement>('[data-event-detail-menu]'),
            }}
          />
        </>
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open calendar dialog' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove opener' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Kebab' })).toHaveFocus());
  });

  it('opens add to calendar dialog via the overflow menu and handles confirm', async () => {
    const onAddToCalendar = vi.fn();
    const testProps = {
      ...fullProps,
      schedules: [
        {
          id: 'sched-1',
          eventStartDate: '2026-08-10T10:00:00Z',
          title: 'Morning Session',
          isAddedToCalendar: true,
        },
        {
          id: 'sched-2',
          eventStartDate: '2026-08-11T14:00:00Z',
          title: 'Afternoon Session',
          isAddedToCalendar: false,
        },
      ],
    };
    render(<DialogHarness {...testProps} onAddToCalendar={onAddToCalendar} isAddedToCalendar={true} />);

    // Open dialog via the overflow menu
    openAddToCalendarFromMenu();

    // Verify dialog is open
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Select Schedules')).toBeInTheDocument();

    // Check pre-checked states
    const checkbox1 = screen.getByLabelText(/Morning Session/) as HTMLInputElement;
    const checkbox2 = screen.getByLabelText(/Afternoon Session/) as HTMLInputElement;
    expect(checkbox1.checked).toBe(true);
    expect(checkbox2.checked).toBe(false);

    // Check afternoon session as well
    fireEvent.click(checkbox2);
    expect(checkbox2.checked).toBe(true);

    // Click Confirm
    const confirmBtn = screen.getByRole('button', { name: 'Confirm' });
    fireEvent.click(confirmBtn);

    // Confirm now awaits onConfirm before closing (so a caller's async failure
    // can keep the dialog open) -- so closing happens after that promise resolves.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(onAddToCalendar).toHaveBeenCalledWith(['sched-1', 'sched-2']);
  });

  it('handles dialog cancel and outside click / escape with no callback', () => {
    const onAddToCalendar = vi.fn();
    render(<DialogHarness {...fullProps} onAddToCalendar={onAddToCalendar} />);

    // Test Cancel button
    openAddToCalendarFromMenu();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onAddToCalendar).not.toHaveBeenCalled();

    // Test Escape key
    openAddToCalendarFromMenu();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog').firstChild!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onAddToCalendar).not.toHaveBeenCalled();
  });

  it('ignores Escape and outside click while a confirm is still in flight', async () => {
    let resolveConfirm: () => void;
    const onAddToCalendar = vi.fn(
      () => new Promise<void>((resolve) => { resolveConfirm = resolve; })
    );
    render(<DialogHarness {...fullProps} onAddToCalendar={onAddToCalendar} />);

    openAddToCalendarFromMenu();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    // Mutation is in flight -- Escape must not close the dialog early
    fireEvent.keyDown(screen.getByRole('dialog').firstChild!, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Nor should an outside click
    fireEvent.pointerDown(document.body);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Once the mutation resolves, the dialog is free to close normally
    resolveConfirm!();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  // AC15 Tests
  it('renders both source post attribution links when present', () => {
    render(<EventDetailView {...minimalProps} originalPostUrl="http://orig" sourcePostUrl="http://source" />);
    expect(screen.getByRole('link', { name: /View original post/i })).toHaveAttribute('href', 'http://orig');
    expect(screen.getByRole('link', { name: /View source/i })).toHaveAttribute('href', 'http://source');
  });

  it('renders only originalPostUrl when sourcePostUrl is absent', () => {
    render(<EventDetailView {...minimalProps} originalPostUrl="http://orig" />);
    expect(screen.getByRole('link', { name: /View original post/i })).toHaveAttribute('href', 'http://orig');
    expect(screen.queryByRole('link', { name: /View source/i })).not.toBeInTheDocument();
  });

  it('renders only sourcePostUrl when originalPostUrl is absent', () => {
    render(<EventDetailView {...minimalProps} sourcePostUrl="http://source" />);
    expect(screen.queryByRole('link', { name: /View original post/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View source/i })).toHaveAttribute('href', 'http://source');
  });

  it('does not render source attribution section when both links are absent', () => {
    render(<EventDetailView {...minimalProps} />);
    expect(screen.queryByRole('link', { name: /View original post/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /View source/i })).not.toBeInTheDocument();
  });

  // Story 1.6f Task 3 (AC2, AC7): published-date prefix + PlatformIcon selection in Attributions
  describe('published date + platform icon in Attributions (Story 1.6f)', () => {
    const publishedAt = '2020-01-15T10:00:00.000Z';
    const expectedDateText = formatShortEventDateTime('en-US', undefined, new Date(publishedAt), false, {
      today: 'Today',
      tomorrow: 'Tomorrow',
      yesterday: 'Yesterday',
    });

    it('renders the formatted publishedAt prefix when hasSourceAttribution and publishedAt are both present', () => {
      render(
        <EventDetailView
          {...minimalProps}
          originalPostUrl="http://orig"
          publishedAt={publishedAt}
        />
      );
      expect(screen.getByText(expectedDateText)).toBeInTheDocument();
      expect(screen.getByText(minimalProps.labels.publishedLabel)).toBeInTheDocument();
    });

    it('does not render the published-date prefix when hasSourceAttribution is false', () => {
      render(<EventDetailView {...minimalProps} publishedAt={publishedAt} />);
      expect(screen.queryByText(expectedDateText)).not.toBeInTheDocument();
    });

    it('does not render the published-date prefix when publishedAt is absent', () => {
      render(<EventDetailView {...minimalProps} originalPostUrl="http://orig" />);
      expect(screen.queryByText(minimalProps.labels.publishedLabel)).not.toBeInTheDocument();
    });

    it('uses PlatformIcon driven by accountPlatform for the originalPostUrl link', () => {
      render(
        <EventDetailView
          {...minimalProps}
          originalPostUrl="http://orig"
          accountPlatform="instagram"
        />
      );
      const link = screen.getByRole('link', { name: /View original post/i });
      expect(link.querySelector('svg')).toBeInTheDocument();
    });

    it('falls back to detectPlatformFromUrl when no accountPlatform is present', () => {
      render(
        <EventDetailView
          {...minimalProps}
          originalPostUrl="https://instagram.com/p/abc123"
        />
      );
      const link = screen.getByRole('link', { name: /View original post/i });
      expect(link.querySelector('svg')).toBeInTheDocument();
    });
  });

  // Story 3.6i Task 8 Tests: business contactInfo display + private-contact fallback
  it('renders business contactInfo text when contactInfo is set and hasPrivateContact is false/absent', () => {
    render(<EventDetailView {...minimalProps} contactInfo="events@venue.com" />);
    expect(screen.getByText('events@venue.com')).toBeInTheDocument();
    expect(screen.queryByText(minimalProps.labels.privateContactMessageLabel)).not.toBeInTheDocument();
  });

  it('renders the private-contact fallback message as a link to originalPostUrl when hasPrivateContact is true', () => {
    render(
      <EventDetailView
        {...minimalProps}
        hasPrivateContact
        contactInfo={null}
        originalPostUrl="http://orig"
      />
    );
    const links = screen.getAllByRole('link', { name: new RegExp(minimalProps.labels.privateContactMessageLabel) });
    expect(links[0]).toHaveAttribute('href', 'http://orig');
  });

  it('falls back to sourcePostUrl for the private-contact link when originalPostUrl is absent', () => {
    render(
      <EventDetailView
        {...minimalProps}
        hasPrivateContact
        contactInfo={null}
        sourcePostUrl="http://source"
      />
    );
    const link = screen.getByRole('link', { name: new RegExp(minimalProps.labels.privateContactMessageLabel) });
    expect(link).toHaveAttribute('href', 'http://source');
  });

  it('renders nothing in the contact section when neither contactInfo nor hasPrivateContact is present', () => {
    render(<EventDetailView {...minimalProps} />);
    expect(screen.queryByText(minimalProps.labels.privateContactMessageLabel)).not.toBeInTheDocument();
  });

  // Story 12.4 part B (B-AC1, B-AC2, owner decision P4): every event link is a plain anchor to `/go/{id}`; the destination is never in the page.
  // Owner 2026-12-23 (production check): a long sentence or domain was squeezed into half a phone's width.
  describe('EventDetailView information tiles on a phone', () => {
    const tileOf = (text: string | RegExp) => screen.getByText(text).closest('li')!.className;

    it('a long sentence, a long domain and a labelled link with a long domain take the full row below sm; short tiles stay half', () => {
      render(
        <EventDetailView
          {...minimalProps}
          hasPrivateContact
          links={[
            { id: 'a', label: 'Formulir pendaftaran', host: 'pmb.sample-college-of-health.example' },
            { id: 'b', label: null, host: 'samplecollegeofhealth.example' },
            { id: 'c', label: 'Panduan', host: null },
          ]}
        />,
      );
      for (const text of [minimalProps.labels.privateContactMessageLabel, 'Formulir pendaftaran', 'samplecollegeofhealth.example']) expect(tileOf(text)).toContain('max-sm:col-span-2');
      expect(tileOf('Panduan')).not.toContain('col-span');
    });

    it('a short contact stays half', () => {
      render(<EventDetailView {...minimalProps} contactInfo="0274 0000000" />);
      expect(tileOf('0274 0000000')).not.toContain('col-span');
    });
  });

  describe('event links through /go/ (Story 12.4 part B)', () => {
    const goLinks = () => screen.queryAllByRole('link').filter((a) => (a.getAttribute('href') ?? '').startsWith('/go/'));

    it('renders nothing when links is absent', () => {
      render(<EventDetailView {...minimalProps} />);
      expect(goLinks()).toHaveLength(0);
    });

    it('renders nothing when links is an empty array', () => {
      render(<EventDetailView {...minimalProps} links={[]} />);
      expect(goLinks()).toHaveLength(0);
    });

    it('renders a plain anchor to /go/{id} that opens in a new tab, with label and host', () => {
      render(<EventDetailView {...minimalProps} links={[{ id: 'el_one', label: 'Tickets', host: 'tickets.example.test' }]} />);
      const link = goLinks()[0];
      expect(link.tagName).toBe('A');
      expect(link).toHaveAttribute('href', '/go/el_one');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveTextContent('Tickets');
      expect(link).toHaveTextContent('tickets.example.test');
    });

    it('shows the host once as the text when the label is null', () => {
      render(<EventDetailView {...minimalProps} links={[{ id: 'el_two', label: null, host: 'rsvp.example.test' }]} />);
      const link = goLinks()[0];
      expect(link.textContent?.match(/rsvp\.example\.test/g)).toHaveLength(1);
    });

    it('review patch: shows the host once when the label equals the host (any case)', () => {
      render(<EventDetailView {...minimalProps} links={[{ id: 'el_same', label: 'Tickets.Example.Test', host: 'tickets.example.test' }]} />);
      const link = goLinks()[0];
      expect(link.textContent?.match(/tickets\.example\.test/gi)).toHaveLength(1);
    });

    it('review patch: a whitespace-only label falls back to the host, and a whitespace-only host to the generic text', () => {
      render(
        <EventDetailView
          {...minimalProps}
          links={[
            { id: 'el_ws1', label: '   ', host: 'rsvp.example.test' },
            { id: 'el_ws2', label: ' ', host: '  ' },
          ]}
        />
      );
      const [first, second] = goLinks();
      expect(first.textContent?.match(/rsvp\.example\.test/g)).toHaveLength(1);
      expect(second).toHaveTextContent('Event link');
    });

    it('shows a generic text, never empty and never a URL, when label and host are both null', () => {
      render(<EventDetailView {...minimalProps} links={[{ id: 'el_three', label: null, host: null }]} />);
      const link = goLinks()[0];
      expect(link).toHaveTextContent('Event link');
      expect(link.textContent).not.toMatch(/https?:/);
    });

    it('uses the localized fallback and opens-in-new-tab labels when given', () => {
      render(
        <EventDetailView
          {...minimalProps}
          labels={{ ...minimalProps.labels, linkFallbackLabel: 'Tautan acara', linkOpensNewTabLabel: 'terbuka di tab baru' }}
          links={[{ id: 'el_id', label: null, host: null }]}
        />
      );
      expect(goLinks()[0]).toHaveTextContent('Tautan acara');
      expect(screen.getByRole('link', { name: /Tautan acara.*terbuka di tab baru/ })).toBeInTheDocument();
    });

    it('ends the accessible name with the opens-in-new-tab text in every case', () => {
      render(
        <EventDetailView
          {...minimalProps}
          links={[
            { id: 'el_a', label: 'Tickets', host: 'tickets.example.test' },
            { id: 'el_b', label: null, host: 'rsvp.example.test' },
            { id: 'el_c', label: null, host: null },
          ]}
        />
      );
      expect(screen.getByRole('link', { name: /Tickets.*opens in a new tab$/ })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^rsvp\.example\.test opens in a new tab$/ })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Event link opens in a new tab$/ })).toBeInTheDocument();
    });

    it('marks the decorative icons aria-hidden', () => {
      render(<EventDetailView {...minimalProps} links={[{ id: 'el_icon', label: 'Tickets', host: 'tickets.example.test' }]} />);
      const svgs = goLinks()[0].querySelectorAll('svg');
      expect(svgs.length).toBeGreaterThan(0);
      svgs.forEach((svg) => expect(svg).toHaveAttribute('aria-hidden', 'true'));
    });

    it('renders two identical links without a key warning', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      render(
        <EventDetailView
          {...minimalProps}
          links={[
            { id: 'el_same', label: 'Tickets', host: 'tickets.example.test' },
            { id: 'el_same', label: 'Tickets', host: 'tickets.example.test' },
          ]}
        />
      );
      expect(goLinks()).toHaveLength(2);
      expect(errorSpy.mock.calls.flat().join(' ')).not.toMatch(/same key|unique "key"/);
      errorSpy.mockRestore();
    });

    it('never renders a stray url from the data', () => {
      const links = [{ id: 'el_x', label: 'Tickets', host: 'tickets.example.test', url: 'https://marker.example.test/secret' }];
      const { container } = render(<EventDetailView {...minimalProps} links={links} />);
      expect(container.innerHTML).not.toContain('marker.example.test');
    });
  });

  // Owner 2026-12-23: the organizer row (PB4, SubscribedAccountCard) below the highlight was removed. The props stay accepted and are not read.
  it('draws no organizer row: no follow toggle and no account link, even when the account props are passed', () => {
    render(
      <EventDetailView
        {...minimalProps}
        accountName="Org"
        accountPlatformIconUrl="http://icon"
        accountHref="/link"
        accountId="123"
        accountPlatform="instagram"
        accountUsername="org"
        isSubscribedToAccount={false}
        onSubscribeToAccount={vi.fn()}
        onUnsubscribeFromAccount={vi.fn()}
      />
    );
    expect(screen.queryByTestId('subscribe-toggle')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /@org/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /follow/i })).not.toBeInTheDocument();
  });

  it('keeps the source post links', () => {
    render(<EventDetailView {...fullProps} />);
    expect(screen.getByRole('link', { name: /View original post/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View source/i })).toBeInTheDocument();
  });

  describe('coauthors (Story 0.i6g)', () => {
    const coauthor1 = {
      accountId: 'coauthor-1',
      platform: 'instagram',
      displayName: 'Coauthor One',
      username: 'coauthor_one',
      profileImageUrl: 'https://example.com/coauthor-1.png',
      accountHref: '/instagram/coauthor_one',
      isSubscribed: false,
      isTogglePending: false,
    };
    const coauthor2 = {
      accountId: 'coauthor-2',
      platform: 'instagram',
      displayName: 'Coauthor Two',
      username: 'coauthor_two',
      profileImageUrl: 'https://example.com/coauthor-2.png',
      accountHref: '/instagram/coauthor_two',
      isSubscribed: true,
      isTogglePending: false,
    };

    it('renders one SubscribedAccountCard per coauthors entry below the Attributions section', () => {
      render(
        <EventDetailView
          {...fullProps}
          coauthors={[coauthor1, coauthor2]}
          onSubscribeToCoauthor={vi.fn()}
          onUnsubscribeFromCoauthor={vi.fn()}
          labels={{ ...fullProps.labels, coauthorsListAriaLabel: 'Co-authors' }}
        />
      );

      const list = screen.getByRole('list', { name: 'Co-authors' });
      const toggles = within(list).getAllByTestId('subscribe-toggle');
      expect(toggles).toHaveLength(2);
    });

    it('shows a viewer who may not follow every co-author, with a toggle only where they already follow', () => {
      render(
        <EventDetailView
          {...fullProps}
          coauthors={[coauthor1, coauthor2]}
          onUnsubscribeFromCoauthor={vi.fn()}
          labels={{ ...fullProps.labels, coauthorsListAriaLabel: 'Co-authors' }}
        />
      );

      const items = within(screen.getByRole('list', { name: 'Co-authors' })).getAllByRole('listitem');
      expect(within(items[0]).getByText('Coauthor One')).toBeInTheDocument();
      expect(within(items[0]).queryByTestId('subscribe-toggle')).not.toBeInTheDocument();
      expect(within(items[1]).getByTestId('subscribe-toggle')).toBeInTheDocument();
    });

    it('renders nothing when coauthors is empty/absent (no empty-state placeholder)', () => {
      render(<EventDetailView {...fullProps} coauthors={[]} />);
      expect(screen.queryByRole('list', { name: /co-authors/i })).not.toBeInTheDocument();

      cleanup();

      render(<EventDetailView {...fullProps} />);
      expect(screen.queryByRole('list', { name: /co-authors/i })).not.toBeInTheDocument();
    });

    it("reflects each row's own isSubscribed/isTogglePending independently", () => {
      render(
        <EventDetailView
          {...fullProps}
          coauthors={[coauthor1, { ...coauthor2, isTogglePending: true }]}
          onSubscribeToCoauthor={vi.fn()}
          onUnsubscribeFromCoauthor={vi.fn()}
          labels={{ ...fullProps.labels, coauthorsListAriaLabel: 'Co-authors' }}
        />
      );

      const list = screen.getByRole('list', { name: 'Co-authors' });
      const items = within(list).getAllByRole('listitem');
      expect(items).toHaveLength(2);

      const toggle1 = within(items[0]).getByTestId('subscribe-toggle');
      const toggle2 = within(items[1]).getByTestId('subscribe-toggle');
      expect(toggle1).toHaveAttribute('aria-busy', 'false');
      expect(toggle2).toHaveAttribute('aria-busy', 'true');
    });

    it("calls onSubscribeToCoauthor/onUnsubscribeFromCoauthor with the clicked row's own accountId, not always the first", () => {
      const onSubscribeToCoauthor = vi.fn();
      const onUnsubscribeFromCoauthor = vi.fn();

      render(
        <EventDetailView
          {...fullProps}
          coauthors={[coauthor1, coauthor2]}
          onSubscribeToCoauthor={onSubscribeToCoauthor}
          onUnsubscribeFromCoauthor={onUnsubscribeFromCoauthor}
          labels={{ ...fullProps.labels, coauthorsListAriaLabel: 'Co-authors' }}
        />
      );

      const list = screen.getByRole('list', { name: 'Co-authors' });
      const items = within(list).getAllByRole('listitem');

      // coauthor1 is not subscribed -> its toggle subscribes.
      fireEvent.click(within(items[0]).getByTestId('subscribe-toggle'));
      expect(onSubscribeToCoauthor).toHaveBeenCalledWith('coauthor-1');
      expect(onUnsubscribeFromCoauthor).not.toHaveBeenCalled();

      // coauthor2 is already subscribed -> its toggle unsubscribes.
      fireEvent.click(within(items[1]).getByTestId('subscribe-toggle'));
      expect(onUnsubscribeFromCoauthor).toHaveBeenCalledWith('coauthor-2');
      expect(onSubscribeToCoauthor).toHaveBeenCalledTimes(1);
    });
  });

  describe('sourcePosts (Story 3.6u)', () => {
    const primaryCoauthor = {
      accountId: 'coauthor-primary',
      platform: 'instagram',
      displayName: 'Primary Coauthor',
      username: 'primary_coauthor',
      profileImageUrl: 'https://example.com/coauthor-primary.png',
      accountHref: '/instagram/primary_coauthor',
      isSubscribed: false,
      isTogglePending: false,
    };
    const otherCoauthor = {
      accountId: 'coauthor-other',
      platform: 'instagram',
      displayName: 'Other Coauthor',
      username: 'other_coauthor',
      profileImageUrl: 'https://example.com/coauthor-other.png',
      accountHref: '/instagram/other_coauthor',
      isSubscribed: true,
      isTogglePending: false,
    };

    const primaryPost = {
      postId: 'post-primary',
      isPrimary: true,
      groupingReason: 'SINGLE_EVENT',
      extractedEventCount: 1,
      postedAt: '2026-08-09T10:00:00Z',
      sourcePostUrl: 'https://imginn.com/p/primary',
      originalPostUrl: 'https://instagram.com/p/primary',
      account: {
        accountId: 'acct-primary',
        platform: 'instagram',
        username: 'primary_account',
        displayName: 'Primary Account',
        profileImageUrl: 'https://example.com/acct-primary.png',
        accountHref: '/instagram/primary_account',
      },
      coauthors: [primaryCoauthor],
    };
    const manualPostEarly = {
      postId: 'post-manual-early',
      isPrimary: false,
      groupingReason: 'PROGRAM_LINEUP',
      extractedEventCount: 3,
      postedAt: '2026-08-08T10:00:00Z',
      sourcePostUrl: 'https://imginn.com/p/manual-early',
      originalPostUrl: 'https://instagram.com/p/manual-early',
      account: {
        accountId: 'acct-early',
        platform: 'instagram',
        username: 'early_account',
        displayName: 'Early Account',
        profileImageUrl: null,
        accountHref: '/instagram/early_account',
      },
      coauthors: [otherCoauthor],
    };
    const manualPostLate = {
      postId: 'post-manual-late',
      isPrimary: false,
      groupingReason: 'ROUNDUP',
      extractedEventCount: null,
      postedAt: '2026-08-07T10:00:00Z',
      sourcePostUrl: 'https://imginn.com/p/manual-late',
      originalPostUrl: null,
      account: null,
      coauthors: [],
    };

    it('1-post case renders exactly the existing Attributions + flat-coauthors branch (regression, AC4)', () => {
      render(
        <EventDetailView
          {...fullProps}
          sourcePosts={[primaryPost]}
          coauthors={[primaryCoauthor]}
          onSubscribeToCoauthor={vi.fn()}
          onUnsubscribeFromCoauthor={vi.fn()}
          labels={{ ...fullProps.labels, coauthorsListAriaLabel: 'Co-authors' }}
        />
      );

      // The existing single-post Attributions link is present (fullProps' own originalPostUrl).
      expect(screen.getByRole('link', { name: 'View original post' })).toBeInTheDocument();
      // The flat coauthors list renders, not a per-post structure.
      const list = screen.getByRole('list', { name: 'Co-authors' });
      expect(within(list).getAllByTestId('subscribe-toggle')).toHaveLength(1);
      // No "Primary" label in the single-post branch (EXPERIENCE.md §1).
      expect(screen.queryByText('Primary')).not.toBeInTheDocument();
    });

    it('does not render the multi-post branch at all when sourcePosts is absent (AC4 default path)', () => {
      render(<EventDetailView {...fullProps} />);
      expect(screen.queryByText('Primary')).not.toBeInTheDocument();
    });

    it('3-post case renders 3 entries in primary-first order with "Primary" on exactly one (AC5)', () => {
      render(
        <EventDetailView
          {...fullProps}
          sourcePosts={[primaryPost, manualPostEarly, manualPostLate]}
          labels={{ ...fullProps.labels, coauthorsListAriaLabel: 'Co-authors', sourcePostsPrimaryLabel: 'Primary' }}
        />
      );

      // Primary label renders exactly once.
      expect(screen.getAllByText('Primary')).toHaveLength(1);

      // Each post's account name renders.
      expect(screen.getByText('Primary Account')).toBeInTheDocument();
      expect(screen.getByText('Early Account')).toBeInTheDocument();

      // Order: primary-first-then-link-order, as given in the `sourcePosts` array --
      // Primary Account's markup appears before Early Account's in document order.
      const html = document.body.innerHTML;
      expect(html.indexOf('Primary Account')).toBeLessThan(html.indexOf('Early Account'));
    });

    it("each entry's own coauthors render independently, not the flat coauthors prop", () => {
      render(
        <EventDetailView
          {...fullProps}
          sourcePosts={[primaryPost, manualPostEarly, manualPostLate]}
          coauthors={[]}
          onSubscribeToCoauthor={vi.fn()}
          onUnsubscribeFromCoauthor={vi.fn()}
          labels={{ ...fullProps.labels, coauthorsListAriaLabel: 'Co-authors', sourcePostsPrimaryLabel: 'Primary' }}
        />
      );

      // Two coauthor lists (primary's + early's); manualPostLate has none and renders no list.
      const lists = screen.getAllByRole('list', { name: 'Co-authors' });
      expect(lists).toHaveLength(2);
      expect(within(lists[0]).getAllByTestId('subscribe-toggle')).toHaveLength(1);
      expect(within(lists[1]).getAllByTestId('subscribe-toggle')).toHaveLength(1);
    });

    it('replaces the single-post Attributions block entirely once sourcePosts.length > 1', () => {
      render(
        <EventDetailView
          {...fullProps}
          sourcePosts={[primaryPost, manualPostEarly]}
          labels={{ ...fullProps.labels, coauthorsListAriaLabel: 'Co-authors', sourcePostsPrimaryLabel: 'Primary' }}
        />
      );

      // The old single flat-coauthors list (keyed off fullProps' own coauthors prop,
      // which this test doesn't pass) must not appear as a second, separate list.
      const lists = screen.getAllByRole('list', { name: 'Co-authors' });
      // Only the per-post lists (one per post that has coauthors) -- not a 3rd, extra
      // flat-coauthors list layered on top.
      expect(lists).toHaveLength(2);
    });
  });

  describe('related events (Story 3.6u, AC6)', () => {
    const relatedLabels = {
      ...fullProps.labels,
      relatedEventsSectionAriaLabel: 'Related events',
      relatedEventsSeeAllLabel: (count: number) => `See all ${count} events`,
    };

    // Related events ended before today are hidden, so fixtures are dated relative to now.
    const futureDate = (offsetDays: number) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + offsetDays);
      return d.toISOString().split('T')[0];
    };

    const makeEvent = (id: string, eventName: string) => ({
      id,
      slug: `slug-${id}`,
      eventName,
      locationName: 'Some Venue',
      isMainSchedule: true,
      eventStartDate: futureDate(10),
      eventStartTime: '18:00',
      eventEndDate: null,
      eventEndTime: null,
    });

    it('renders nothing visible for a zero-event group (no empty-state placeholder)', () => {
      render(
        <EventDetailView
          {...fullProps}
          relatedEventGroups={[{ postId: 'p1', accountLabel: 'Events from Acme', events: [], totalCount: 0 }]}
          labels={relatedLabels}
        />
      );
      expect(screen.queryByText('Events from Acme')).not.toBeInTheDocument();
    });

    it('renders up to 5 events inline per group, with "See all N" beyond that', () => {
      const events = Array.from({ length: 7 }, (_, i) => makeEvent(`ev-${i}`, `Event ${i}`));
      render(
        <EventDetailView
          {...fullProps}
          relatedEventGroups={[{
            postId: 'p1',
            accountLabel: 'Events from Acme',
            events,
            totalCount: 7,
            seeAllHref: '/posts/instagram/image/abc/events',
          }]}
          labels={relatedLabels}
        />
      );

      expect(screen.getByText('Events from Acme')).toBeInTheDocument();
      expect(screen.getByText('Event 0')).toBeInTheDocument();
      expect(screen.getByText('Event 4')).toBeInTheDocument();
      expect(screen.queryByText('Event 5')).not.toBeInTheDocument();

      const seeAllLink = screen.getByText('See all 7 events');
      expect(seeAllLink.closest('a')).toHaveAttribute('href', '/posts/instagram/image/abc/events');
    });

    it('hides ended events and drops a group whose events have all ended', () => {
      const ended = { ...makeEvent('ev-old', 'Old Event'), eventStartDate: futureDate(-5), eventEndDate: futureDate(-4) };
      render(
        <EventDetailView
          {...fullProps}
          relatedEventGroups={[
            { postId: 'p1', accountLabel: 'Events from Mixed', events: [ended, makeEvent('ev-new', 'New Event')], totalCount: 2 },
            { postId: 'p2', accountLabel: 'Events from AllEnded', events: [ended], totalCount: 1 },
          ]}
          labels={relatedLabels}
        />
      );
      expect(screen.getByText('New Event')).toBeInTheDocument();
      expect(screen.queryByText('Old Event')).not.toBeInTheDocument();
      expect(screen.queryByText('Events from AllEnded')).not.toBeInTheDocument();
    });

    it('orders happening-now by earliest end, then upcoming by earliest start', () => {
      const ev = (id: string, start: number, end: number | null) => ({
        ...makeEvent(id, id),
        eventStartDate: futureDate(start),
        eventEndDate: end === null ? null : futureDate(end),
      });
      const events = [
        ev('Upcoming-late', 9, null),
        ev('Live-ends-later', -2, 6),
        ev('Upcoming-early', 3, null),
        ev('Live-ends-sooner', -1, 2),
      ];
      render(
        <EventDetailView
          {...fullProps}
          relatedEventGroups={[{ postId: 'p1', accountLabel: 'Events from Acme', events, totalCount: 4 }]}
          labels={relatedLabels}
        />
      );
      const names = screen.getAllByTestId('event-card-compact').map((el) => el.textContent ?? '');
      const order = ['Live-ends-sooner', 'Live-ends-later', 'Upcoming-early', 'Upcoming-late'];
      expect(order.map((n) => names.findIndex((t) => t.includes(n)))).toEqual([0, 1, 2, 3]);
    });

    it('shows the group note under the heading when the list of the post may be incomplete (AD-50), and nothing when there is none', () => {
      const group = { postId: 'p1', accountLabel: 'Events from Acme', events: [makeEvent('e1', 'First'), makeEvent('e2', 'Second')], totalCount: 2 };
      const { rerender } = render(
        <EventDetailView {...fullProps} relatedEventGroups={[{ ...group, note: 'This list may be incomplete.' }]} labels={relatedLabels} />
      );
      expect(screen.getByTestId('related-events-note')).toHaveTextContent('This list may be incomplete.');

      rerender(<EventDetailView {...fullProps} relatedEventGroups={[{ ...group, note: null }]} labels={relatedLabels} />);
      expect(screen.queryByTestId('related-events-note')).not.toBeInTheDocument();
    });

    it('shows the till tag only for events that have started and end after today', () => {
      const ev = (id: string, start: number, end: number) => ({
        ...makeEvent(id, id),
        eventStartDate: futureDate(start),
        eventEndDate: futureDate(end),
      });
      render(
        <EventDetailView
          {...fullProps}
          relatedEventGroups={[{
            postId: 'p1',
            accountLabel: 'Events from Acme',
            events: [ev('Live', -1, 3), ev('Upcoming', 2, 4), ev('EndsToday', -1, 0)],
            totalCount: 3,
          }]}
          labels={relatedLabels}
        />
      );
      const cards = screen.getAllByTestId('event-card-compact');
      const card = (name: string) => cards.find((c) => (c.textContent ?? '').includes(name))!;
      expect(card('Live').textContent).toContain('till');
      expect(card('Upcoming').textContent).not.toMatch(/\btill\b/);
      expect(card('EndsToday').textContent).not.toMatch(/\btill\b/);
    });

    it('does not render a "See all" link when totalCount is within the inline cap', () => {
      const events = Array.from({ length: 3 }, (_, i) => makeEvent(`ev-${i}`, `Event ${i}`));
      render(
        <EventDetailView
          {...fullProps}
          relatedEventGroups={[{
            postId: 'p1',
            accountLabel: 'Events from Acme',
            events,
            totalCount: 3,
            seeAllHref: '/posts/instagram/image/abc/events',
          }]}
          labels={relatedLabels}
        />
      );

      expect(screen.queryByText(/See all/)).not.toBeInTheDocument();
    });

    it('renders a loading skeleton with aria-busy="true" and no groups while isRelatedEventsLoading', () => {
      render(
        <EventDetailView
          {...fullProps}
          isRelatedEventsLoading={true}
          labels={relatedLabels}
        />
      );

      const region = screen.getByLabelText('Related events');
      expect(region).toHaveAttribute('aria-busy', 'true');
      expect(screen.queryByText('Events from Acme')).not.toBeInTheDocument();
    });

    it('calls onRelatedEventClick with the clicked event, not always the first', () => {
      const onRelatedEventClick = vi.fn();
      const events = [makeEvent('ev-a', 'Event A'), makeEvent('ev-b', 'Event B')];
      render(
        <EventDetailView
          {...fullProps}
          relatedEventGroups={[{ postId: 'p1', accountLabel: 'Events from Acme', events, totalCount: 2 }]}
          onRelatedEventClick={onRelatedEventClick}
          labels={relatedLabels}
        />
      );

      fireEvent.click(screen.getByText('Event B'));
      expect(onRelatedEventClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'ev-b' }));
    });
  });

  describe('schedule date/time formatting (venue wall-clock values from the DB)', () => {
    const base = minimalProps;
    const renderWith = (schedule: Record<string, unknown>) =>
      render(<EventDetailView {...base} schedules={[{ id: 's1', ...schedule } as unknown as ComponentProps<typeof EventDetailView>['schedules'][number]]} />);

    it('shows the start and end time of a same-day schedule from date + HH:MM:SS strings', () => {
      renderWith({ eventStartDate: '2026-10-12', eventStartTime: '19:00:00', eventEndDate: '2026-10-12', eventEndTime: '21:30:00' });
      expect(screen.getByText('Mon, Oct 12, 2026, 7:00 PM - 9:30 PM')).toBeInTheDocument();
    });

    it('shows start time only when there is no end time', () => {
      renderWith({ eventStartDate: '2026-10-12', eventStartTime: '09:15:00', eventEndDate: null, eventEndTime: null });
      expect(screen.getByText('Mon, Oct 12, 2026, 9:15 AM')).toBeInTheDocument();
    });

    it('shows each end of a multi-day schedule with its own time', () => {
      renderWith({ eventStartDate: '2026-10-12', eventStartTime: '10:00:00', eventEndDate: '2026-10-14', eventEndTime: '18:00:00' });
      expect(screen.getByText('Mon, Oct 12, 2026, 10:00 AM - Wed, Oct 14, 2026, 6:00 PM')).toBeInTheDocument();
    });

    it('shows no time of day for a date-only schedule', () => {
      renderWith({ eventStartDate: '2026-10-12', eventStartTime: null, eventEndDate: null, eventEndTime: null });
      expect(screen.getByText('Mon, Oct 12, 2026')).toBeInTheDocument();
    });
  });
});

/** Stands in for the action panel: a control outside the view that owns the dialog's open state. */
function DialogHarness(props: React.ComponentProps<typeof EventDetailView>) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen(true)}>
        Open calendar dialog
      </button>
      <EventDetailView {...props} addToCalendarDialog={{ open, onOpenChange: setOpen, triggerRef: ref }} />
    </>
  );
}

// Story 11.33 part B: the add-to-calendar dialog does not list a `month` row (the API refuses its id).
describe('EventDetailView add-to-calendar dialog and month rows (Story 11.33 part B)', () => {
  afterEach(() => {
    cleanup();
  });
  it('lists the day rows and leaves the month row out', () => {
    render(
      <EventDetailView
        eventName="Fictional Fest"
        location="Fictional Hall"
        schedules={[
          { id: 'day-1', eventStartDate: '2027-05-10', title: 'Day row', datePrecision: 'day' },
          { id: 'month-1', eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', title: 'Month row', datePrecision: 'month' },
        ]}
        labels={{ ...bodyTestLabels, addToCalendarDialogTitle: 'Select Schedules', addToCalendarConfirmLabel: 'Confirm', addToCalendarCancelLabel: 'Cancel', defaultScheduleTitle: 'Schedule' } as never}
        onAddToCalendar={vi.fn()}
        addToCalendarDialog={{ open: true, onOpenChange: vi.fn() }}
      />,
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Day row')).toBeInTheDocument();
    expect(within(dialog).queryByText('Month row')).toBeNull();
  });

  it('keeps the ticks when the parent re-renders while the dialog is open (the filtered list is memoized)', () => {
    const schedules = [
      { id: 'day-1', eventStartDate: '2027-05-10', title: 'Day row', datePrecision: 'day' },
      { id: 'day-2', eventStartDate: '2027-05-12', title: 'Second row', datePrecision: 'day' },
      { id: 'month-1', eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', title: 'Month row', datePrecision: 'month' },
    ] as never;
    const labels = { ...bodyTestLabels, addToCalendarDialogTitle: 'Select Schedules', addToCalendarConfirmLabel: 'Confirm', addToCalendarCancelLabel: 'Cancel', defaultScheduleTitle: 'Schedule' } as never;
    const view = (eventName: string) => (
      <EventDetailView
        eventName={eventName}
        location="Fictional Hall"
        schedules={schedules}
        labels={labels}
        onAddToCalendar={vi.fn()}
        addToCalendarDialog={{ open: true, onOpenChange: vi.fn() }}
      />
    );
    const { rerender } = render(view('Fictional Fest'));
    const box = within(screen.getByRole('dialog')).getAllByRole('checkbox')[0];
    fireEvent.click(box);
    expect(within(screen.getByRole('dialog')).getAllByRole('checkbox')[0]).toBeChecked();
    rerender(view('Fictional Fest, renamed'));
    expect(within(screen.getByRole('dialog')).getAllByRole('checkbox')[0]).toBeChecked();
  });
});

// Story 11.33 part B review: the related-events compact card never prints the first day of a month as a day and never reads live.
describe('EventDetailView related events and month rows (Story 11.33 part B review)', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const month = { id: 'ev-m', slug: 'ev-m', eventName: 'Month Event', isMainSchedule: true, datePrecision: 'month', eventStartDate: '2027-05-01', eventEndDate: '2027-05-31' };
  const day = { id: 'ev-d', slug: 'ev-d', eventName: 'Day Event', isMainSchedule: true, eventStartDate: '2027-05-01', eventEndDate: '2027-05-31' };
  const labels = {
    ...bodyTestLabels,
    scheduleStatusThisMonth: 'This month',
    scheduleStatusMonthUpcoming: 'Upcoming',
    scheduleStatusMonthEnded: 'Ended',
  } as never;
  const renderRelated = (events: object[]) =>
    render(
      <EventDetailView
        eventName="Fictional Fest"
        location="Fictional Hall"
        schedules={[]}
        labels={labels}
        locale="en-US"
        relatedEventGroups={[{ postId: 'p1', accountLabel: 'Events from Acme', events: events as never, totalCount: events.length }]}
      />,
    );

  it('shows the month and year in the date box and "This month" during the month, not a day or a live status', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-05-10T10:00:00Z'));
    renderRelated([month]);
    const card = screen.getByTestId('event-card-compact');
    expect(within(card).getByText('May')).toBeInTheDocument();
    expect(within(card).getByText('2027')).toBeInTheDocument();
    expect(within(card).queryByText('1')).toBeNull();
    expect(within(card).getByText('This month')).toBeInTheDocument();
    expect(within(card).queryByText(/Ends|Happening|Today/i)).toBeNull();
  });

  it('reads Upcoming the day before the month and Ended the day after its last day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-04-30T10:00:00Z'));
    const { unmount } = renderRelated([month]);
    expect(screen.getByText('Upcoming')).toBeInTheDocument();
    unmount();
    // After the last day the related list hides the row (ended), so the pill is not reachable here: the card test pins "Ended".
    vi.setSystemTime(new Date('2027-06-01T10:00:00Z'));
    renderRelated([month]);
    expect(screen.queryByTestId('event-card-compact')).toBeNull();
  });

  it('a month row never sorts as happening now: a day event that started earlier comes first, a day row is unchanged', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-05-10T10:00:00Z'));
    const running = { ...day, id: 'ev-r', slug: 'ev-r', eventName: 'Running Event', eventStartDate: '2027-05-08', eventEndDate: '2027-05-20' };
    renderRelated([month, running]);
    const names = screen.getAllByTestId('event-card-compact').map((c) => c.textContent ?? '');
    expect(names[0]).toContain('Running Event');
    expect(names[1]).toContain('Month Event');
  });

  it('a day row with the same dates keeps its date box and live status (unchanged)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-05-10T10:00:00Z'));
    renderRelated([day]);
    const card = screen.getByTestId('event-card-compact');
    expect(within(card).queryByText('2027')).toBeNull();
    expect(within(card).queryByText('This month')).toBeNull();
  });

  it('a malformed month row (not one whole month) falls back to the normal box', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-05-10T10:00:00Z'));
    renderRelated([{ ...month, eventEndDate: '2027-05-28' }]);
    expect(within(screen.getByTestId('event-card-compact')).queryByText('This month')).toBeNull();
  });
});

// BUG-261224-wu4: the related-event cards of a day row take the caller's words, not the compact card's English defaults.
describe('EventDetailView related events: localized words of day rows', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const future = { id: 'ev-f', slug: 'ev-f', eventName: 'Future Event', isMainSchedule: true, eventStartDate: '2027-05-08' };
  const running = { id: 'ev-r', slug: 'ev-r', eventName: 'Running Event', isMainSchedule: true, eventStartDate: '2027-04-28', eventEndDate: '2027-05-20', applicableDaysOfWeek: ['MON'] };

  it('shows the Indonesian status words and TILL tag it is given', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-05-01T10:00:00Z'));
    render(
      <EventDetailView
        eventName="Fictional Fest"
        location="Fictional Hall"
        schedules={[]}
        labels={{ ...bodyTestLabels, relatedCardLabels: { tillLabel: 's.d.', statusInDays: '{n} hari lagi', statusHappeningNow: 'Hari ini', dayOfWeekLabels: { MON: 'Senin' }, repeatBadgeAriaLabel: (days: string[]) => `Berulang setiap ${days.join(', ')}` } } as never}
        locale="id-ID"
        relatedEventGroups={[{ postId: 'p1', accountLabel: 'Events from Acme', events: [future, running] as never, totalCount: 2 }]}
      />,
    );
    expect(screen.getByText(/hari lagi/)).toBeInTheDocument();
    expect(screen.getByText('s.d.')).toBeInTheDocument();
    expect(screen.getByText('Hari ini')).toBeInTheDocument();
    expect(screen.getByLabelText('Berulang setiap Senin')).toBeInTheDocument();
    expect(screen.queryByText(/^In \d+ days$|^till$|^Now$/i)).toBeNull();
  });
});

