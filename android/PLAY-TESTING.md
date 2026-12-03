# Google Play internal test

Android 0.78 targets API 36 with AGP 8.13.2 and Gradle 8.13. CI builds the debug phone APK and an unsigned, non-debuggable release AAB. Both debug and release unit checks run; CI also checks the actual merged release manifest for target API 36 and absence of `debuggable=true`.

The WebView receives the usable window area after system bars, display cutouts and the keyboard are reserved by its native container. Android 13+ back gestures use `OnBackInvokedDispatcher`; older Android versions retain the legacy back entry point. Back closes web dialogs before leaving the activity.

The release AAB must be signed locally with the app's private upload key before uploading to Play Console. Google Play manages the distribution signing key. Keep the upload keystore and its password outside the repository and outside public Actions artifacts; retain a private backup for future updates. An upload certificate is public and may be retained separately. The existing debug certificate is for direct APK testing only.

Internal App Sharing needs the app to have been published on a track accessible to its testers. For the first version, use the internal testing track. Restrict its tester list to the intended accounts. Install from the resulting Google Play test link to test the Android Auto launcher and native car session. An APK installed directly on the phone does not establish real-car availability.

Physical Android, Android Auto, GPS and audio testing remain necessary after installing the Play version. A successful build or template test alone does not verify a car head unit.
