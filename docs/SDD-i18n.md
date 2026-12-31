# Internationalization (i18n) System Documentation

## Overview

The pages speak three languages. The texts are in `static/js/i18n.js` (one table per language) and `static/js/i18n-admin.js` (one entry per key: English, Traditional Chinese, Simplified Chinese); the second is laid over the first on every page.

## Supported Languages

| Language Code | Display Name |
|--------------|--------------|
| `en` | English |
| `zh-TW` | 繁體中文 (Traditional Chinese) |
| `zh-CN` | 简体中文 (Simplified Chinese) |

## How It Works

### 1. Translation Keys

All translatable text is stored in `/static/js/i18n.js` with the following structure:

```javascript
const i18n = {
    translations: {
        'en': {
            key1: 'English text',
            key2: 'More text',
            // ...
        },
        'zh-TW': {
            key1: '繁體中文',
            key2: '更多文字',
            // ...
        },
        'zh-CN': {
            key1: '简体中文',
            key2: '更多文字',
            // ...
        }
    }
};
```

### 2. In a Vue template

```html
<button>{{ t('save') }}</button>
<input :placeholder="t('searchDevices')">
```

### 3. In a script

```javascript
import { say, t } from '../base.js';
say(t('settingsSaved'), 'success');
```

### 4. Placeholder Replacement

```javascript
// In i18n.js:
discoveredDevices: 'Discovered {count} devices, added {added} new'

// In code:
t('discoveredDevices', { count: data.discovered_count, added: data.added_count })
```

## Translation Key Categories

| Category | Examples |
|----------|----------|
| Navigation | `topology`, `devices`, `alerts`, `groups`, `settings` |
| Common Actions | `save`, `cancel`, `delete`, `edit`, `add`, `close` |
| Alert Details | `device`, `message`, `timeline`, `status`, `triggeredAt` |
| Settings | `snmpTestingTools`, `targetIp`, `communityString` |
| Dynamic Messages | `testing`, `discovering`, `discoveryComplete` |

## Adding New Translations

1. Add the key in **all three languages**, in `i18n.js` or `i18n-admin.js`, not in both
2. Use meaningful, camelCase key names
3. Write `t('keyName')`, or `t(condition ? 'one' : 'other')`: the tests read the keys from the source
4. A key put together from a prefix (`t('role_' + role)`) needs the prefix and its endings in `BUILT` in `tests/test_static_assets.py`

`tests/test_static_assets.py` fails when a page asks for a key that does not exist, when a language is missing one, when a key is there twice, when nothing asks for a key any more, and when a word stands in a template without `t()`.

## Language Switching

Language preference is stored in `localStorage` under the key `language`. The system:

1. Checks for saved preference on page load
2. Defaults to English if no preference exists
3. Changes every text on the page at once, without loading it again
