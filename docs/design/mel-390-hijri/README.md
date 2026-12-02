# Hijri date and settings: designs (MEL-390)

The final designs for MEL-390, exported from the Claude Design canvas
"Hijri date and settings (MEL-339)"
(https://claude.ai/artifact/MDe9PchAfrjTe318jeNjrv, Final designs page), so
that any agent or person can read them without access to the canvas.

Each file is one sub-issue's screens. Each screen is a static snapshot of an
artboard as plain HTML with inline styles: the copy, layout, colours and font
sizes are the design. Open a file in a browser to see it, or read the markup.
Every file starts with the canvas's own rules note.

| File | Issue | Screens |
| -- | -- | -- |
| `MEL-391-designs.html` | MEL-391 Hijri date on Home, with its settings | Home (Gregorian first and Hijri first, as Rajab and January begin), Settings' Hijri calendar section, the Hijri date screen |
| `MEL-392-designs.html` | MEL-392 Hijri month view | Month screen in both modes, both month pickers, a whole Gregorian and a whole Hijri month |
| `MEL-393-designs.html` | MEL-393 Ramadan and Eid announcements | London's 29 Ramadan question and each answer, Istanbul's Eid Mubarak |
| `MEL-394-designs.html` | MEL-394 Hijri date on the widgets | Android widget appearance, iOS Edit Widget |
| `research.html` | MEL-390 | Who decides the Hijri date, country by country |

Read them with these in mind:

- **Sample data.** Times and dates are the design's examples (Istanbul and
  London, December 2026 to March 2027). Tests assert against the timetable, as
  CLAUDE.md says, never against these.
- **Snapshots, not code.** Buttons do nothing; interactive screens are saved in
  the states that matter. Build the screens with the app's own Ionic
  components and CSS rather than pasting this markup.
- **The issues decide.** Where an issue's description and a design differ, the
  issue says which wins.
