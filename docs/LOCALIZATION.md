# Localization

Rayloom ships with English and Russian. On first launch it follows the system language. Change it in **Settings → Language**. Rayloom uses the English text for each missing or invalid translation.

## Add a language

1. Copy `shared/locales/en.json`. Name the copy with a BCP 47 language tag, such as `fr.json` or `pt-BR.json`.
2. Set `name` to the language name, as speakers would write it. Set `direction` to `ltr` or `rtl`.
3. Translate the values under `messages`. Keep the keys and placeholders, such as `{version}`, in each value. Keep product names, hardware model names, and units intact.
4. Put the file in `shared/locales` for inclusion in the app, or in the `locales` folder inside an existing Rayloom profile to try it locally. On a default Windows installation the profile is `%LOCALAPPDATA%\Rayloom`. Return to the Rayloom window and choose your language in Settings. Rayloom checks for translation files when it opens or regains focus.

A minimal `fr.json` file looks like this.

```json
{
  "name": "Français",
  "direction": "ltr",
  "messages": {
    "settings": "Paramètres",
    "available": "Rayloom {version} est disponible"
  }
}
```

Use suffixes such as `.one` and `.other` for count-dependent messages. Rayloom selects the suffix with `Intl.PluralRules` and passes the number as `{count}`. When an English key has an `.other` form, translators can add the plural forms their language uses.

## Add or change a message

Give the message a stable key and update both bundled JSON catalogs. Render full sentences with named placeholders to let translators change word order. Keep internal identifiers, user-provided names, and diagnostic values outside the translation catalog.

Run `node --test tests/locale.test.mjs` and check the affected screens in English and Russian. For a new locale, also check longer labels, keyboard focus, and right-to-left layout if applicable.
