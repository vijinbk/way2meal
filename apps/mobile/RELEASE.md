# Building the Android app

Phase 1 ships a signed APK shared directly (no Play Store). Builds run on Expo's
EAS Build service.

## One-time setup (needs your decision)

EAS Build requires an **Expo account**. It has a free tier with a limited number
of builds per month; paid plans exist but aren't needed for occasional APKs.
Nothing has been set up yet.

1. Create an Expo account at expo.dev.
2. `cd apps/mobile && npx eas-cli@latest login`
3. `npx eas-cli@latest init` — links this app to your account (writes the project id into app.json).
4. Replace `https://api.example.invalid/v1` in `eas.json` with the deployed API URL.

## Build a signed APK

```bash
cd apps/mobile
npx eas-cli@latest build -p android --profile preview
```

On the first build EAS offers to generate the Android keystore and stores it
for you; keep using the same keystore so updates install over the old app.
The build page gives a download link and QR code to share with customers.

## Profiles

| Profile       | Output                            | Use                                      |
| ------------- | --------------------------------- | ---------------------------------------- |
| `development` | APK with dev client               | testing native changes with `expo start` |
| `preview`     | signed APK, internal distribution | sharing with customers in Phase 1        |
| `production`  | AAB                               | Google Play (Phase 2)                    |
