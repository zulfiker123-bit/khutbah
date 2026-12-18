import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ANDROID_DIR = path.join(ROOT, 'android');
const RES_DIR = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res');
const ICON_SRC = path.join(ROOT, 'public', 'pwa-512x512.png');
const MASKABLE_SRC = path.join(ROOT, 'public', 'pwa-maskable-512x512.png');

const BG_HEX = '#024B1F';
const PRIMARY_HEX = '#054d16';
const PRIMARY_DARK_HEX = '#043b11';
const ACCENT_HEX = '#D4AF37';
const APP_ID = 'com.khutbatuzulfikar.app';
const APP_NAME = 'খুতবাতু জুলফিকার';

if (!fs.existsSync(ANDROID_DIR)) {
  console.error('Missing android/ directory. Run `npx cap add android` first.');
  process.exit(1);
}

function detectImageMagick() {
  for (const bin of ['magick', 'convert']) {
    try {
      execFileSync(bin, ['-version'], { stdio: 'ignore' });
      return bin;
    } catch {
      // try next candidate
    }
  }
  throw new Error('ImageMagick (magick/convert) is required to generate Android icons.');
}

const IM = detectImageMagick();

function runIm(args) {
  execFileSync(IM, args, { stdio: 'inherit' });
}

function getImageSize(filePath) {
  const args = IM === 'magick' ? ['identify', '-format', '%wx%h', filePath] : ['-format', '%wx%h', filePath];
  const bin = IM === 'magick' ? 'magick' : 'identify';
  const out = execFileSync(bin, args, { encoding: 'utf8' }).trim();
  const [w, h] = out.split('x').map((v) => Number.parseInt(v, 10));
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    throw new Error(`Unable to read image size for ${filePath}: "${out}"`);
  }
  return { w, h };
}

function writeXml(relPath, content) {
  const full = path.join(RES_DIR, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, `${content.trimStart()}`, 'utf8');
}

// 1. Theme colors, adaptive icon background, splash theme, and UTF-8 Bangla app name
writeXml(
  'values/colors.xml',
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">${PRIMARY_HEX}</color>
    <color name="colorPrimaryDark">${PRIMARY_DARK_HEX}</color>
    <color name="colorAccent">${ACCENT_HEX}</color>
</resources>
`
);

writeXml(
  'values/ic_launcher_background.xml',
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${BG_HEX}</color>
</resources>
`
);

writeXml(
  'values/strings.xml',
  `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">${APP_NAME}</string>
    <string name="title_activity_main">${APP_NAME}</string>
    <string name="package_name">${APP_ID}</string>
    <string name="custom_url_scheme">${APP_ID}</string>
</resources>
`
);

writeXml(
  'values/styles.xml',
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.Light.DarkActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
        <item name="android:statusBarColor">${PRIMARY_HEX}</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">${PRIMARY_HEX}</item>
        <item name="android:statusBarColor">${PRIMARY_HEX}</item>
        <item name="android:navigationBarColor">${PRIMARY_HEX}</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="windowSplashScreenBackground">${BG_HEX}</item>
        <item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
        <item name="android:background">@drawable/splash</item>
        <item name="android:statusBarColor">${PRIMARY_HEX}</item>
        <item name="android:navigationBarColor">${BG_HEX}</item>
    </style>
</resources>
`
);

// 2. Increment Android versionCode / versionName on each GitHub Actions run
const buildGradlePath = path.join(ANDROID_DIR, 'app', 'build.gradle');
const runNumber = Number.parseInt(process.env.GITHUB_RUN_NUMBER || '1', 10);
const versionCode = Number.isFinite(runNumber) && runNumber > 0 ? runNumber : 1;
const versionName = `1.0.${versionCode}`;
let gradle = fs.readFileSync(buildGradlePath, 'utf8');
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);
fs.writeFileSync(buildGradlePath, gradle, 'utf8');

// 3. Generate launcher & adaptive foreground icons from existing PWA icons
if (!fs.existsSync(ICON_SRC) || !fs.existsSync(MASKABLE_SRC)) {
  throw new Error('Missing public/pwa-512x512.png or public/pwa-maskable-512x512.png.');
}

const densities = [
  { name: 'mdpi', legacy: 48, adaptive: 108 },
  { name: 'hdpi', legacy: 72, adaptive: 162 },
  { name: 'xhdpi', legacy: 96, adaptive: 216 },
  { name: 'xxhdpi', legacy: 144, adaptive: 324 },
  { name: 'xxxhdpi', legacy: 192, adaptive: 432 },
];

for (const { name, legacy, adaptive } of densities) {
  const dir = path.join(RES_DIR, `mipmap-${name}`);
  fs.mkdirSync(dir, { recursive: true });

  // Standard square launcher icon
  runIm([
    ICON_SRC,
    '-filter',
    'Lanczos',
    '-resize',
    `${legacy}x${legacy}!`,
    '-depth',
    '8',
    '-strip',
    path.join(dir, 'ic_launcher.png'),
  ]);

  // Round launcher icon (masked from padded maskable source)
  const half = legacy / 2;
  const radius = half - 0.5;
  runIm([
    MASKABLE_SRC,
    '-filter',
    'Lanczos',
    '-resize',
    `${legacy}x${legacy}!`,
    '-alpha',
    'set',
    '(',
    '-size',
    `${legacy}x${legacy}`,
    'xc:none',
    '-fill',
    'white',
    '-draw',
    `circle ${half},${half} ${half},${half - radius}`,
    ')',
    '-compose',
    'DstIn',
    '-composite',
    '-depth',
    '8',
    '-strip',
    path.join(dir, 'ic_launcher_round.png'),
  ]);

  // Adaptive icon foreground (safe zone is inner 66/108 = ~61%; pad cleanly on #024B1F)
  const inner = Math.round(adaptive * 0.68);
  const feather = Math.max(4, Math.round(adaptive * 0.03));
  runIm([
    '-size',
    `${adaptive}x${adaptive}`,
    `xc:${BG_HEX}`,
    '(',
    ICON_SRC,
    '-filter',
    'Lanczos',
    '-resize',
    `${inner}x${inner}`,
    '-alpha',
    'set',
    '-virtual-pixel',
    'transparent',
    '-channel',
    'A',
    '-morphology',
    'Distance',
    `Euclidean:1,${feather}!`,
    '+channel',
    ')',
    '-gravity',
    'center',
    '-composite',
    '-background',
    BG_HEX,
    '-alpha',
    'remove',
    '-alpha',
    'off',
    '-depth',
    '8',
    '-strip',
    path.join(dir, 'ic_launcher_foreground.png'),
  ]);
}

// 4. Replace every Capacitor splash.png with the emerald-and-gold branded splash
const entries = fs.readdirSync(RES_DIR, { withFileTypes: true });
for (const entry of entries) {
  if (!entry.isDirectory() || !entry.name.startsWith('drawable')) continue;
  const splashPath = path.join(RES_DIR, entry.name, 'splash.png');
  if (!fs.existsSync(splashPath)) continue;

  const { w, h } = getImageSize(splashPath);
  const logoSize = Math.max(96, Math.round(Math.min(w, h) * 0.42));
  const feather = Math.max(6, Math.round(logoSize * 0.05));
  runIm([
    '-size',
    `${w}x${h}`,
    `xc:${BG_HEX}`,
    '(',
    ICON_SRC,
    '-filter',
    'Lanczos',
    '-resize',
    `${logoSize}x${logoSize}`,
    '-alpha',
    'set',
    '-virtual-pixel',
    'transparent',
    '-channel',
    'A',
    '-morphology',
    'Distance',
    `Euclidean:1,${feather}!`,
    '+channel',
    ')',
    '-gravity',
    'center',
    '-composite',
    '-background',
    BG_HEX,
    '-alpha',
    'remove',
    '-alpha',
    'off',
    '-depth',
    '8',
    '-strip',
    splashPath,
  ]);
}

console.log(`Configured Android project (${APP_ID} v${versionName}, code ${versionCode}).`);
