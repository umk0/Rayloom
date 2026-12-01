# Localization

English is the source language for new messages. The repository has an English README and a separate Russian README. Initial app coverage includes navigation, first launch and the update experience. Primary workspace controls are available in English and Russian. Other screens, native dialogs, error details and plugins can still use their original language.

The initial catalog includes English, Spanish, French, Portuguese, German, Russian, Ukrainian, Polish, Italian, Turkish, Simplified Chinese, Traditional Chinese, Hindi, Bengali, Arabic, Urdu, Indonesian, Japanese and Korean. Priorities combine total speaker counts, existing UI coverage and community review. [Ethnologue 200](https://www.ethnologue.com/insights/ethnologue200/).

## Contribute a translation

- Add or update the message in `shared/locale.mjs`, aligned with the English key list. Keep placeholders such as `{version}` intact.
- Use concise wording that fits controls. Check the update screen and the first-launch dialog, including long labels, keyboard focus and right-to-left text.
- Preserve identifiers, paths, units, vendor names and model names.
- Run `npm test` and include screenshots if the change affects layout. Add native-speaker review when available.

The language setting follows the system by default and can be overridden in Settings. Remaining priorities are the main lighting workspace, device and scene workflows, effect labels, runtime errors and native packaging dialogs.
