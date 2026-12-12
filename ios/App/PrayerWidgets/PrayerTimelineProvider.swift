import WidgetKit

/** Hands WidgetKit the entries PrayerTimeline builds from the stored payload. */
struct PrayerTimelineProvider<Intent: SettingsIntent>: AppIntentTimelineProvider {
    typealias Entry = PrayerEntry

    func placeholder(in context: Context) -> PrayerEntry {
        .sample()
    }

    func snapshot(for configuration: Intent, in context: Context) async -> PrayerEntry {
        // The gallery shows a preview before anything has been set up.
        if context.isPreview {
            return .sample(settings: configuration.settings)
        }
        return build(configuration, size: context.displaySize).entries.first ?? .sample(settings: configuration.settings)
    }

    func timeline(for configuration: Intent, in context: Context) async -> Timeline<PrayerEntry> {
        let (entries, reload) = build(configuration, size: context.displaySize)
        return Timeline(entries: entries, policy: reload == .atEnd ? .atEnd : .never)
    }

    private func build(_ configuration: Intent, size: CGSize) -> (entries: [PrayerEntry], reload: PrayerTimeline.Reload) {
        let store = WidgetStore.shared
        let raw = store?.read()
        let payload = WidgetPayload.parse(raw)
        var (entries, reload) = PrayerTimeline.build(
            payload: payload, now: Self.previewNow(payload), settings: configuration.settings
        )
        #if DEBUG
        entries = Self.rebased(entries, from: payload)
        #endif

        // Why the widget would be empty, for the log and Debug builds.
        let reason: String
        if store == nil {
            reason = "no App Group"
        } else if raw == nil {
            reason = "nothing written to the App Group yet"
        } else if payload == nil {
            reason = "a payload it cannot read (\(raw?.count ?? 0) bytes)"
        } else {
            reason = "the written times have run out"
        }
        // WidgetKit archives a whole timeline's pictures at once and refuses
        // the lot past a few MB: Sea's, drawn at the screen's scale, hold
        // fewer entries and reload sooner (SeaPainter.entryLimit).
        if entries.first?.sky?.sea != nil {
            let limit = SeaPainter.entryLimit(for: size)
            if entries.count > limit {
                entries = Array(entries.prefix(limit))
                reload = .atEnd
            }
        }
        if entries.first.map({ $0.content == .empty }) ?? true {
            NSLog("PrayerWidget: timeline is empty: %@", reason)
        } else {
            NSLog("PrayerWidget: timeline of %d entries", entries.count)
        }
        entries = entries.map { entry in
            guard entry.content == .empty else { return entry }
            var noted = entry
            noted.note = reason
            return noted
        }
        return (entries, reload)
    }

    /// The pinned moment in a debug build, otherwise the real clock.
    private static func previewNow(_ payload: WidgetPayload?) -> Date {
        #if DEBUG
        if let pinned = payload?.previewAt {
            return Date(timeIntervalSince1970: Double(pinned) / 1000)
        }
        #endif
        return Date()
    }

    #if DEBUG
    /// Moves a timeline built at the pinned moment onto the real clock, so
    /// WidgetKit shows it now and the countdown is the time that was left
    /// then. The dates and prayer rows stay the pinned day's.
    private static func rebased(_ entries: [PrayerEntry], from payload: WidgetPayload?) -> [PrayerEntry] {
        guard let pinned = payload?.previewAt else { return entries }
        let shift = Date().timeIntervalSince1970 - Double(pinned) / 1000
        return entries.map { entry in
            let content: PrayerEntry.Content
            switch entry.content {
            case .empty:
                content = .empty
            case .times(let times):
                content = .times(PrayerEntry.Times(
                    location: times.location,
                    dateLabel: times.dateLabel,
                    otherDate: times.otherDate,
                    hijriLabel: times.hijriLabel,
                    prayers: times.prayers,
                    nextIndex: times.nextIndex,
                    nextName: times.nextName,
                    nextTime: times.nextTime,
                    nextAt: times.nextAt.addingTimeInterval(shift),
                    minutesLeft: times.minutesLeft
                ))
            }
            return PrayerEntry(
                date: entry.date.addingTimeInterval(shift),
                settings: entry.settings,
                content: content,
                note: entry.note,
                sky: entry.sky
            )
        }
    }
    #endif
}
