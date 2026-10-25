# Season Saver - Chrome Extension

> Save and restore your browser sessions easily with modern Side Panel & Popup support.

![Version](https://img.shields.io/badge/version-1.1.0-blue.svg)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-success.svg)

---

## 🇬🇪 ქართული აღწერა (Georgian)

**Season Saver** არის Chrome-ის გაფართოება (Extension), რომელიც გაძლევთ საშუალებას შეინახოთ, დაახარისხოთ და ერთი დაწკაპუნებით აღადგინოთ თქვენი ბრაუზერის ჩანართები (Tabs) და სესიები Side Panel-ის მეშვეობით.

### ✨ ძირითადი ფუნქციები
- 💾 **სესიების შენახვა:** მიმდინარე ფანჯრის ყველა ჩანართის მყისიერი შენახვა სახელითა და ფერით.
- ⚡ **Quick Save:** სწრაფი შენახვა ავტომატური თარიღის სახელით.
- 🔄 **სესიის აღდგენა:** შენახული ჩანართების გახსნა background რეჟიმში.
- 🎨 **თემები (Theme Support):** Light, Dark და System თემები.
- 🏷️ **ფერადი კატეგორიები:** სესიების მარკირება სასურველი ფერით.
- 📊 **სტატისტიკა:** შენახული სესიების, ჩანართებისა და ყველაზე ხშირად გამოყენებული სესიის ჩვენება.
- 📤 **Export / Import:** სესიების სარეზერვო ასლის (JSON) ექსპორტი და იმპორტი.
- 🔍 **ძიება და სორტირება:** სესიების სწრაფი ფილტრაცია და ძიება.

---

### 🚀 ინსტალაცია Chrome-ში (Developer Mode)

1. გახსენით Google Chrome და გადადით მისამართზე: `chrome://extensions/`
2. ზედა მარჯვენა კუთხეში ჩართეთ **Developer mode** (დეველოპერის რეჟიმი).
3. დააჭირეთ **Load unpacked** (ჩატვირთვა არქივის გარეშე).
4. აირჩიეთ ეს საქაღალდე (`Season Saver Extension`).

---

### 🔢 ვერსიის ავტომატური განახლება (Automatic Versioning)

პროექტში ჩაშენებულია ვერსიის ავტომატური კონტროლის სისტემა (`manifest.json` და `package.json`):

1. **ავტომატური Git Pre-commit Hook:**
   ნებისმიერი ცვლილების (`.js`, `.html`, `.css`, `icons`) დაქომითებისას (`git commit`) სისტემა ავტომატურად ზრდის patch ვერსიას (მაგ. `1.1.0` -> `1.1.1`) და ამატებს მას ქომითში.
   
   ჰუკის გააქტიურება ლოკალურად:
   ```bash
   npm run prepare
   # ან
   git config core.hooksPath .githooks
   ```

2. **ხელით ვერსიის გაზრდა (npm scripts):**
   ```bash
   npm run bump        # Patch: 1.1.0 -> 1.1.1
   npm run bump:minor  # Minor: 1.1.0 -> 1.2.0
   npm run bump:major  # Major: 1.1.0 -> 2.0.0
   ```

3. **GitHub Actions:**
   `main` ბრენჩზე ყოველი push-ის დროს მოწმდება ვერსიის ვალიდურობა და ავტომატურად იქმნება შესაბამისი Git Tag (`v1.1.0`, `v1.1.1`...).

---

## 🇺🇸 English Description

**Season Saver** is a Manifest V3 Chrome Extension providing session and tab management directly from the browser's side panel.

### Features
- Save, restore, edit, duplicate and delete tab sessions
- Side panel integration (`chrome.sidePanel`)
- Quick-save shortcut button
- Theme switching (Light / Dark / System)
- Color-coding for sessions
- Session stats & usage tracking
- JSON import and export
- Automated semantic versioning on every commit & GitHub release tags
