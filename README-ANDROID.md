# ZAYGRAM — Mashruuca Rasmiga ah ee Android App (APK / Play Store)

Faylkan ZIP-ka ah waxa laga saaray dhammaan waxyaabihii Web App-ka (`manifest.webmanifest` iyo `service-worker.js`), waxaana loo beddelay **mashruuc Android dhab ah (Native Android Project)** oo leh:
- **Package Name:** `com.zaygram.mobile`
- **App Name:** `ZAYGRAM`
- **Icons:** Dhammaan cabbirrada Android (`mdpi`, `hdpi`, `xhdpi`, `xxhdpi`, `xxxhdpi`)
- **Permissions:** Kamaradda (Camera), Codka/Wicitaannada (Microphone), Sawirrada & Muuqaallada (Media), iyo Internet-ka.
- **Database & Payments:** Dhammaan koodhkaaga Supabase iyo lacag-bixinta way ku dhex jiraan.

---

## Sida looga soo saaro faylka `.apk` ee la dajisto (2 Hab oo Fudud)

### Habka 1: Adigoon wax barnaamij ah ku shuban kombiyuutarka (GitHub Auto-Builder — 2 Daqiiqo)
1. Sameyso akoon bilaash ah **GitHub.com**, kadibna samee **New Repository** (tusaale: `zaygram-android`).
2. Soo geli (*Upload*) dhammaan faylasha ku jira ZIP-kan (oo ay ku jirto galka qarsoon ee `.github/workflows/build-apk.yml`).
3. Marka ay dhammaato soo gelintu, taabo qaybta **Actions** ee dusha sare.
4. Sug ilaa 2 daqiiqo inta uu ka dhammaanayo *Build ZAYGRAM Android APK*.
5. Hoos u deg qaybta **Artifacts**, waxaad ka heli doontaa **`ZAYGRAM-Android-APK`** — soo dajiso, fur ZIP-ka, waxaa ku dhex jira faylka **`app-debug.apk`** oo si caadi ah loogu shuban karo telefoon kasta oo Android ah!

### Habka 2: Android Studio (Kombiyuutarkaaga)
1. Fur **Android Studio** -> dooro **Open** -> dooro galka **`android/`** ee ku dhex jira mashruucan.
2. Sug inta uu Gradle diyaarinayo mashruuca.
3. Dusha sare ka dooro **Build** -> **Build Bundle(s) / APK(s)** -> **Build APK(s)** (ama **Generate Signed Bundle / APK** haddii aad Play Store gelinayso).
