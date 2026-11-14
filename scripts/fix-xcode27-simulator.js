#!/usr/bin/env node
/**
 * Xcode 27 removed Simulator.app (replaced by DeviceHub.app). React Native
 * CLI 20.x still runs `open <Xcode>/Contents/Developer/Applications/Simulator.app`
 * before building, so `yarn ios` fails with "Simulator.app does not exist".
 *
 * This backports the fix from @react-native-community/cli 21.0.0: open
 * Simulator.app if it exists, otherwise open the device in DeviceHub.
 *
 * Runs on `postinstall` (a reinstall restores the original file). Safe to run
 * repeatedly; does nothing once the CLI already handles DeviceHub.
 * Delete this script once the project is on CLI 21+.
 */
const fs = require('fs');
const path = require('path');

const file = path.join(
  __dirname,
  '..',
  'node_modules/@react-native-community/cli-platform-apple/build/commands/runCommand/runOnSimulator.js',
);

const ORIGINAL =
  "_child_process().default.execFileSync('open', [`${activeDeveloperDir}/Applications/Simulator.app`, '--args', '-CurrentDeviceUDID', simulator.udid]);";

const REPLACEMENT = `// [fix-xcode27-simulator] Xcode 27 replaces Simulator.app with DeviceHub.app.
  const _fsMod = require('fs');
  const _pathMod = require('path');
  const simulatorApp = _pathMod.join(activeDeveloperDir, 'Applications', 'Simulator.app');
  const deviceHubApp = _pathMod.join(activeDeveloperDir, '..', 'Applications', 'DeviceHub.app');
  if (_fsMod.existsSync(simulatorApp)) {
    _child_process().default.execFileSync('open', [simulatorApp, '--args', '-CurrentDeviceUDID', simulator.udid]);
  } else if (_fsMod.existsSync(deviceHubApp)) {
    _child_process().default.execFileSync('open', [\`devices://device/open?id=\${simulator.udid}\`]);
  }`;

if (!fs.existsSync(file)) {
  process.exit(0);
}

const source = fs.readFileSync(file, 'utf8');
if (source.includes('[fix-xcode27-simulator]') || source.includes('DeviceHub')) {
  console.log('[fix-xcode27-simulator] already applied');
  process.exit(0);
}
if (!source.includes(ORIGINAL)) {
  console.warn('[fix-xcode27-simulator] CLI code changed; not patched');
  process.exit(0);
}

fs.writeFileSync(file, source.replace(ORIGINAL, REPLACEMENT));
console.log('[fix-xcode27-simulator] patched', path.relative(process.cwd(), file));
