# WeAreHere manuals

Choose a language and a guide. These manuals describe the platform as it is implemented today. The traveler and leader client app is still in development, so the user guides explain tasks and platform behavior rather than mobile screens.

| Language | Admin guide                         | User guide                          |
| -------- | ----------------------------------- | ----------------------------------- |
| English  | [Admin guide](./en/admin-guide.md)  | [User guide](./en/user-guide.md)    |
| فارسی    | [راهنمای مدیر](./fa/admin-guide.md) | [راهنمای کاربر](./fa/user-guide.md) |
| العربية  | [دليل المسؤول](./ar/admin-guide.md) | [دليل المستخدم](./ar/user-guide.md) |

## Offline HTML site

From the repository root:

```bash
pnpm docs:manual
```

Then open [`site/index.html`](./site/index.html) in a browser. The generated site includes a language switcher and right-to-left layout for Persian and Arabic. It does not need a network connection.

## Screenshots

Admin console screenshots live in [`images/`](./images/) and are referenced from a short appendix in each admin guide. The current Vue admin shell is being replaced by a fuller admin panel, so those images will be refreshed after that work lands. The task-oriented admin sections are written around platform concepts and should stay valid.

To recapture screenshots after the stack is running:

```bash
node scripts/capture-admin-screenshots.mjs
```
